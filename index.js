'use strict'

/* eslint no-prototype-builtins: 0 */

const { RefResolver } = require('json-schema-ref-resolver')

const Serializer = require('./lib/serializer')
const Location = require('./lib/location')
const validate = require('./lib/schema-validator')
const readProperty = require('./lib/read-property')

const DEFAULT_MAX_DEPTH = 100
const NAMED_FRAGMENT_REF = /^#[a-z_][-\w._]*$/i

// Minimum array lengths at which copying into a plain array and
// calling native JSON.stringify beats the generated per-item loop. Measured
// against main with tinybench (alternating rounds, median ops/s, output
// consumed with Buffer.byteLength) on Node 20, 22, 24 and 26 x64.
//
// Node 22+: floats win from 32 elements, but integer-valued elements under a
// `number` schema only break even around 100 on Node 26 (-25% at 32), and a
// `number` schema cannot tell the two apart at build time, so numbers wait
// for 128. Integers win from 512 because small-int ToString is cached, so
// the loop is already cheap below that.
//
// Node 20: JSON.stringify only beats the loop for every element kind from
// ~3e5 (1e5 is machine-dependent), so both kinds wait for 3e5 there.
//
// Strings: the generated loop escapes each element in JS (asString), which
// is far slower than the native serializer, so the copy wins almost
// immediately. Node 22+: from 2 elements for every string length and content
// (2-6x faster from 8 elements on). Node 20: from 32 elements for short
// strings, but only from 128 for long (~120 chars) strings without escapes,
// so Node 20 waits for 128. Measured on Node 20, 22, 24 and 26 (arm64) with
// 8, 40 and 120 char strings, with and without characters to escape.
//
// Booleans never win there and keep the loop. The array lookup instead of a
// ternary keeps both branches covered on every Node.
// TODO: drop the Node 20 tier (and this version check) once Node 20 is no
// longer supported.
const nodeMajor = Number.parseInt(process.versions.node, 10)
// objectMechanism: 'native' is used for every projectable schema where V8 has
// the JSON.stringify fast path (V8 13.8+, Node 25+), only for the schemas made
// mostly of strings on Node 22 and 24, and never on older runtimes.
// 0: never, 1: schemas made mostly of strings, 2: always
const PROJECTION_TIER = Number(require('./lib/v8').HAS_FAST_JSON_STRINGIFY) + Number(nodeMajor >= 22)
const PRIMITIVE_FAST_PATH_MIN_LENGTH = [{ integer: 3e5, number: 3e5, string: 128 }, { integer: 512, number: 128, string: 8 }][+(nodeMajor >= 22)]
const STRING_ARRAY_FAST_PATH_MIN_LENGTH = PRIMITIVE_FAST_PATH_MIN_LENGTH.string
// Short arrays (V8 >= 13.8): booleans from 16 items and integers under 2^20
// are copied and handed to JSON.stringify by a function of their own. Retry immediately after one
// miss, then double the retry interval up to 64 calls. A success resets it.
const NO_SHORT_ARRAY_FAST_PATH = { enabled: 0, minLength: 0, range: '', condition: '', store: '', copy: '', template: '', integerDefault: '', bunInteger: 0 }
const SHORT_ARRAY_FAST_PATH_MIN_LENGTH = 16
const INTEGER_ARRAY_FAST_PATH = {
  condition: 'Number.isInteger(v)',
  minLength: PRIMITIVE_FAST_PATH_MIN_LENGTH.integer,
  long: 1,
  short: [NO_SHORT_ARRAY_FAST_PATH, NO_SHORT_ARRAY_FAST_PATH, {
    enabled: 1,
    minLength: SHORT_ARRAY_FAST_PATH_MIN_LENGTH,
    range: `arrayLength < ${PRIMITIVE_FAST_PATH_MIN_LENGTH.integer}`,
    condition: 'typeof v === \'number\' && (v | 0) === v && v < 1048576 && v > -1048576',
    store: 'v | 0',
    copy: 'TEMPLATE.slice(0, arrayLength)',
    template: 'integer',
    integerDefault: ' ?? 0',
    bunInteger: Number(Boolean(process.versions.bun))
  }][PROJECTION_TIER]
}
const NUMBER_ARRAY_FAST_PATH = { condition: 'typeof v === \'number\' && v === v', minLength: PRIMITIVE_FAST_PATH_MIN_LENGTH.number, long: 1, short: NO_SHORT_ARRAY_FAST_PATH }
// Booleans win at every length from 16, on V8 >= 13.8 only.
// Past the template the copy is holey: only made when no prototype has an
// indexed property.
const BOOLEAN_ARRAY_FAST_PATH = [null, null, {
  condition: '',
  minLength: 0,
  long: 0,
  short: {
    enabled: 1,
    minLength: SHORT_ARRAY_FAST_PATH_MIN_LENGTH,
    range: `arrayLength <= 0xffffffff && (arrayLength <= ${Serializer.COPY_TEMPLATE_LENGTH} || (Array.prototype.length === 0 && Object.getPrototypeOf(Array.prototype) === Object.prototype && !(Object.getOwnPropertyNames(Object.prototype)[0] >= 0)))`,
    // Non-nullable asBoolean uses truthiness, with no user conversion
    // hooks. Coerce during the copy instead of bailing out on a null.
    condition: 'true',
    store: 'typeof v === "boolean" ? v : !!v',
    copy: `arrayLength <= ${Serializer.COPY_TEMPLATE_LENGTH} ? TEMPLATE.slice(0, arrayLength) : new Array(arrayLength)`,
    template: 'boolean',
    integerDefault: '',
    bunInteger: 0
  }
}][PROJECTION_TIER]

const serializerFns = `
const {
  asString,
  asStringBody,
  asNumber,
  asBoolean,
  asDateTime,
  asDate,
  asTime,
  asUnsafeString,
  asPlainStringArray
} = serializer

const asInteger = serializer.asInteger.bind(serializer)

`

const validRoundingMethods = new Set([
  'floor',
  'ceil',
  'round',
  'trunc'
])

const validLargeArrayMechanisms = new Set([
  'default',
  'json-stringify'
])

const validObjectMechanisms = new Set([
  'default',
  'native'
])

// Keywords that do not change the output, so a $ref carrying only these
// can still be dereferenced directly instead of merged with its target.
const IGNORED_REF_SIBLING_KEYWORDS = new Set([
  '$ref',
  '$comment',
  'title',
  'description',
  'examples',
  'deprecated',
  'readOnly',
  'writeOnly'
])

// Limit the number of generated IDs reserved for repeated failed merges.
const MAX_FAILED_MERGES = 1e6

let schemaIdCounter = 0

// A content key for schemas and schema values. Unlike JSON.stringify(), it
// keeps values that JSON cannot represent (undefined, functions, symbols and
// BigInt) distinct from omitted or null values, and preserves object key order
// because property order affects the serialized output.
function schemaKey (value) {
  const type = typeof value
  if (type === 'string') return 's' + JSON.stringify(value)
  if (type === 'number') return 'n' + (Object.is(value, -0) ? '-0' : String(value))
  if (type === 'bigint') return 'i' + value.toString()
  if (type === 'boolean') return value ? 't' : 'f'
  if (value === null) return 'z'
  if (type === 'undefined') return 'u'
  if (type === 'function') return 'f' + JSON.stringify(Function.prototype.toString.call(value))
  if (type === 'symbol') return 'y' + JSON.stringify(String(value))
  if (Array.isArray(value)) {
    let result = '['
    for (let i = 0; i < value.length; i++) {
      if (i !== 0) result += ','
      result += schemaKey(value[i])
    }
    return result + ']'
  }
  let result = '{'
  let first = true
  for (const key of Object.keys(value)) {
    if (!first) result += ','
    first = false
    result += JSON.stringify(key) + ':' + schemaKey(value[key])
  }
  return result + '}'
}

// Ajv is most of the load time and few schemas need it: loaded on first use.
let Validator = null
function loadValidator () {
  return Validator || (Validator = require('./lib/validator'))
}

// merge-json-schemas is only needed by schemas that merge, and the projection
// only by objectMechanism: 'native' (the default), on its first build().
// Kept in variables: a repeated require() is slow on Bun.
let mergeSchemas = null
function loadMergeSchemas () {
  return mergeSchemas || (mergeSchemas = require('./lib/merge-schemas'))
}

let MergeError = null
function loadMergeError () {
  return MergeError || (MergeError = require('@fastify/merge-json-schemas').MergeError)
}

let buildProjection = null
function loadBuildProjection () {
  return buildProjection || (buildProjection = require('./lib/projection').buildProjection)
}

function getMaxDepth (options) {
  const maxDepth = options.maxDepth === undefined ? DEFAULT_MAX_DEPTH : options.maxDepth
  if (!Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > DEFAULT_MAX_DEPTH) {
    throw new Error(`Unsupported max schema depth ${maxDepth}. Expected an integer between 0 and ${DEFAULT_MAX_DEPTH}.`)
  }
  return maxDepth
}

function schemaDepthError (maxDepth, name) {
  const prefix = name ? `"${name}" ` : ''
  return new Error(`${prefix}schema exceeds maximum depth of ${maxDepth}`)
}

// What assertObjectDepth reports about the objects it walked
const HAS_REF = 1
const HAS_ID = 2
const NEEDS_REF_WALK = 4

function assertObjectDepth (schema, maxDepth, name, reservedSchemaIds) {
  if (typeof schema !== 'object' || schema === null) return 0

  // Iterative depth-first walk. `values` and `depths` hold the pending nodes.
  // `path[d]` is the ancestor at depth d of the current node, so a node that
  // is already in `path` closes a cycle. The depth is limited to
  // maxDepth * 2, so the linear scan of `path` stays cheap.
  const values = [schema]
  const depths = [0]
  const path = []
  let flags = 0

  while (values.length > 0) {
    const value = values.pop()
    const depth = depths.pop()

    // Schema maps and arrays add at most one container between schema nodes.
    // Keep dependency traversals within the same stack-safety envelope while
    // still allowing maxDepth schema nodes nested through `properties`.
    if (depth > maxDepth * 2) {
      throw schemaDepthError(maxDepth, name)
    }

    path.length = depth
    if (path.includes(value)) {
      throw new Error('schema contains a circular object reference; use $ref instead')
    }
    path.push(value)

    // Read the way RefResolver.addSchema reads it, on the same objects
    if (value.$id !== undefined) {
      flags |= HAS_ID
      if (typeof value.$id === 'string' && value.$id.charAt(0) !== '#') {
        reservedSchemaIds.add(value.$id)
      }
    }

    for (const key in value) {
      const child = value[key]
      if (key === '$ref' && typeof child === 'string') {
        flags |= HAS_REF
        if (child !== '#' || depth === 0 || Object.getPrototypeOf(value) !== Object.prototype || Object.keys(value).length !== 1) {
          flags |= NEEDS_REF_WALK
        }
      }
      // Primitive values cannot contain cycles or contribute object depth.
      if (typeof child === 'object' && child !== null) {
        values.push(child)
        depths.push(depth + 1)
      }
    }
  }

  return flags
}

function pushSchema (schemas, depths, schema, depth) {
  if (typeof schema === 'object' && schema !== null) {
    schemas.push(schema)
    depths.push(depth)
  }
}

function pushSchemaArray (schemas, depths, nestedSchemas, depth) {
  if (Array.isArray(nestedSchemas)) {
    for (const nestedSchema of nestedSchemas) {
      schemas.push(nestedSchema)
      depths.push(depth)
    }
  }
}

function pushSchemaMap (schemas, depths, nestedSchemas, depth) {
  if (typeof nestedSchemas === 'object' && nestedSchemas !== null) {
    for (const key of Object.keys(nestedSchemas)) {
      schemas.push(nestedSchemas[key])
      depths.push(depth)
    }
  }
}

// Keywords are read by name: a missing property is much cheaper to look up
// by a constant key than by a computed one.
function assertSchemaDepth (schema, maxDepth, name) {
  const schemas = [schema]
  const depths = [0]

  while (schemas.length > 0) {
    const currentSchema = schemas.pop()
    const depth = depths.pop()

    if (depth > maxDepth) {
      throw schemaDepthError(maxDepth, name)
    }

    if (typeof currentSchema !== 'object' || currentSchema === null) continue

    const nestedDepth = depth + 1

    pushSchema(schemas, depths, currentSchema.additionalItems, nestedDepth)
    pushSchema(schemas, depths, currentSchema.additionalProperties, nestedDepth)
    pushSchema(schemas, depths, currentSchema.contains, nestedDepth)
    pushSchema(schemas, depths, currentSchema.else, nestedDepth)
    pushSchema(schemas, depths, currentSchema.if, nestedDepth)
    pushSchema(schemas, depths, currentSchema.not, nestedDepth)
    pushSchema(schemas, depths, currentSchema.propertyNames, nestedDepth)
    pushSchema(schemas, depths, currentSchema.then, nestedDepth)

    pushSchemaArray(schemas, depths, currentSchema.allOf, nestedDepth)
    pushSchemaArray(schemas, depths, currentSchema.anyOf, nestedDepth)
    pushSchemaArray(schemas, depths, currentSchema.oneOf, nestedDepth)

    const items = currentSchema.items
    if (Array.isArray(items)) {
      pushSchemaArray(schemas, depths, items, nestedDepth)
    } else {
      pushSchema(schemas, depths, items, nestedDepth)
    }

    pushSchemaMap(schemas, depths, currentSchema.definitions, nestedDepth)
    pushSchemaMap(schemas, depths, currentSchema.patternProperties, nestedDepth)
    pushSchemaMap(schemas, depths, currentSchema.properties, nestedDepth)

    const dependencies = currentSchema.dependencies
    if (typeof dependencies === 'object' && dependencies !== null) {
      for (const key of Object.keys(dependencies)) {
        const dependency = dependencies[key]
        if (!Array.isArray(dependency)) {
          schemas.push(dependency)
          depths.push(nestedDepth)
        }
      }
    }
  }
}

function isValidSchema (schema, name) {
  if (!validate(schema)) {
    if (name) {
      name = `"${name}" `
    } else {
      name = ''
    }
    const first = validate.errors[0]
    const err = new Error(`${name}schema is invalid: data${first.instancePath} ${first.message}`)
    err.errors = isValidSchema.errors
    throw err
  }
}

function resolveRef (context, location) {
  const seen = new Set()
  const siblingLocations = []
  let depth = 0

  while (location.schema.$ref !== undefined) {
    const refSchema = location.schema
    const ref = refSchema.$ref
    const locationRef = location.getSchemaRef()

    if (seen.has(locationRef)) {
      throw new Error(`Cannot resolve circular reference "${ref}"`)
    }
    seen.add(locationRef)

    if (depth++ > context.maxDepth) {
      throw schemaDepthError(context.maxDepth)
    }

    let hashIndex = ref.indexOf('#')
    if (hashIndex === -1) {
      hashIndex = ref.length
    }

    const schemaId = ref.slice(0, hashIndex) || location.schemaId
    const jsonPointer = ref.slice(hashIndex) || '#'

    const schema = getRefResolver(context).getSchema(schemaId, jsonPointer)
    if (schema === null) {
      throw new Error(`Cannot find reference "${ref}"`)
    }

    const siblingSchema = {}
    for (const key in refSchema) {
      if (!IGNORED_REF_SIBLING_KEYWORDS.has(key)) {
        siblingSchema[key] = refSchema[key]
      }
    }

    if (Object.keys(siblingSchema).length !== 0) {
      siblingLocations.unshift(new Location(
        cloneOriginSchema(context, siblingSchema, location.schemaId),
        location.schemaId,
        location.jsonPointer
      ))
    }

    if (
      typeof schema === 'object' &&
      schema !== null &&
      typeof schema.$id === 'string' &&
      schema.$id.charAt(0) !== '#'
    ) {
      location = new Location(schema, schema.$id, '#')
    } else {
      location = new Location(schema, schemaId, jsonPointer)
    }
  }

  if (siblingLocations.length === 0) {
    return location
  }

  // Keyed by content, not by identity: a merged schema is cloned on every
  // merge, so a recursive $ref would otherwise be merged again on each level.
  const mergedSchemaKey = schemaKey([location.getSchemaRef(), ...siblingLocations.map((l) => l.schema)])

  let mergedSchemaId = context.mergedRefsIds.get(mergedSchemaKey)
  if (mergedSchemaId === undefined) {
    mergedSchemaId = generateMergedSchemaId(context)
    // Until the merge is memoized below, resolving this $ref again takes
    // another id: detectRecursiveSchemas must count a repeat of this call.
    context.unmemoizedMerges++
    try {
      mergeLocations(context, mergedSchemaId, [location, ...siblingLocations])
    } catch (err) {
      if (!(err instanceof loadMergeError())) throw err
      return location
    }
    context.mergedRefsIds.set(mergedSchemaKey, mergedSchemaId)
    context.unmemoizedMerges--
  }

  return getMergedLocation(context, mergedSchemaId)
}

function getSchemaDependencies (refResolver, schemaId) {
  const dependencies = {}
  const processed = new Set()
  const pending = [schemaId]

  while (pending.length > 0) {
    const currentSchemaId = pending.pop()
    if (processed.has(currentSchemaId)) continue
    processed.add(currentSchemaId)

    for (const ref of refResolver.getSchemaRefs(currentSchemaId)) {
      const dependencySchemaId = ref.schemaId
      if (
        dependencySchemaId === currentSchemaId ||
        dependencies[dependencySchemaId] !== undefined
      ) continue

      dependencies[dependencySchemaId] = refResolver.getSchema(dependencySchemaId)
      pending.push(dependencySchemaId)
    }
  }

  return dependencies
}

// The RefResolver of a build, created with the root schema registered in it
// the first time it is needed (see build()).
function getRefResolver (context) {
  if (context.refResolver === null) {
    context.refResolver = new RefResolver()
    context.refResolver.addSchema(context.schema, context.rootSchemaId)
  }
  return context.refResolver
}

function getMergedLocation (context, mergedSchemaId) {
  const mergedSchema = getRefResolver(context).getSchema(mergedSchemaId, '#')
  return new Location(mergedSchema, mergedSchemaId, '#')
}

function getSchemaId (schema, rootSchemaId) {
  if (typeof schema.$id === 'string' && schema.$id.charAt(0) !== '#') {
    return schema.$id
  }
  return rootSchemaId
}

function generateRootSchemaId (reservedSchemaIds) {
  let rootSchemaId
  do {
    rootSchemaId = `__fjs_root_${schemaIdCounter++}`
  } while (reservedSchemaIds.has(rootSchemaId))
  return rootSchemaId
}

function generateMergedSchemaId (context) {
  const refResolver = getRefResolver(context)
  let mergedSchemaId
  do {
    mergedSchemaId = `__fjs_merged_${schemaIdCounter++}`
  } while (refResolver.hasSchema(mergedSchemaId))
  return mergedSchemaId
}

// a schema ref on a comment line of the generated code: a line terminator in a property name
// would end the comment and turn the rest of the name into code. JSON.stringify covers \n and
// \r, the two separators JS also treats as line terminators are escaped by hand
const LINE_SEPARATORS = /[\u2028\u2029]/g
function asComment (schemaRef) {
  return JSON.stringify(schemaRef).replace(LINE_SEPARATORS, (c) => '\\u' + c.charCodeAt(0).toString(16))
}

function getSafeSchemaRef (context, location) {
  let schemaRef = location.getSchemaRef() || ''
  if (schemaRef.startsWith(context.rootSchemaId)) {
    schemaRef = schemaRef.replace(context.rootSchemaId, '') || '#'
  }
  return schemaRef
}

// The ref the generated code passes to validator.getSchemaValidator(). It is always a
// literal JSON pointer (built from the actual keys, or a $ref whose literal
// target exists), so it is escaped for Ajv here, once at build time, rather
// than on every validate() call at serialization time.
function getValidatorSchemaRef (context, location) {
  return loadValidator().escapeRefForAjv(resolveValidatorSchemaRef(context, location))
}

// The expression that validates `input` against `schemaRef` in the generated
// code. Looking a schema up by its ref is the expensive part of a validation
// (Ajv normalizes the ref and walks its registries on every call), so each ref
// gets one variable in the serializer scope that holds its validation function.
// It is filled on first use: the schema is still compiled lazily, as before.
function getValidatorName (context, schemaRef) {
  let name = context.validatorFunctions.get(schemaRef)
  if (name === undefined) {
    name = `validate_${context.validatorFunctions.size}`
    context.validatorFunctions.set(schemaRef, name)
  }
  return name
}

function buildValidator (name, schemaRef) {
  return `(${name} || (${name} = validator.getSchemaValidator(${JSON.stringify(schemaRef)})))`
}

function buildValidation (context, schemaRef, input) {
  return `${buildValidator(getValidatorName(context, schemaRef), schemaRef)}(${input})`
}

function buildBranchValidation (context, location, input) {
  const schemaRef = getValidatorSchemaRef(context, location)
  context.validatorSchemaRefs.add(schemaRef)
  return buildValidation(context, schemaRef, input)
}

// The type checks Ajv generates with its default options.
const AJV_TYPE_TESTS = {
  string: (data) => `typeof ${data} === "string"`,
  number: (data) => `(typeof ${data} == "number" && isFinite(${data}))`,
  integer: (data) => `(typeof ${data} == "number" && !(${data} % 1) && !isNaN(${data}) && isFinite(${data}))`,
  boolean: (data) => `typeof ${data} === "boolean"`,
  null: (data) => `${data} === null`,
  array: (data) => `Array.isArray(${data})`,
  object: (data) => `(${data} && typeof ${data} == "object" && !Array.isArray(${data}))`,
  // fjs_type: an object with toJSON passes for a string
  toJSON: (data) => `(${data} && typeof ${data} == "object" && !Array.isArray(${data}) && typeof ${data}.toJSON === "function")`
}

const TYPE_ONLY_KEYWORDS = new Set(['type', 'nullable'])

// The types an anyOf/oneOf branch accepts, or null when they cannot be told
// from the branch itself. Only with the default Ajv options.
function getBranchTypes (context, schema) {
  if (context.options.ajv !== undefined || schema.type === undefined || schema.$ref !== undefined) {
    return null
  }

  const types = new Set([].concat(schema.type))
  if (schema.nullable === true) types.add('null')
  return types
}

// True when the schema of an anyOf/oneOf branch accepts strings but not objects.
function isStringBranch (schema) {
  const types = [].concat(schema.type)
  return types.includes('string') && !types.includes('object')
}

// True when the schema of an anyOf/oneOf branch describes an object, or combines
// other schemas that may.
function mayBeObjectBranch (schema) {
  if (typeof schema === 'boolean') return false
  if (schema.type !== undefined) return [].concat(schema.type).includes('object')
  return inferTypeByKeyword(schema) === 'object' ||
    Boolean(schema.allOf || schema.anyOf || schema.oneOf || schema.if)
}

// True when every branch accepts the same types: a type test cannot exclude a
// branch then, it would only be paid on top of the validator call.
function haveSameBranchTypes (branchesTypes) {
  const first = branchesTypes[0]
  if (first === null) return false

  for (let i = 1; i < branchesTypes.length; i++) {
    const types = branchesTypes[i]
    if (types === null || types.size !== first.size) return false
    for (const type of types) {
      if (!first.has(type)) return false
    }
  }
  return true
}

// True when the branch has no keyword other than `type` and `nullable`: the
// type test is then the whole validation.
function isTypeOnlyBranch (schema) {
  const keywords = Object.keys(schema)
  for (let i = 0; i < keywords.length; i++) {
    if (!TYPE_ONLY_KEYWORDS.has(keywords[i])) return false
  }
  return true
}

// The test Ajv generates for a branch whose only keyword is `required`, with
// the default Ajv options.
function buildRequiredOnlyTest (schema, input) {
  const required = schema.required
  let present = ''
  for (let i = 0; i < required.length; i++) {
    if (i !== 0) present += ' && '
    present += `${input}[${JSON.stringify(required[i])}] !== undefined`
  }
  // `required` accepts every value that is not an object
  return `(!${AJV_TYPE_TESTS.object(input)} || (${present}))`
}

// From 200 `enum` values on, Ajv compares in a loop (its `loopEnum` default).
const MAX_INLINE_ENUM_VALUES = 199

// The same as buildRequiredOnlyTest() for a branch with only an `enum` of
// primitive values.
function buildEnumOnlyTest (context, schema, input) {
  const values = schema.enum
  if (
    context.options.ajv !== undefined ||
    !Array.isArray(values) ||
    values.length > MAX_INLINE_ENUM_VALUES ||
    Object.keys(schema).length !== 1
  ) return null

  let test = ''
  for (let i = 0; i < values.length; i++) {
    const value = values[i]
    if (typeof value === 'object' && value !== null) return null
    if (i !== 0) test += ' || '
    test += `${input} === ${JSON.stringify(value)}`
  }
  return `(${test})`
}

// True when a branch after `index` may accept an object without the property.
function canMatchLaterWithout (branches, branchesTypes, index, property) {
  for (let i = index + 1; i < branches.length; i++) {
    const types = branchesTypes[i]
    // fjs_type: an object with toJSON passes for a string
    if (types !== null && !types.has('object') && !types.has('string')) continue

    const required = branches[i].required
    if (!Array.isArray(required) || !required.includes(property)) return true
  }
  return false
}

// Tests the required properties of an anyOf/oneOf branch that only accepts
// objects, as Ajv does. A property is left to the validator when no later
// branch can match without it: rejecting the branch early would gain nothing.
function buildRequiredTest (branches, branchesTypes, index, input) {
  const required = branches[index].required
  const types = branchesTypes[index]
  // Avoid repeating successful validator reads on wide schemas or when
  // only one other object can match. Keep JavaScriptCore on Ajv.
  if (process.versions.bun || branches.length < 3 ||
    !Array.isArray(required) || required.length > 2 || types.size !== 1 || !types.has('object')) return ''

  let requiredTest = ''
  for (let i = 0; i < required.length; i++) {
    if (!canMatchLaterWithout(branches, branchesTypes, index, required[i])) continue
    requiredTest += ` && ${input}[${JSON.stringify(required[i])}] !== undefined`
  }
  return requiredTest
}

// Tests the type and the required properties of an anyOf/oneOf branch, and the
// format of a string where that is cheap, before calling its validator: a failed
// validation allocates an error. A branch with only `type` needs no validator
// call.
function buildTypedBranchValidation (context, location, input, branches, branchesTypes, index, sameTypes, inlineRequired) {
  const schema = location.schema
  const inlineTest = (inlineRequired ? buildRequiredOnlyTest(schema, input) : null) ?? buildEnumOnlyTest(context, schema, input)
  if (inlineTest !== null) {
    const schemaRef = getValidatorSchemaRef(context, location)
    context.validatorSchemaRefs.add(schemaRef)
    return `${buildValidator(getValidatorName(context, schemaRef), schemaRef)} && ${inlineTest}`
  }

  const branchTypes = branchesTypes[index]
  const typeOnly = branchTypes !== null && isTypeOnlyBranch(schema)
  const formatPrecheck = branchTypes !== null && branchTypes.has('string') && schema.format === 'date-time'
  const requiredTest = branchTypes === null ? '' : buildRequiredTest(branches, branchesTypes, index, input)
  if (branchTypes === null || (sameTypes && !typeOnly && !formatPrecheck && requiredTest === '')) {
    return buildBranchValidation(context, location, input)
  }

  const types = new Set(branchTypes)
  // fjs_type: an object with toJSON passes for a string. The validator reads
  // toJSON itself, so before a validator call the test only lets objects in.
  if (types.has('string') && !types.has('object')) types.add(typeOnly ? 'toJSON' : 'object')

  const schemaRef = getValidatorSchemaRef(context, location)
  context.validatorSchemaRefs.add(schemaRef)
  const name = getValidatorName(context, schemaRef)
  let typeTest = ''
  if (sameTypes && !typeOnly && !formatPrecheck) {
    // the type excludes no branch: only make the property reads safe
    typeTest = `${input} != null`
  } else {
    for (const type of types) {
      if (typeTest !== '') typeTest += ' || '
      typeTest += AJV_TYPE_TESTS[type](input)
      if (type === 'string' && formatPrecheck) typeTest += ` && ${input}.length >= 20`
    }
  }

  return `${buildValidator(name, schemaRef)} && (${typeTest})${requiredTest}${typeOnly ? '' : ` && ${name}(${input})`}`
}

function resolveValidatorSchemaRef (context, location) {
  let schemaRef = location.getSchemaRef()
  const schema = location.schema

  // A schema that is only a registered $ref can validate against that target
  // instead of a JSON-pointer path through the root schema.
  if (
    typeof schema.$ref !== 'string' ||
    Object.keys(schema).length !== 1
  ) {
    return schemaRef
  }

  const ref = schema.$ref
  const hashIndex = ref.indexOf('#')
  const refSchemaId = hashIndex === -1 ? ref : ref.slice(0, hashIndex)
  const refJsonPointer = hashIndex === -1 ? '' : ref.slice(hashIndex)
  const isBareRef = refJsonPointer === '' || refJsonPointer === '#'
  const isNamedFragmentRef = NAMED_FRAGMENT_REF.test(refJsonPointer)
  const isJsonPointerRef = refJsonPointer.startsWith('#/')

  if (
    (isBareRef || isNamedFragmentRef || isJsonPointerRef) &&
    refSchemaId &&
    getRefResolver(context).hasSchema(refSchemaId)
  ) {
    const refSchema = getRefResolver(context).getSchema(refSchemaId)
    const refSubSchema = isBareRef
      ? refSchema
      : getRefResolver(context).getSchema(refSchemaId, refJsonPointer)
    const hasRelativeSchemaId = (
      typeof refSchema.$id === 'string' &&
      refSchema.$id.charAt(0) === '#'
    )
    if (
      refSubSchema !== null &&
      (!hasRelativeSchemaId || refSchema.$id === refJsonPointer)
    ) {
      schemaRef = refSchemaId + (isBareRef ? '#' : refJsonPointer)
    }
  }

  return schemaRef
}

// functions.join('\n') as a rope: the source is copied once, when compiled
function joinFunctions (functions) {
  let code = ''
  for (let i = 0; i < functions.length; i++) {
    code += i === 0 ? functions[i] : '\n' + functions[i]
  }
  return code
}

function build (schema, options) {
  options = options || {}

  const maxDepth = getMaxDepth(options)
  const reservedSchemaIds = new Set()
  // assertObjectDepth also reports whether any $ref appears; recursive-schema
  // detection is only needed when $ref can form cycles.
  const schemaFlags = assertObjectDepth(schema, maxDepth, undefined, reservedSchemaIds)
  let hasRef = (schemaFlags & HAS_REF) !== 0
  assertSchemaDepth(schema, maxDepth)
  isValidSchema(schema)

  let optionsSchemas = null
  if (options.schema) {
    optionsSchemas = []
    for (const key in options.schema) {
      const optionSchema = options.schema[key]
      const schemaId = getSchemaId(optionSchema, key)
      reservedSchemaIds.add(key)
      const flags = assertObjectDepth(optionSchema, maxDepth, key, reservedSchemaIds)
      optionsSchemas.push({ key, schema: optionSchema, schemaId, flags })
    }
  }

  const context = {
    functions: [],
    functionsCounter: 0,
    functionsNamesBySchema: new Map(),
    options,
    schema,
    refResolver: null,
    rootSchemaId: schema.$id || generateRootSchemaId(reservedSchemaIds),
    validatorSchemasIds: new Set(),
    validatorSchemaRefs: new Set(),
    validatorFunctions: new Map(),
    mergedSchemasIds: new Map(),
    mergedRefsIds: new Map(),
    unmemoizedMerges: 0,
    maxDepth,
    recursiveSchemas: new Set(),
    recursivePaths: new Set(),
    buildingSet: new Set(),
    largeArraySize: 2e4,
    hasPatternKeys: false,
    hasObjectToJSONTest: false,
    largeArrayMechanism: 'default',
    objectMechanism: 'native',
    uid: 0
  }

  // Without an $id anywhere, registering the schema cannot throw: leave it to
  // the first use of the resolver (see getRefResolver()).
  if ((schemaFlags & HAS_ID) !== 0) {
    getRefResolver(context)
  }

  if (optionsSchemas !== null) {
    const refResolver = getRefResolver(context)
    for (const { key, schema: optionSchema, schemaId, flags } of optionsSchemas) {
      if (!refResolver.hasSchema(schemaId)) {
        if ((flags & HAS_REF) !== 0) {
          hasRef = true
        }
        assertSchemaDepth(optionSchema, maxDepth, key)
        isValidSchema(optionSchema, key)
        refResolver.addSchema(optionSchema, key)
      }
    }
  }

  if (options.rounding) {
    if (!validRoundingMethods.has(options.rounding)) {
      throw new Error(`Unsupported integer rounding method ${options.rounding}`)
    }
  }

  if (options.largeArrayMechanism) {
    if (validLargeArrayMechanisms.has(options.largeArrayMechanism)) {
      context.largeArrayMechanism = options.largeArrayMechanism
    } else {
      throw new Error(`Unsupported large array mechanism ${options.largeArrayMechanism}`)
    }
  }

  if (options.objectMechanism) {
    if (validObjectMechanisms.has(options.objectMechanism)) {
      context.objectMechanism = options.objectMechanism
    } else {
      throw new Error(`Unsupported object mechanism ${options.objectMechanism}`)
    }
  }

  if (options.largeArraySize != null) {
    const largeArraySizeType = typeof options.largeArraySize
    let parsedNumber

    if (largeArraySizeType === 'string' && Number.isFinite((parsedNumber = Number.parseInt(options.largeArraySize, 10)))) {
      context.largeArraySize = parsedNumber
    } else if (largeArraySizeType === 'number' && Number.isInteger(options.largeArraySize)) {
      context.largeArraySize = options.largeArraySize
    } else if (largeArraySizeType === 'bigint') {
      context.largeArraySize = Number(options.largeArraySize)
    } else {
      throw new Error(`Unsupported large array size. Expected integer-like, got ${typeof options.largeArraySize} with value ${options.largeArraySize}`)
    }
  }

  const location = new Location(schema, context.rootSchemaId)
  // Without $ref, json-pointer paths are unique in a tree walk, so no cycle
  // can appear in recursivePaths. Skip the third full-schema traversal.
  if (hasRef) {
    // Bare references to the root close a cycle at the current depth.
    // The schema walk already checked that depth, and all locations have
    // the generated root ID, so code generation needs no path annotations.
    if (schemaFlags === HAS_REF && !options.schema) {
      getRefResolver(context)
    } else {
      detectRecursiveSchemas(context, location)
    }
  }

  // objectMechanism: 'native' projects the input into shape-stable scratch
  // objects and delegates to the native JSON.stringify. Only whole schemas
  // made of objects, arrays and primitives qualify; anything else falls back
  // to the string codegen below, so output never changes for unsupported shapes.
  // Where V8 has the side-effect-free JSON.stringify fast path (V8 13.8+,
  // Node 25+) the projection pays off on every projectable schema. Without it
  // (Node 22 and 24) it pays off on strings, which the string codegen escapes
  // one by one in JavaScript, and not on numbers and booleans, so it is used
  // only for the schemas made mostly of strings.
  let code = null
  let projection = null
  // `forceProjection` is an internal, undocumented escape hatch used by the
  // test suite to exercise each tier on every runtime: true is the tier of
  // Node 25+, 'string-heavy' the one of Node 22 and 24.
  const projectionTier = options.forceProjection === true ? 2 : options.forceProjection === 'string-heavy' ? 1 : PROJECTION_TIER
  // largeArrayMechanism: 'json-stringify' hands the large arrays to JSON.stringify
  // as they are, without stripping or coercing anything. The projection always
  // applies the schema, so the two cannot give the same output: with that
  // mechanism arrays are not projectable (projectArrays), and a schema that
  // contains one is left to the string codegen below.
  if (context.objectMechanism === 'native' && projectionTier !== 0) {
    projection = loadBuildProjection()(location, {
      resolve: (location) => resolveRef(context, location),
      pointer: (location) => getSafeSchemaRef(context, location),
      validate: (location, input) => {
        context.validatorSchemasIds.add(location.schemaId)
        return buildBranchValidation(context, location, input)
      },
      projectArrays: context.largeArrayMechanism !== 'json-stringify',
      ignoredSiblings: IGNORED_REF_SIBLING_KEYWORDS
    }, projectionTier === 1)
  }
  if (projection === null) {
    code = buildValue(context, location, 'input')
  }

  let contextFunctionCode = `
    ${serializerFns}
    const JSON_STR_BEGIN_OBJECT = '{'
    const JSON_STR_END_OBJECT = '}'
    const JSON_STR_BEGIN_ARRAY = '['
    const JSON_STR_END_ARRAY = ']'
    const JSON_STR_COMMA = ','
    const JSON_STR_COLONS = ':'
    const JSON_STR_QUOTE = '"'
    const JSON_STR_EMPTY_OBJECT = JSON_STR_BEGIN_OBJECT + JSON_STR_END_OBJECT
    const JSON_STR_EMPTY_ARRAY = JSON_STR_BEGIN_ARRAY + JSON_STR_END_ARRAY
    const JSON_STR_EMPTY_STRING = JSON_STR_QUOTE + JSON_STR_QUOTE
    const JSON_STR_NULL = 'null'
    ${[...context.validatorFunctions.values()].map((name) => `let ${name}`).join('\n    ')}
    ${context.hasPatternKeys ? KEY_SERIALIZER : ''}
    ${context.hasObjectToJSONTest ? OBJECT_TO_JSON_TEST : ''}
  `

  // If we have only the invocation of the 'anonymous0' function, we would
  // basically just wrap the 'anonymous0' function in the 'main' function and
  // and the overhead of the intermediate variable 'json'. We can avoid the
  // wrapping and the unnecessary memory allocation by aliasing 'anonymous0' to
  // 'main'
  if (projection !== null) {
    contextFunctionCode += projection
  } else if (code === 'json += anonymous0(input)') {
    contextFunctionCode += `
    ${joinFunctions(context.functions)}
    const main = anonymous0
    return main
    `
  } else {
    contextFunctionCode += `
    function main (input) {
      let json = ''
      ${code}
      return json
    }
    ${joinFunctions(context.functions)}
    return main
    `
  }

  const serializer = new Serializer(options)
  // Ajv construction dominates tiny build() cost. Only create a Validator when
  // generated code needs a schema validator (anyOf/oneOf/if-then-else), or when
  // debug mode exposes the instance. Standalone already emits `validator = null`
  // when validatorSchemasIds is empty.
  const needsValidator =
    context.validatorSchemasIds.size > 0 ||
    options.mode === 'debug'

  const validator = needsValidator
    ? new (loadValidator())(
      options.ajv,
      options.mode === 'standalone' && options.inlineValidators
    )
    : null

  if (validator !== null) {
    for (const schemaId of context.validatorSchemasIds) {
      const refResolver = getRefResolver(context)
      const schema = refResolver.getSchema(schemaId)
      validator.addSchema(schema, schemaId, refResolver)

      const dependencies = getSchemaDependencies(refResolver, schemaId)
      for (const [schemaId, schema] of Object.entries(dependencies)) {
        validator.addSchema(schema, schemaId, refResolver)
      }
    }

    if (options.compileValidators) {
      validator.compileSchemas(context.validatorSchemaRefs)
    }
  }

  if (options.mode === 'debug') {
    return {
      validator,
      serializer,
      code: `validator\nserializer\n${contextFunctionCode}`,
      ajv: validator.ajv
    }
  }

  /* eslint no-new-func: "off" */
  const contextFunc = new Function('validator', 'serializer', contextFunctionCode)

  if (options.mode === 'standalone') {
    const buildStandaloneCode = require('./lib/standalone')
    return buildStandaloneCode(contextFunc, context, serializer, validator)
  }

  return contextFunc(validator, serializer)
}

const objectKeywords = [
  'properties',
  'required',
  'additionalProperties',
  'patternProperties',
  'maxProperties',
  'minProperties',
  'dependencies'
]

const arrayKeywords = [
  'items',
  'additionalItems',
  'maxItems',
  'minItems',
  'uniqueItems',
  'contains'
]

const stringKeywords = [
  'maxLength',
  'minLength',
  'pattern'
]

const numberKeywords = [
  'multipleOf',
  'maximum',
  'exclusiveMaximum',
  'minimum',
  'exclusiveMinimum'
]

/**
 * Infer type based on keyword in order to generate optimized code
 * https://datatracker.ietf.org/doc/html/draft-handrews-json-schema-validation-01#section-6
 */
function inferTypeByKeyword (schema) {
  for (const keyword of objectKeywords) {
    if (keyword in schema) return 'object'
  }
  for (const keyword of arrayKeywords) {
    if (keyword in schema) return 'array'
  }
  for (const keyword of stringKeywords) {
    if (keyword in schema) return 'string'
  }
  for (const keyword of numberKeywords) {
    if (keyword in schema) return 'number'
  }
  return schema.type
}

// A pattern made only of literal characters, optionally anchored at the start,
// at the end or at both, matches exactly when the key contains, starts with,
// ends with or is that text: test it with a string method instead of running
// the regular expression per key. Escaped punctuation (`\.`) is literal too.
const LITERAL_PATTERN = /^(\^?)((?:[A-Za-z0-9_ !"#%&',:;<=>@~-]|\\[!-/:-@[-^`{-~])+)(\$?)$/
// indexed by (anchored at the start) + 2 * (anchored at the end)
const LITERAL_PATTERN_TESTS = ['.includes(', '.startsWith(', '.endsWith(', ' === (']

// A line terminator ends a regular expression literal, so write it as an escape.
// An escaped terminator (an odd number of backslashes) loses one backslash.
const LINE_TERMINATOR_ESCAPES = { '\n': '\\n', '\r': '\\r', '\u2028': '\\u2028', '\u2029': '\\u2029' }

function buildPatternTest (pattern, keyVar) {
  const source = pattern
    .replace(/(\\*)\//g, (match, slashes) =>
      slashes.length % 2 === 1 ? match : slashes + '\\/')
    .replace(/(?<!\\)(\\*)([\n\r\u2028\u2029])/g, (_, slashes, terminator) =>
      (slashes.length % 2 === 1 ? slashes.slice(1) : slashes) + LINE_TERMINATOR_ESCAPES[terminator])
  const literal = LITERAL_PATTERN.exec(source)
  if (literal !== null) {
    const text = JSON.stringify(literal[2].replace(/\\(.)/g, '$1'))
    return `${keyVar}${LITERAL_PATTERN_TESTS[literal[1].length + 2 * literal[3].length]}${text})`
  }
  return `/${source}/.test(${keyVar})`
}

// patternProperties keys usually recur between calls: keep their `"key":`
// text. The cache is bounded and dropped for good once it keeps missing.
const KEY_CACHE_SIZE = 256
const KEY_CACHE_MAX_KEY_LENGTH = 64
const KEY_CACHE_MAX_MISSES = 1024
const KEY_SERIALIZER = `
    let keyCache = new Map()
    let keyCacheMisses = 0
    function asKey (key) {
      if (keyCache === null || key.length > ${KEY_CACHE_MAX_KEY_LENGTH}) return asString(key) + JSON_STR_COLONS
      let json = keyCache.get(key)
      if (json === undefined) {
        json = asString(key) + JSON_STR_COLONS
        if (keyCache.size < ${KEY_CACHE_SIZE}) keyCache.set(key, json)
        else if (++keyCacheMisses > ${KEY_CACHE_MAX_MISSES}) keyCache = null
      }
      return json
    }
`

// True for a `false` schema, or a $ref to one: no value is valid against it.
// A $ref with siblings is not resolved here, as that would merge it once more.
function isFalseSchema (context, location) {
  const schema = location.schema
  if (schema?.$ref && Object.keys(schema).length === 1) {
    location = resolveRef(context, location)
  }
  return location.schema === false
}

function buildExtraObjectPropertiesSerializer (context, location, addComma, objVar) {
  const schema = location.schema
  const propertiesKeys = Object.keys(schema.properties || {})

  let code = `
    for (const key of Object.keys(${objVar})) {
      ${propertiesKeys.length > 0 ? `if (${propertiesKeys.map(k => `key === ${JSON.stringify(k)}`).join(' || ')}) continue` : ''}
      const value = ${objVar}[key]
      if (
        value === undefined ||
        typeof value === 'function' ||
        typeof value === 'symbol'
      ) continue
  `

  const patternPropertiesLocation = location.getPropertyLocation('patternProperties')
  const patternPropertiesSchema = patternPropertiesLocation.schema

  if (patternPropertiesSchema !== undefined) {
    for (const propertyKey in patternPropertiesSchema) {
      const propertyLocation = patternPropertiesLocation.getPropertyLocation(propertyKey)

      if (isFalseSchema(context, propertyLocation)) {
        code += `
        if (${buildPatternTest(propertyKey, 'key')}) continue
      `
        continue
      }

      context.hasPatternKeys = true
      code += `
        if (${buildPatternTest(propertyKey, 'key')}) {
          ${addComma}
          json += asKey(key)
          ${buildValue(context, propertyLocation, 'value')}
          continue
        }
      `
    }
  }

  const additionalPropertiesLocation = location.getPropertyLocation('additionalProperties')
  const additionalPropertiesSchema = additionalPropertiesLocation.schema

  // `additionalProperties: false` means every property that is not declared in
  // `properties` nor matched by `patternProperties` is dropped, so no branch is
  // emitted for it. Without this guard the `false` schema reaches buildValue,
  // which throws instead of dropping the property.
  if (additionalPropertiesSchema !== undefined && !isFalseSchema(context, additionalPropertiesLocation)) {
    // The key is a string like any other: its quotes are written with the
    // comma before it and with the colon after it (see STRING_WRITER).
    const { quote, write, close } = STRING_WRITER
    const addCommaAndKey = `
        ${addComma.replace('JSON_STR_COMMA', JSON.stringify(',' + quote)).replace('JSON_STR_BEGIN_OBJECT', JSON.stringify('{' + quote))}
        json += ${write}(key)`
    const colon = quote + ':'

    if (additionalPropertiesSchema === true) {
      // Strings, numbers and booleans are written directly, with the same
      // output as JSON.stringify(); every other value still goes through it.
      code += `
        ${addCommaAndKey}
        if (typeof value === 'string') {
          json += ${JSON.stringify(colon + quote)}
          json += ${write}(value)
          ${close}
        } else if (typeof value === 'number') {
          json += ${JSON.stringify(colon)}
          json += value - value === 0 ? '' + value : JSON_STR_NULL
        } else if (typeof value === 'boolean') {
          json += value ? ${JSON.stringify(colon + 'true')} : ${JSON.stringify(colon + 'false')}
        } else {
          json += ${JSON.stringify(colon)}
          json += JSON.stringify(value) ?? JSON_STR_NULL
        }
      `
    } else {
      const propertyLocation = location.getPropertyLocation('additionalProperties')
      let resolvedLocation = propertyLocation
      if (propertyLocation.schema.$ref) {
        resolvedLocation = resolveRef(context, propertyLocation)
      }
      code += isPlainStringSchema(resolvedLocation.schema)
        ? `
        ${addCommaAndKey}
        ${buildStringValue(resolvedLocation.schema, 'value', (text) => JSON.stringify(colon + text))}
      `
        : `
        ${addCommaAndKey}
        json += ${JSON.stringify(colon)}
        ${buildValue(context, propertyLocation, 'value')}
      `
    }
  }

  code += `
    }
  `
  return code
}

// How a string value is written.
// Where the serializer escapes strings with its own loop (before V8 13.8), a
// string is written without building a quoted copy of it first: the opening
// quote is part of the fixed text before the value, the string is appended as
// it is when it has nothing to escape, and the closing quote follows.
// Where the native JSON.stringify escapes strings (V8 13.8+), the value comes
// already quoted, so the quote is empty and there is nothing to close.
// Array lookup rather than a condition, as in lib/serializer.js, so that the
// same code is generated, and covered, on every runtime.
const STRING_WRITER = [
  { quote: '"', write: 'asStringBody', close: "json += '\"'" },
  { quote: '', write: 'asString', close: '' }
][Number(require('./lib/v8').HAS_FAST_JSON_STRINGIFY)]

const STRING_DATE_FORMATS = { __proto__: null, 'date-time': 'asDateTime', date: 'asDate', time: 'asTime' }

// A schema that only says "string": a plain string, a nullable one or one with
// a date format. Anything that changes how the value is chosen or written
// keeps going through buildValue().
function isPlainStringSchema (schema) {
  return typeof schema === 'object' && schema !== null && schema.type === 'string' &&
    schema.format !== 'unsafe' && schema.const === undefined &&
    schema.allOf === undefined && schema.anyOf === undefined && schema.oneOf === undefined && schema.if === undefined
}

// Writes the value of a plain string schema together with the fixed text that
// comes before it (the comma or the opening brace, the key, the colon).
// `prefix(text)` returns the expression of that fixed text followed by `text`.
// The output is the same as writing the prefix and then calling buildValue().
function buildStringValue (schema, input, prefix) {
  const dateSerializer = STRING_DATE_FORMATS[schema.format]
  const nullBranch = schema.nullable === true
    ? `else if (${input} === null) {
          json += ${prefix('null')}
        } `
    : ''
  const otherValues = dateSerializer !== undefined
    ? `json += ${dateSerializer}(${input})`
    : `if (${input} === null) {
            json += JSON_STR_EMPTY_STRING
          } else if (${input} instanceof Date) {
            json += asDateTime(${input})
          } else if (${input} instanceof RegExp) {
            json += asString(${input}.source)
          } else {
            json += asString(${input}.toString())
          }`
  return `
        if (typeof ${input} === 'string') {
          json += ${prefix(STRING_WRITER.quote)}
          json += ${STRING_WRITER.write}(${input})
          ${STRING_WRITER.close}
        } ${nullBranch}else {
          json += ${prefix('')}
          ${otherValues}
        }
  `
}

// The serializer of a property value as one expression, or null.
function buildPropertyValueExpression (value, input) {
  const expression = buildNonNullValueExpression(value.code, input)
  return expression !== null && value.nullable
    ? `(${input} == null ? JSON_STR_NULL : ${expression})`
    : expression
}

function buildNonNullValueExpression (valueCode, input) {
  if (valueCode === buildPlainStringSerializer(input)) {
    return `(typeof ${input} === 'string' ? asString(${input}) : ${input} == null ? JSON_STR_EMPTY_STRING : ${input} instanceof Date ? asDateTime(${input}) : ${input} instanceof RegExp ? asString(${input}.source) : asString(${input}.toString()))`
  }
  if (valueCode.startsWith('json += ') && !valueCode.includes('\n')) {
    const expression = valueCode.slice(8)
    // `a ?? b` binds looser than `+`: keep it whole inside the concatenation
    return expression.endsWith(' ?? JSON_STR_NULL') ? `(${expression})` : expression
  }
  return null
}

// Appends key and value in one statement when the value is one expression:
// JavaScriptCore then builds a single rope.
function buildPropertyAppend (keyPrefix, value, input) {
  // A boolean and a `null` are one of two or one known texts: write them as one
  // literal with the key. asBoolean() only looks at the truthiness of the value.
  if (!value.nullable && value.code === `json += asBoolean(${input})`) {
    return `json += ${input} ? ${JSON.stringify(JSON.parse(keyPrefix) + 'true')} : ${JSON.stringify(JSON.parse(keyPrefix) + 'false')}`
  }
  if (!value.nullable && value.code === 'json += JSON_STR_NULL') {
    return `json += ${JSON.stringify(JSON.parse(keyPrefix) + 'null')}`
  }
  const expression = buildPropertyValueExpression(value, input)
  if (expression === null) {
    return `json += ${keyPrefix}
        ${buildValueStatements(value, input)}`
  }
  // the literal of a `const`: key and value are one literal
  if (expression.startsWith('"')) {
    return `json += ${JSON.stringify(JSON.parse(keyPrefix) + JSON.parse(expression))}`
  }
  return `json = json + ${keyPrefix} + ${expression}`
}

// The same when the key prefix starts with `{` or `,` depending on a flag: one
// statement per prefix, each with a literal.
function buildOptionalPropertyAppend (commaFlag, keyColon, value, input) {
  const commaPrefix = JSON.stringify(',' + keyColon)
  const openPrefix = JSON.stringify('{' + keyColon)
  const prefix = (text) => `(${commaFlag} ? ${JSON.stringify(',' + keyColon + text)} : ((${commaFlag} = true), ${JSON.stringify('{' + keyColon + text)}))`
  if (!value.nullable && value.code === `json += asBoolean(${input})`) {
    return `json += ${input} ? ${prefix('true')} : ${prefix('false')}`
  }
  if (!value.nullable && value.code === 'json += JSON_STR_NULL') {
    return `json += ${prefix('null')}`
  }
  const expression = buildPropertyValueExpression(value, input)
  if (expression === null) {
    return `json += ${commaFlag} ? ${commaPrefix} : ((${commaFlag} = true), ${openPrefix})
            ${buildValueStatements(value, input)}`
  }
  if (expression.startsWith('"')) {
    const literal = keyColon + JSON.parse(expression)
    return `json += ${commaFlag} ? ${JSON.stringify(',' + literal)} : ((${commaFlag} = true), ${JSON.stringify('{' + literal)})`
  }
  return `if (${commaFlag}) {
              json = json + ${commaPrefix} + ${expression}
            } else {
              ${commaFlag} = true
              json = json + ${openPrefix} + ${expression}
            }`
}

function buildInnerObject (context, location, objVar, isReturnForm) {
  const schema = location.schema

  const propertiesLocation = location.getPropertyLocation('properties')
  const requiredProperties = schema.required || []
  // Asked twice per comparison of the sort below and again for every
  // property: `required` is scanned once per property and the answer kept.
  const requiredByKey = new Map()
  const isRequiredProperty = (key) => {
    let required = requiredByKey.get(key)
    if (required === undefined) {
      required = requiredProperties.includes(key)
      requiredByKey.set(key, required)
    }
    return required
  }

  // Should serialize required properties first. A property whose schema is
  // `false` is never written.
  const propertiesKeys = Object.keys(schema.properties || {}).filter(
    (key) => !isFalseSchema(context, propertiesLocation.getPropertyLocation(key))
  ).sort(
    (key1, key2) => {
      const required1 = isRequiredProperty(key1)
      const required2 = isRequiredProperty(key2)
      return required1 === required2 ? 0 : required1 ? -1 : 1
    }
  )
  const propertiesKeysSet = new Set(propertiesKeys)

  let code = ''

  for (const key of requiredProperties) {
    if (!propertiesKeysSet.has(key)) {
      const sanitizedKey = JSON.stringify(key)
      code += `if (${readProperty(objVar, key, sanitizedKey)} === undefined) throw new Error('${sanitizedKey.replace(/'/g, '\\\'')} is required!')\n`
    }
  }

  const localUid = context.uid++
  let addComma = ''
  let emptyObjectGuard = null

  // propertiesKeys is sorted required-first; the guard checks [0] is required because
  // otherwise additionalProperties/patternProperties would emit a stray `{ ,"k":v }`.
  if (propertiesKeys.length > 0 && isRequiredProperty(propertiesKeys[0])) {
    // The first property is required, so it always emits (or throws): fold the
    // object-open brace into its key prefix. Subsequent properties fold the
    // comma into their key prefix the same way, cutting one append per property.
    for (let i = 0; i < propertiesKeys.length; i++) {
      const key = propertiesKeys[i]
      const propertyLocation = propertiesLocation.getPropertyLocation(key)

      let resolvedLocation = propertyLocation
      if (propertyLocation.schema.$ref) {
        resolvedLocation = resolveRef(context, propertyLocation)
      }

      const sanitizedKey = JSON.stringify(key)
      const value = `value_${key.replace(/[^a-zA-Z0-9]/g, '_')}_${context.uid++}`
      const defaultValue = resolvedLocation.schema.default
      const isRequired = isRequiredProperty(key)
      const keyPrefix = (i === 0 ? '{' : ',') + sanitizedKey + ':'

      code += isPlainStringSchema(resolvedLocation.schema)
        ? `
      const ${value} = ${readProperty(objVar, key, sanitizedKey)}
      if (${value} !== undefined) {
        ${buildStringValue(resolvedLocation.schema, value, (text) => JSON.stringify(keyPrefix + text))}
      }`
        : `
      const ${value} = ${readProperty(objVar, key, sanitizedKey)}
      if (${value} !== undefined) {
        ${buildPropertyAppend(JSON.stringify(keyPrefix), buildNonNullValue(context, resolvedLocation, value), value)}
      }`

      if (defaultValue !== undefined) {
        code += ` else {
        json += ${JSON.stringify(keyPrefix + JSON.stringify(defaultValue))}
      }
      `
      } else if (isRequired) {
        code += ` else {
        throw new Error('${sanitizedKey.replace(/'/g, '\\\'')} is required!')
      }
      `
      } else {
        code += '\n'
      }
    }

    addComma = 'json += JSON_STR_COMMA'
  } else {
    // No property is guaranteed to emit: fold `{` into whichever property
    // emits first, and only emit a bare `{` when none does.
    const needsRuntimeComma = propertiesKeys.length > 1 || schema.patternProperties || (schema.additionalProperties !== undefined && schema.additionalProperties !== false)

    if (needsRuntimeComma) {
      code += `let addComma_${localUid} = false\n`
      addComma = `json += addComma_${localUid} ? JSON_STR_COMMA : ((addComma_${localUid} = true), JSON_STR_BEGIN_OBJECT)`
      emptyObjectGuard = `if (!addComma_${localUid}) json += JSON_STR_BEGIN_OBJECT\n`
    } else if (propertiesKeys.length === 0) {
      code += 'json += JSON_STR_BEGIN_OBJECT\n'
    }

    for (const key of propertiesKeys) {
      let propertyLocation = propertiesLocation.getPropertyLocation(key)
      if (propertyLocation.schema.$ref) {
        propertyLocation = resolveRef(context, propertyLocation)
      }

      const sanitizedKey = JSON.stringify(key)
      const value = `value_${key.replace(/[^a-zA-Z0-9]/g, '_')}_${context.uid++}`
      const defaultValue = propertyLocation.schema.default
      const isRequired = isRequiredProperty(key) // Should be false here but good to keep
      const keyColon = sanitizedKey + ':'
      const prefixExpr = (text) => needsRuntimeComma
        ? `(addComma_${localUid} ? ${JSON.stringify(',' + text)} : ((addComma_${localUid} = true), ${JSON.stringify('{' + text)}))`
        : JSON.stringify('{' + text)
      // buildNonNullValue() may rewrite the schema: only run it when needed.
      const addProperty = () => {
        const propertyValue = buildNonNullValue(context, propertyLocation, value)
        return needsRuntimeComma
          ? buildOptionalPropertyAppend(`addComma_${localUid}`, keyColon, propertyValue, value)
          : buildPropertyAppend(JSON.stringify('{' + keyColon), propertyValue, value)
      }

      code += isPlainStringSchema(propertyLocation.schema)
        ? `
          const ${value} = ${readProperty(objVar, key, sanitizedKey)}
          if (${value} !== undefined) {
            ${buildStringValue(propertyLocation.schema, value, (text) => prefixExpr(keyColon + text))}
          }`
        : `
          const ${value} = ${readProperty(objVar, key, sanitizedKey)}
          if (${value} !== undefined) {
            ${addProperty()}
          }`

      if (defaultValue !== undefined) {
        const defaultProperty = sanitizedKey + ':' + JSON.stringify(defaultValue)
        if (needsRuntimeComma) {
          // The default is a literal, so the comma or the brace is folded into it
          code += ` else {
            json += addComma_${localUid} ? ${JSON.stringify(',' + defaultProperty)} : ((addComma_${localUid} = true), ${JSON.stringify('{' + defaultProperty)})
          }
          `
        } else {
          // Single optional property with default: `{` is folded into the
          // default literal so the absent branch still opens the object.
          code += ` else {
            json += ${JSON.stringify('{' + defaultProperty)}
          }
          `
        }
      } else if (isRequired) {
        // Should not happen if requiredProperties.length === 0 but safety
        code += ` else {
            throw new Error('${sanitizedKey.replace(/'/g, '\\\'')} is required!')
          }
          `
      } else if (!needsRuntimeComma) {
        // Single optional property: `{` is folded into its key, so emit `{`
        // when the property is absent.
        code += ` else {
            json += JSON_STR_BEGIN_OBJECT
          }
          `
      } else {
        code += '\n'
      }
    }
  }

  if (schema.patternProperties || schema.additionalProperties) {
    code += buildExtraObjectPropertiesSerializer(context, location, addComma, objVar)
  }

  if (emptyObjectGuard !== null) {
    code += emptyObjectGuard
  }

  // Named object serializers can return `json + '}'` directly, saving one
  // append + intermediate assignment in the hot per-item path.
  code += isReturnForm
    ? '\nreturn json + JSON_STR_END_OBJECT\n'
    : '\njson += JSON_STR_END_OBJECT\n'
  return code
}

function mergeLocations (context, mergedSchemaId, mergedLocations) {
  for (let i = 0, mergedLocationsLength = mergedLocations.length; i < mergedLocationsLength; i++) {
    const location = mergedLocations[i]
    const schema = location.schema
    if (schema.$ref) {
      mergedLocations[i] = resolveRef(context, location)
    }
  }

  const mergedSchemas = []
  for (const location of mergedLocations) {
    const schema = cloneOriginSchema(context, location.schema, location.schemaId)
    delete schema.$id

    mergedSchemas.push(schema)
  }

  const mergedSchema = loadMergeSchemas()(mergedSchemas)
  const mergedLocation = new Location(mergedSchema, mergedSchemaId)

  getRefResolver(context).addSchema(mergedSchema, mergedSchemaId)
  return mergedLocation
}

function cloneOriginSchema (context, schema, schemaId) {
  const clonedSchema = Array.isArray(schema) ? [] : {}

  if (
    typeof schema.$id === 'string' &&
    schema.$id.charAt(0) !== '#'
  ) {
    schemaId = schema.$id
  }

  const mergedSchemaRef = context.mergedSchemasIds.get(schema)
  if (mergedSchemaRef) {
    context.mergedSchemasIds.set(clonedSchema, mergedSchemaRef)
  }

  for (const key in schema) {
    let value = schema[key]

    if (key === '$ref' && typeof value === 'string' && value.charAt(0) === '#') {
      value = schemaId + value
    }

    if (typeof value === 'object' && value !== null) {
      value = cloneOriginSchema(context, value, schemaId)
    }

    clonedSchema[key] = value
  }

  return clonedSchema
}

function toJSON (variableName) {
  return `(${variableName} && typeof ${variableName}.toJSON === 'function')
    ? ${variableName}.toJSON()
    : ${variableName}
  `
}

function buildObject (context, location, input) {
  const schema = location.schema

  if (context.functionsNamesBySchema.has(schema)) {
    const funcName = context.functionsNamesBySchema.get(schema)
    return `json += ${funcName}(${input})`
  }

  const nullable = schema.nullable === true

  const schemaId = location.schemaId || ''
  const jsonPointer = location.jsonPointer || ''
  const fullPath = `${schemaId}#${jsonPointer}`

  if (context.recursivePaths.has(fullPath) || context.buildingSet.has(schema) || schemaId !== '') {
    const functionName = generateFuncName(context)
    context.functionsNamesBySchema.set(schema, functionName)

    const schemaRef = getSafeSchemaRef(context, location)

    const functionCode = `
      // ${asComment(schemaRef)}
      function ${functionName} (input) {
        const obj = ${toJSON('input')}
        if (obj == null) return ${nullable ? 'JSON_STR_NULL' : 'JSON_STR_EMPTY_OBJECT'}
        let json = ''

        ${buildInnerObject(context, location, 'obj', true)}
      }
    `

    context.functions.push(functionCode)
    return `json += ${functionName}(${input})`
  }

  context.buildingSet.add(schema)
  const objVar = `obj_${context.uid++}`
  const code = `
    const ${objVar} = ${toJSON(input)}
    if (${objVar} == null) {
      json += ${nullable ? 'JSON_STR_NULL' : 'JSON_STR_EMPTY_OBJECT'}
    } else {
      ${buildInnerObject(context, location, objVar)}
    }
  `
  context.buildingSet.delete(schema)
  return code
}

// Per-element condition under which a native JSON.stringify(array) is
// byte-identical to the generated per-item serializer for primitive item
// schemas, plus the minimum array length at which copying beats the existing
// loop. Returns null when the item schema uses any keyword that changes
// serialization dispatch, or when the kind never wins (boolean before V8 13.8:
// 'true'/'false' concat is already cheap; the copy loses 25-44% at every size
// on Node 24).
function getPrimitiveArrayFastPathCondition (itemsSchema) {
  if (
    Array.isArray(itemsSchema) ||
    itemsSchema.$ref !== undefined ||
    typeof itemsSchema.type !== 'string' ||
    itemsSchema.const !== undefined ||
    itemsSchema.nullable === true ||
    itemsSchema.allOf !== undefined ||
    itemsSchema.anyOf !== undefined ||
    itemsSchema.oneOf !== undefined ||
    itemsSchema.if !== undefined
  ) {
    return null
  }
  switch (itemsSchema.type) {
    case 'number':
      // asNumber(): NaN throws, Infinity serializes as null, every other
      // number renders via ToString, exactly like JSON.stringify. The cutoff
      // is in NUMBER_ARRAY_FAST_PATH.
      return NUMBER_ARRAY_FAST_PATH
    case 'integer':
      // asInteger(): only integer numbers skip the (rounding-dependent)
      // parseInteger path; those render via ToString like JSON.stringify.
      // Small-int ToString is cached, so the loop stays cheap for longer;
      // the cutoff is in INTEGER_ARRAY_FAST_PATH.
      return INTEGER_ARRAY_FAST_PATH
    case 'boolean':
      return BOOLEAN_ARRAY_FAST_PATH
    default:
      return null
  }
}

// Item schema { type: 'string' } with no format, nullable, const, or combinator.
// Other keywords (enum, pattern, minLength) are not applied while serializing.
function isPlainStringItemsSchema (schema) {
  if (schema.type !== 'string') {
    return false
  }
  if (schema.format !== undefined) {
    return false
  }
  if (schema.nullable === true) {
    return false
  }
  if (schema.const !== undefined) {
    return false
  }
  if (schema.allOf !== undefined) {
    return false
  }
  if (schema.anyOf !== undefined) {
    return false
  }
  if (schema.oneOf !== undefined) {
    return false
  }
  if (schema.if !== undefined) {
    return false
  }
  return true
}

function buildArray (context, location, input) {
  const schema = location.schema

  let itemsLocation = location.getPropertyLocation('items')
  // `items: false` next to `prefixItems` only closes the tuple. `prefixItems` is
  // not supported, so its items are still written as they are.
  if (!itemsLocation.schema && (itemsLocation.schema !== false || schema.prefixItems !== undefined)) {
    itemsLocation.schema = {}
  }

  if (itemsLocation.schema.$ref) {
    itemsLocation = resolveRef(context, itemsLocation)
  }

  const itemsSchema = itemsLocation.schema
  const plainStringFastPath = context.largeArrayMechanism !== 'json-stringify' &&
    !Array.isArray(itemsSchema) &&
    isPlainStringItemsSchema(itemsSchema)

  if (context.functionsNamesBySchema.has(schema)) {
    const funcName = context.functionsNamesBySchema.get(schema)
    return `json += ${funcName}(${input})`
  }

  const nullable = schema.nullable === true

  const schemaId = location.schemaId || ''
  const jsonPointer = location.jsonPointer || ''
  const fullPath = `${schemaId}#${jsonPointer}`

  if (context.recursivePaths.has(fullPath) || context.buildingSet.has(schema) || schemaId !== '') {
    const functionName = generateFuncName(context)
    context.functionsNamesBySchema.set(schema, functionName)

    const schemaRef = getSafeSchemaRef(context, location)

    let functionCode = `
    function ${functionName} (obj) {
      // ${asComment(schemaRef)}
      let json = ''
  `

    functionCode += `
    if (obj == null) return ${nullable ? 'JSON_STR_NULL' : 'JSON_STR_EMPTY_ARRAY'}
    if (!Array.isArray(obj)) {
      throw new TypeError(${JSON.stringify(`The value of '${schemaRef}' does not match schema definition.`)})
    }
    const arrayLength = obj.length
  `

    if (!schema.additionalItems && Array.isArray(itemsSchema)) {
      functionCode += `
      if (arrayLength > ${itemsSchema.length}) {
        throw new Error(\`Item at ${itemsSchema.length} does not match schema definition.\`)
      }
    `
    }

    if (context.largeArrayMechanism === 'json-stringify') {
      functionCode += `if (arrayLength >= ${context.largeArraySize}) return JSON.stringify(obj)\n`
    } else if (plainStringFastPath) {
      // Copy strings once; the helper resumes ordered coercion on the first miss.
      functionCode += `
      if (typeof arrayLength === 'number' && arrayLength >= ${STRING_ARRAY_FAST_PATH_MIN_LENGTH} && Number.isInteger(arrayLength) && arrayLength <= 0xffffffff) {
        return asPlainStringArray(obj, arrayLength)
      }
      `
    } else {
      const fastPath = getPrimitiveArrayFastPathCondition(itemsSchema)
      if (fastPath) {
        const valueCode = buildValue(context, itemsLocation, 'v')
        const short = fastPath.short
        const template = `fjsCopyTemplate_${functionName}`
        const skip = `fjsShortSkip_${functionName}`
        const delay = `fjsShortDelay_${functionName}`
        // asInteger writes null and undefined as zero for non-nullable items.
        // Bun prefers coalescing on read. On V8 keep the check off the hot loop.
        const { integerDefault, bunInteger } = short
        const itemDefault = ['', integerDefault][bunInteger]
        const onNull = [`if (v == null) {
                  copy[i] = 0
                  continue
                }`, ''][bunInteger]
        const backoff = `${skip} = ${delay}
          if (${delay} < 63) ${delay} = ${delay} * 2 + 1`
        // A function of its own, so the array function stays small enough to inline.
        const shortFunctionCode = `
        const ${template} = serializer.copyTemplates.${short.template}
        let ${skip} = 0
        let ${delay} = 0
        function ${functionName}_short (obj, arrayLength) {
          let json
          const v = obj[0]${integerDefault}
          if ((${short.condition}) && ${template}.constructor === Array && Array[Symbol.species] === Array) {
            const copy = ${short.copy.replaceAll('TEMPLATE', template)}
            if (Array.prototype.toJSON !== undefined) Object.setPrototypeOf(copy, null)
            copy[0] = ${short.store}
            for (let i = 1; i < arrayLength; i++) {
              const v = obj[i]${itemDefault}
              if (!(${short.condition})) {
                ${onNull}
                ${backoff}
                if (i < 8) {
                  json = JSON_STR_BEGIN_ARRAY
                  for (let j = 0; j < i; j++) {
                    const v = copy[j]
                    ${valueCode}
                    json += JSON_STR_COMMA
                  }
                } else {
                  copy.length = i
                  json = JSON.stringify(copy).slice(0, -1) + JSON_STR_COMMA
                }
                ${valueCode}
                for (i++; i < arrayLength; i++) {
                  json += JSON_STR_COMMA
                  const v = obj[i]
                  ${valueCode}
                }
                return json + JSON_STR_END_ARRAY
              }
              copy[i] = ${short.store}
            }
            ${delay} = 0
            return JSON.stringify(copy)
          }
          // The first item is already read: finish with the plain loop, no copy made.
          ${backoff}
          json = JSON_STR_BEGIN_ARRAY
          ${valueCode}
          for (let i = 1; i < arrayLength; i++) {
            json += JSON_STR_COMMA
            const v = obj[i]
            ${valueCode}
          }
          return json + JSON_STR_END_ARRAY
        }
        `
        const shortCode = `
        if (typeof arrayLength === 'number' && arrayLength >= ${short.minLength} && Number.isInteger(arrayLength) && ${short.range}) {
          if (${skip} === 0) return ${functionName}_short(obj, arrayLength)
          ${skip}--
        }
        `
        functionCode = ['', shortFunctionCode][short.enabled] + functionCode + ['', shortCode][short.enabled]
        const longCondition = `typeof arrayLength === 'number' && arrayLength >= ${fastPath.minLength} && Number.isInteger(arrayLength) && arrayLength <= 0xffffffff`
        const longBody = `const copy = new Array(arrayLength)
          // V8's side-effect-free JSON.stringify fast path (V8 >= 13.8) requires
          // the standard Array.prototype; a null prototype halves its throughput.
          // Only detach the prototype when a toJSON hook would otherwise be called.
          if (Array.prototype.toJSON !== undefined) Object.setPrototypeOf(copy, null)
          for (let i = 0; i < arrayLength; i++) {
            const v = obj[i]
            if (!(${fastPath.condition})) {
              // Serialize the captured prefix, then resume at the first miss.
              // Never reread getters or read ahead of an item's coercion.
              copy.length = i
              json = JSON.stringify(copy).slice(0, -1)
              if (i > 0) json += JSON_STR_COMMA
              ${valueCode}
              for (i++; i < arrayLength; i++) {
                json += JSON_STR_COMMA
                const v = obj[i]
                ${valueCode}
              }
              return json + JSON_STR_END_ARRAY
            }
            copy[i] = v
          }
          return JSON.stringify(copy)`
        // Keep the original long-array loop in the generated serializer.
        functionCode += ['', `
        // Copying small arrays costs more than the existing loop.
        if (${longCondition}) {
          ${longBody}
        }
      `][fastPath.long]
      }
    }

    functionCode += `
    json += JSON_STR_BEGIN_ARRAY
  `

    if (Array.isArray(itemsSchema)) {
      for (let i = 0, itemsSchemaLength = itemsSchema.length; i < itemsSchemaLength; i++) {
        let item = itemsSchema[i]
        let itemLocation = itemsLocation.getPropertyLocation(i)
        if (itemLocation.schema.$ref) {
          itemLocation = resolveRef(context, itemLocation)
          item = itemLocation.schema
        }
        const value = `value_${i}`
        functionCode += `const ${value} = obj[${i}]`
        const tmpRes = buildValue(context, itemLocation, value)
        functionCode += `
        if (${i} < arrayLength) {
          if (${buildTupleItemCondition(item, value)}) {
            if (${i}) {
              json += JSON_STR_COMMA
            }
            ${tmpRes}
          } else {
            throw new Error(\`Item at ${i} does not match schema definition.\`)
          }
        }
        `
      }

      if (schema.additionalItems === true) {
        functionCode += `
        for (let i = ${itemsSchema.length}; i < arrayLength; i++) {
          if (i) {
            json += JSON_STR_COMMA
          }
          json += JSON.stringify(obj[i]) ?? JSON_STR_NULL
        }`
      } else if (schema.additionalItems) {
        const value = `value_additional_${context.uid++}`
        const code = buildValue(context, location.getPropertyLocation('additionalItems'), value)
        functionCode += `
        for (let i = ${itemsSchema.length}; i < arrayLength; i++) {
          if (i) {
            json += JSON_STR_COMMA
          }
          const ${value} = obj[i]
          ${code}
        }`
      }
    } else {
      const code = buildValue(context, itemsLocation, 'value')
      functionCode += `
      if (arrayLength > 0) {
        const value = obj[0]
        ${code}
        for (let i = 1; i < arrayLength; i++) {
          json += JSON_STR_COMMA
          const value = obj[i]
          ${code}
        }
      }`
    }

    functionCode += `
      return json + JSON_STR_END_ARRAY
    }`

    context.functions.push(functionCode)
    return `json += ${functionName}(${input})`
  }

  context.buildingSet.add(schema)
  const safeSchemaRef = getSafeSchemaRef(context, location)
  const objVar = `obj_${context.uid++}`
  let inlinedCode = `
    const ${objVar} = ${input}
    if (${objVar} == null) {
      json += ${nullable ? 'JSON_STR_NULL' : 'JSON_STR_EMPTY_ARRAY'}
    } else if (!Array.isArray(${objVar})) {
      throw new TypeError(${JSON.stringify(`The value of '${safeSchemaRef}' does not match schema definition.`)})
    } else {
      const arrayLength_${objVar} = ${objVar}.length
  `

  if (!schema.additionalItems && Array.isArray(itemsSchema)) {
    inlinedCode += `
      if (arrayLength_${objVar} > ${itemsSchema.length}) {
        throw new Error(\`Item at ${itemsSchema.length} does not match schema definition.\`)
      }
    `
  }

  if (context.largeArrayMechanism === 'json-stringify') {
    inlinedCode += `if (arrayLength_${objVar} >= ${context.largeArraySize}) json += JSON.stringify(${objVar})\n else {`
  } else if (plainStringFastPath) {
    inlinedCode += `
      let fjsPlain_${objVar}
      if (typeof arrayLength_${objVar} === 'number' && arrayLength_${objVar} >= ${STRING_ARRAY_FAST_PATH_MIN_LENGTH} && Number.isInteger(arrayLength_${objVar}) && arrayLength_${objVar} <= 0xffffffff) fjsPlain_${objVar} = asPlainStringArray(${objVar}, arrayLength_${objVar})
      if (fjsPlain_${objVar} !== undefined) json += fjsPlain_${objVar}
      else {
    `
  }

  inlinedCode += `
    json += JSON_STR_BEGIN_ARRAY
  `

  if (Array.isArray(itemsSchema)) {
    const localUid = context.uid++
    inlinedCode += `let addComma_${localUid} = false\n`
    for (let i = 0, itemsSchemaLength = itemsSchema.length; i < itemsSchemaLength; i++) {
      let item = itemsSchema[i]
      let itemLocation = itemsLocation.getPropertyLocation(i)
      if (itemLocation.schema.$ref) {
        itemLocation = resolveRef(context, itemLocation)
        item = itemLocation.schema
      }
      const value = `value_${i}_${context.uid++}`
      inlinedCode += `const ${value} = ${objVar}[${i}]`
      const tmpRes = buildValue(context, itemLocation, value)
      inlinedCode += `
        if (${i} < arrayLength_${objVar}) {
          if (${buildTupleItemCondition(item, value)}) {
            !addComma_${localUid} && (addComma_${localUid} = true) || (json += JSON_STR_COMMA)
            ${tmpRes}
          } else {
            throw new Error(\`Item at ${i} does not match schema definition.\`)
          }
        }
        `
    }

    if (schema.additionalItems === true) {
      inlinedCode += `
        for (let i = ${itemsSchema.length}; i < arrayLength_${objVar}; i++) {
          !addComma_${localUid} && (addComma_${localUid} = true) || (json += JSON_STR_COMMA)
          json += JSON.stringify(${objVar}[i]) ?? JSON_STR_NULL
        }`
    } else if (schema.additionalItems) {
      const value = `value_additional_${context.uid++}`
      const code = buildValue(context, location.getPropertyLocation('additionalItems'), value)
      inlinedCode += `
        for (let i = ${itemsSchema.length}; i < arrayLength_${objVar}; i++) {
          !addComma_${localUid} && (addComma_${localUid} = true) || (json += JSON_STR_COMMA)
          const ${value} = ${objVar}[i]
          ${code}
        }`
    }
  } else {
    const code = buildValue(context, itemsLocation, 'value')
    inlinedCode += `
      if (arrayLength_${objVar} > 0) {
        const value = ${objVar}[0]
        ${code}
        for (let i = 1; i < arrayLength_${objVar}; i++) {
          json += JSON_STR_COMMA
          const value = ${objVar}[i]
          ${code}
        }
      }`
  }

  inlinedCode += `
    json += JSON_STR_END_ARRAY
  `

  if (context.largeArrayMechanism === 'json-stringify' || plainStringFastPath) {
    inlinedCode += '}'
  }

  inlinedCode += '}'
  context.buildingSet.delete(schema)
  return inlinedCode
}

function buildArrayTypeCondition (type, accessor) {
  let condition
  switch (type) {
    case 'null':
      condition = `${accessor} == null`
      break
    case 'string':
      condition = `typeof ${accessor} === 'string' ||
      ${accessor} == null ||
      ${accessor} instanceof Date ||
      ${accessor} instanceof RegExp ||
      (
        typeof ${accessor} === "object" &&
        typeof ${accessor}.toString === "function" &&
        ${accessor}.toString !== Object.prototype.toString
      )`
      break
    case 'integer':
      condition = `Number.isInteger(${accessor})`
      break
    case 'number':
      condition = `Number.isFinite(${accessor})`
      break
    case 'boolean':
      condition = `typeof ${accessor} === 'boolean'`
      break
    case 'object':
      condition = `${accessor} && typeof ${accessor} === 'object' && ${accessor}.constructor === Object`
      break
    case 'array':
      condition = `Array.isArray(${accessor})`
      break
    default:
      if (Array.isArray(type)) {
        const conditions = type.map((subType) => {
          return buildArrayTypeCondition(subType, accessor)
        })
        condition = `(${conditions.join(' || ')})`
      }
  }
  return condition
}

// A nullable tuple item accepts null on top of its declared type(s);
// buildValue() then serializes it as `null`.
function buildTupleItemCondition (item, accessor) {
  const condition = buildArrayTypeCondition(item.type, accessor)
  // Without a type there is nothing to check up front (anyOf, oneOf, const,
  // enum, {} ...); buildValue() validates and serializes the item itself.
  if (condition === undefined) return 'true'
  return item.nullable === true ? `${accessor} === null || ${condition}` : condition
}

function generateFuncName (context) {
  return 'anonymous' + context.functionsCounter++
}

// True for a value that toJSON() turns into an object, e.g. an ORM document. Its
// JSON is not a string, even though it can be coerced to one with toString().
const OBJECT_TO_JSON_TEST = `
    function hasObjectToJSON (value) {
      if (typeof value !== 'object' || value === null || value instanceof Date || typeof value.toJSON !== 'function') return false
      const json = value.toJSON()
      return typeof json === 'object' && json !== null && !Array.isArray(json)
    }
`

function buildMultiTypeSerializer (context, location, input) {
  const schema = location.schema
  const types = [...schema.type].sort(t1 => t1 === 'null' ? -1 : 1)

  // An object whose toJSON() returns an object is left to the object type.
  const stringIndex = types.indexOf('string')
  const objectAfterString = stringIndex !== -1 && types.indexOf('object') > stringIndex
  if (objectAfterString) context.hasObjectToJSONTest = true
  const toJSONTest = objectAfterString ? ` && !hasObjectToJSON(${input})` : ''

  let code = ''

  types.forEach((type, index) => {
    location.schema = { ...location.schema, type }
    const nestedResult = buildSingleTypeSerializer(context, location, input)

    const statement = index === 0 ? 'if' : 'else if'
    switch (type) {
      case 'null':
        code += `
          ${statement} (${input} == null) {
            ${nestedResult}
          }
          `
        break
      case 'string': {
        code += `
          ${statement}(
            typeof ${input} === "string" ||
            ${input} == null ||
            ${input} instanceof Date ||
            ${input} instanceof RegExp ||
            (
              typeof ${input} === "object" &&
              typeof ${input}.toString === "function" &&
              ${input}.toString !== Object.prototype.toString${toJSONTest}
            )
          ) {
            ${nestedResult}
          }
        `
        break
      }
      case 'array': {
        code += `
          ${statement}(Array.isArray(${input})) {
            ${nestedResult}
          }
        `
        break
      }
      case 'integer': {
        code += `
          ${statement}(Number.isInteger(${input}) || ${input} == null) {
            ${nestedResult}
          }
        `
        break
      }
      case 'object': {
        // An array is `typeof === 'object'`, so it would otherwise be captured
        // by this branch and serialized as an object (dropping its items). Exclude
        // arrays here so a sibling `array` type in the same `type` list can match.
        code += `
          ${statement}((typeof ${input} === "object" && !Array.isArray(${input})) || ${input} == null) {
            ${nestedResult}
          }
        `
        break
      }
      default: {
        code += `
          ${statement}(typeof ${input} === "${type}" || ${input} == null) {
            ${nestedResult}
          }
        `
        break
      }
    }
  })
  code += `
    else throw new TypeError(${JSON.stringify(`The value of '${getSafeSchemaRef(context, location)}' does not match schema definition.`)})
  `

  return code
}

// Untyped value: numbers, booleans and null are written directly, with the
// output of JSON.stringify; the rest goes through it. Strings are left to
// JSON.stringify: on Bun the string check made strings of 8 characters and
// more, and arrays, about 15% slower.
// JSON.stringify returns undefined for undefined, functions and symbols:
// write null instead, as JSON.stringify does for array items, so the output
// stays valid JSON.
// Kept on one line and ending in `?? JSON_STR_NULL`: buildNonNullValueExpression()
// then puts it in parentheses and the key is appended in the same statement.
function buildUntypedValue (input) {
  return `typeof ${input} === 'number' ? (Number.isFinite(${input}) ? '' + ${input} : JSON_STR_NULL) : typeof ${input} === 'boolean' ? (${input} ? 'true' : 'false') : ${input} === null ? JSON_STR_NULL : JSON.stringify(${input}) ?? JSON_STR_NULL`
}

function buildPlainStringSerializer (input) {
  return `
        if (typeof ${input} !== 'string') {
          if (${input} == null) {
            json += JSON_STR_EMPTY_STRING
          } else if (${input} instanceof Date) {
            json += asDateTime(${input})
          } else if (${input} instanceof RegExp) {
            json += asString(${input}.source)
          } else {
            json += asString(${input}.toString())
          }
        } else {
          json += asString(${input})
        }
        `
}

function buildSingleTypeSerializer (context, location, input) {
  const schema = location.schema

  switch (schema.type) {
    case 'null':
      return 'json += JSON_STR_NULL'
    case 'string': {
      if (schema.format === 'date-time') {
        return `json += asDateTime(${input})`
      } else if (schema.format === 'date') {
        return `json += asDate(${input})`
      } else if (schema.format === 'time') {
        return `json += asTime(${input})`
      } else if (schema.format === 'unsafe') {
        return `json += asUnsafeString(${input})`
      } else {
        return buildPlainStringSerializer(input)
      }
    }
    case 'integer':
      return `json += asInteger(${input})`
    case 'number':
      return `json += asNumber(${input})`
    case 'boolean':
      return `json += asBoolean(${input})`
    case 'object': {
      return buildObject(context, location, input)
    }
    case 'array': {
      return buildArray(context, location, input)
    }
    case undefined:
      return `json += ${buildUntypedValue(input)}`
    default:
      throw new Error(`${schema.type} unsupported`)
  }
}

// Finds the locations that are part of a cycle, and throws if a path that does
// not go twice through a location is deeper than maxDepth. Each location is
// walked once. The number of such paths can grow factorially with the number of
// locations, so they are only searched (see isTooDeep()) when the upper bound of
// their depth, computed from the strongly connected components of the graph
// (Tarjan's algorithm), does not fit under maxDepth.
function detectRecursiveSchemas (context, location) {
  const maxDepth = context.maxDepth
  // Per location string
  const nodes = new Map()
  // The locations whose component is not closed yet
  const open = []

  function addSchema (parent, location, schema, keyword, depth) {
    if (typeof schema === 'object' && schema !== null) {
      addLocation(parent, location.getPropertyLocation(keyword), depth)
    }
  }

  function addSchemaArray (parent, location, schemas, keyword, depth) {
    if (Array.isArray(schemas)) {
      const schemasLocation = location.getPropertyLocation(keyword)
      const schemasLength = schemas.length
      for (let i = 0; i < schemasLength; i++) {
        addLocation(parent, schemasLocation.getPropertyLocation(i), depth)
      }
    }
  }

  function addSchemaMap (parent, location, schemas, keyword, depth) {
    if (typeof schemas === 'object' && schemas !== null) {
      const schemasLocation = location.getPropertyLocation(keyword)
      for (const key in schemas) {
        addLocation(parent, schemasLocation.getPropertyLocation(key), depth)
      }
    }
  }

  function addLocation (parent, location, depth) {
    const schema = location.schema
    if (schema && typeof schema === 'object') {
      traverse(parent, location, depth, false)
    }
  }

  // Walks a location on its first visit, and records how its parent reaches it
  function traverse (parent, location, depth, isRefTarget) {
    if (depth > maxDepth) {
      throw schemaDepthError(maxDepth)
    }

    const { schema, schemaId, jsonPointer } = location

    let key = `${schemaId}#${jsonPointer}`
    let node = nodes.get(key)
    // Two schemas can share a location string: the next ones get another key
    while (node !== undefined && (node.location.schema !== schema || node.location.schemaId !== schemaId)) {
      key += ' '
      node = nodes.get(key)
    }

    const isFirstVisit = node === undefined
    if (isFirstVisit) {
      node = {
        location,
        // the nodes of its subschemas, one level deeper
        children: null,
        // the node its $ref resolves to, at the same depth
        refTarget: null,
        // the order of the first visits, and the lowest one known to be
        // reachable in its component
        index: nodes.size,
        lowLink: nodes.size,
        // the upper bound of the depth below it, or -1 until its component is closed
        height: -1,
        // the merges that failed below it
        failedMerges: 0,
        isTarget: false,
        isOnPath: false
      }
      nodes.set(key, node)
      open.push(node)
    }

    if (isRefTarget) {
      parent.refTarget = node
      node.isTarget = true
    } else if (parent !== null) {
      if (parent.children === null) {
        parent.children = [node]
      } else {
        parent.children.push(node)
      }
    }

    if (isFirstVisit) {
      const failedMergesBefore = context.unmemoizedMerges
      walk(node, schema, depth)
      node.failedMerges = Math.min(context.unmemoizedMerges - failedMergesBefore, MAX_FAILED_MERGES)
    } else {
      // Take the ids that walking it again would take
      context.unmemoizedMerges += node.failedMerges
      schemaIdCounter += node.failedMerges
    }
    if (node.height === -1 && node.lowLink < parent.lowLink) {
      parent.lowLink = node.lowLink
    }
  }

  function walk (node, schema, depth) {
    const location = node.location

    if (schema.$ref) {
      let target = null
      try {
        target = resolveRef(context, location)
      } catch (err) {
        if (!err.message.startsWith('Cannot find reference')) throw err
        // Validation will handle missing refs later
      }
      if (target !== null) {
        traverse(node, target, depth, true)
      }
    }

    const nestedDepth = depth + 1

    addSchema(node, location, schema.additionalItems, 'additionalItems', nestedDepth)
    addSchema(node, location, schema.additionalProperties, 'additionalProperties', nestedDepth)
    addSchema(node, location, schema.contains, 'contains', nestedDepth)
    addSchema(node, location, schema.else, 'else', nestedDepth)
    addSchema(node, location, schema.if, 'if', nestedDepth)
    addSchema(node, location, schema.not, 'not', nestedDepth)
    addSchema(node, location, schema.propertyNames, 'propertyNames', nestedDepth)
    addSchema(node, location, schema.then, 'then', nestedDepth)

    addSchemaArray(node, location, schema.allOf, 'allOf', nestedDepth)
    addSchemaArray(node, location, schema.anyOf, 'anyOf', nestedDepth)
    addSchemaArray(node, location, schema.oneOf, 'oneOf', nestedDepth)

    const items = schema.items
    if (Array.isArray(items)) {
      addSchemaArray(node, location, items, 'items', nestedDepth)
    } else {
      addSchema(node, location, items, 'items', nestedDepth)
    }

    addSchemaMap(node, location, schema.definitions, 'definitions', nestedDepth)
    addSchemaMap(node, location, schema.patternProperties, 'patternProperties', nestedDepth)
    addSchemaMap(node, location, schema.properties, 'properties', nestedDepth)

    const dependencies = schema.dependencies
    if (typeof dependencies === 'object' && dependencies !== null) {
      const dependenciesLocation = location.getPropertyLocation('dependencies')
      for (const key in dependencies) {
        if (!Array.isArray(dependencies[key])) {
          addLocation(node, dependenciesLocation.getPropertyLocation(key), nestedDepth)
        }
      }
    }

    if (node.lowLink === node.index) {
      closeComponent(node)
    }
  }

  // The depth below a node through its subschemas in the open component
  function getChainHeight (node) {
    let height = 0
    if (node.children !== null) {
      for (const child of node.children) {
        if (child.height === -1) {
          height = Math.max(height, 1 + getChainHeight(child))
        }
      }
    }
    return height
  }

  // The depth below a node through the components that are closed
  function getClosedHeight (node) {
    let height = node.refTarget === null ? 0 : Math.max(node.refTarget.height, 0)
    if (node.children !== null) {
      for (const child of node.children) {
        if (child.height >= height) {
          height = child.height + 1
        }
      }
    }
    return height
  }

  // Sets the height of the nodes opened since `first`, its component
  function closeComponent (first) {
    if (open[open.length - 1] === first) {
      open.pop()
      first.height = getClosedHeight(first)
      return
    }

    // Inside the component a path goes down through the subschemas of a
    // location to a $ref and continues from its target, each time another one.
    // The step back to a location it has met is part of such a chain.
    const component = open.splice(open.lastIndexOf(first))
    const refTargetsInside = new Set()
    let height = 0
    for (const node of component) {
      height = Math.max(height, getClosedHeight(node))
      if (node.refTarget !== null && node.refTarget.height === -1) {
        refTargetsInside.add(node.refTarget)
      }
      const { schemaId, jsonPointer } = node.location
      context.recursivePaths.add(`${schemaId}#${jsonPointer}`)
    }

    // The path starts at one of these targets, or at any other location
    let firstHeight = 0
    for (const node of component) {
      if (refTargetsInside.has(node)) {
        height += getChainHeight(node)
      } else {
        firstHeight = Math.max(firstHeight, getChainHeight(node))
      }
    }
    height += firstHeight

    for (const node of component) {
      node.height = height
    }
  }

  // Only a reference can enter a node other than through its unique
  // schema parent. Track the targets on the path, so visiting them in a
  // different order can reuse a completed search with the same exclusions.
  let nextBit = 1n
  function isTooDeep (node, depth, path) {
    if (depth > maxDepth) return true
    if (node.isOnPath || depth + node.height <= maxDepth) return false

    if (node.isTarget) {
      if (node.checked === undefined) {
        node.checked = new Map()
        node.bit = nextBit
        nextBit <<= 1n
      }
      path |= node.bit
      if (node.checked.get(path) >= depth) return false
    }

    node.isOnPath = true
    if (node.refTarget !== null && isTooDeep(node.refTarget, depth, path)) return true
    if (node.children !== null) {
      for (const child of node.children) {
        if (isTooDeep(child, depth + 1, path)) return true
      }
    }
    node.isOnPath = false
    if (node.isTarget) node.checked.set(path, depth)
    return false
  }

  let error = null
  try {
    traverse(null, location, 0, false)
  } catch (err) {
    // The depth error comes first if a path that was complete by then is too deep
    error = err
    for (const node of open) {
      node.height = Infinity
    }
  }
  const root = nodes.values().next().value
  if (root.height > maxDepth && isTooDeep(root, 0, 0n)) {
    throw schemaDepthError(maxDepth)
  }
  if (error !== null) throw error
}

function buildConstSerializer (location, input) {
  const schema = location.schema
  const type = schema.type

  const hasNullType = Array.isArray(type) && type.includes('null')

  let code = ''

  if (hasNullType) {
    code += `
      if (${input} == null) {
        json += JSON_STR_NULL
      } else {
    `
  }

  code += `json += ${JSON.stringify(JSON.stringify(schema.const))}`

  if (hasNullType) {
    code += `
      }
    `
  }

  return code
}

function buildAllOf (context, location, input) {
  const schema = location.schema

  let mergedSchemaId = context.mergedSchemasIds.get(schema)
  if (mergedSchemaId) {
    const mergedLocation = getMergedLocation(context, mergedSchemaId)
    return buildValue(context, mergedLocation, input)
  }

  mergedSchemaId = generateMergedSchemaId(context)
  context.mergedSchemasIds.set(schema, mergedSchemaId)

  const { allOf, ...schemaWithoutAllOf } = location.schema
  const dropAdditionalProperties = schemaWithoutAllOf.additionalProperties === false
  if (dropAdditionalProperties) delete schemaWithoutAllOf.additionalProperties

  const locations = [
    new Location(
      schemaWithoutAllOf,
      location.schemaId,
      location.jsonPointer
    )
  ]

  const allOfsLocation = location.getPropertyLocation('allOf')
  for (let i = 0, allOfLength = allOf.length; i < allOfLength; i++) {
    locations.push(allOfsLocation.getPropertyLocation(i))
  }

  const mergedLocation = mergeLocations(context, mergedSchemaId, locations)
  if (dropAdditionalProperties) mergedLocation.schema.additionalProperties = false
  return buildValue(context, mergedLocation, input)
}

function isEmptyObjectSchema (schema) {
  return Object.keys(schema).length === 0
}

function buildOneOf (context, location, input) {
  context.validatorSchemasIds.add(location.schemaId)

  const schema = location.schema

  const type = schema.anyOf ? 'anyOf' : 'oneOf'
  const { [type]: oneOfs, ...schemaWithoutAnyOf } = location.schema

  const locationWithoutOneOf = new Location(
    schemaWithoutAnyOf,
    location.schemaId,
    location.jsonPointer
  )
  const oneOfsLocation = location.getPropertyLocation(type)
  // When the anyOf/oneOf has no sibling keywords, a `$ref` option can be
  // built directly. Merging it with an empty sibling schema would clone the
  // target (often the root) and re-enter buildOneOf forever for multiple
  // fields that each `$ref: '#'` (https://github.com/fastify/fast-json-stringify/issues/724).
  const withoutIsEmpty = isEmptyObjectSchema(schemaWithoutAnyOf)

  let code = ''

  const branchesTypes = new Array(oneOfs.length)
  for (let index = 0; index < oneOfs.length; index++) {
    branchesTypes[index] = getBranchTypes(context, oneOfs[index])
  }
  const sameTypes = haveSameBranchTypes(branchesTypes)
  const branches = new Array(oneOfs.length)
  let lastObjectBranch = -1
  // Keep wide and mixed unions on Ajv. Long chains of property loads can
  // be much slower than a loop when object shapes vary between calls.
  const inlineRequired = type === 'oneOf' && context.options.ajv === undefined &&
    oneOfs.every(option => Array.isArray(option.required) &&
      option.required.length > 0 && option.required.length <= 8 &&
      Object.keys(option).length === 1)

  for (let index = 0, oneOfsLength = oneOfs.length; index < oneOfsLength; index++) {
    const optionLocation = oneOfsLocation.getPropertyLocation(index)
    const optionSchema = optionLocation.schema

    let nestedResult
    let stringBranch
    if (typeof optionSchema.$ref === 'string') {
      // resolveRef merges the option's own sibling keywords (memoized by
      // content), so the location it returns is stable across clones.
      const resolvedLocation = resolveRef(context, optionLocation)
      stringBranch = isStringBranch(resolvedLocation.schema)
      if (mayBeObjectBranch(resolvedLocation.schema)) lastObjectBranch = index
      let mergedLocation = resolvedLocation
      if (!withoutIsEmpty) {
        // Keyed by content, not by identity: the option is cloned on every
        // merge of its target, so a recursive $ref would otherwise be merged
        // again on each level (same as resolveRef for sibling keywords).
        // The siblings are cloned first so that their relative $refs are made
        // absolute: the same sibling text in two schemas must not share a key.
        const siblingLocation = new Location(
          cloneOriginSchema(context, schemaWithoutAnyOf, location.schemaId),
          location.schemaId,
          location.jsonPointer
        )
        const mergedSchemaKey = schemaKey([resolvedLocation.getSchemaRef(), siblingLocation.schema])
        let mergedSchemaId = context.mergedRefsIds.get(mergedSchemaKey)
        if (mergedSchemaId === undefined) {
          mergedSchemaId = generateMergedSchemaId(context)
          mergeLocations(context, mergedSchemaId, [siblingLocation, resolvedLocation])
          context.mergedRefsIds.set(mergedSchemaKey, mergedSchemaId)
        }
        mergedLocation = getMergedLocation(context, mergedSchemaId)
      }
      nestedResult = buildValue(context, mergedLocation, input)
    } else {
      stringBranch = isStringBranch(optionSchema)
      if (mayBeObjectBranch(optionSchema)) lastObjectBranch = index
      let mergedSchemaId = context.mergedSchemasIds.get(optionSchema)
      let mergedLocation = null
      if (mergedSchemaId) {
        mergedLocation = getMergedLocation(context, mergedSchemaId)
      } else {
        mergedSchemaId = generateMergedSchemaId(context)
        context.mergedSchemasIds.set(optionSchema, mergedSchemaId)

        mergedLocation = mergeLocations(context, mergedSchemaId, [
          locationWithoutOneOf,
          optionLocation
        ])
      }

      nestedResult = buildValue(context, mergedLocation, input)
    }

    branches[index] = {
      stringBranch,
      condition: buildTypedBranchValidation(context, optionLocation, input, oneOfs, branchesTypes, index, sameTypes, inlineRequired),
      nestedResult
    }
  }

  // The validator accepts any object with toJSON for a string. When toJSON()
  // returns an object, the object branches come first: a string branch before
  // them is only tried again, at the end, when none of them is valid.
  let fallback = ''
  for (let index = 0; index < branches.length; index++) {
    const { stringBranch, condition, nestedResult } = branches[index]
    const deferred = stringBranch && index < lastObjectBranch
    code += `
      ${index === 0 ? 'if' : 'else if'}(${deferred ? `!hasObjectToJSON(${input}) && (${condition})` : condition}) {
        ${nestedResult}
      }
    `
    if (deferred) {
      context.hasObjectToJSONTest = true
      fallback += `
      else if(${condition}) {
        ${nestedResult}
      }
    `
    }
  }
  code += fallback

  code += `
    else throw new TypeError(${JSON.stringify(`The value of '${getSafeSchemaRef(context, location)}' does not match schema definition.`)})
  `

  return code
}

function buildIfThenElse (context, location, input) {
  context.validatorSchemasIds.add(location.schemaId)

  const {
    if: ifSchema,
    then: thenSchema,
    else: elseSchema,
    ...schemaWithoutIfThenElse
  } = location.schema

  const rootLocation = new Location(
    schemaWithoutIfThenElse,
    location.schemaId,
    location.jsonPointer
  )

  const ifLocation = location.getPropertyLocation('if')
  const ifSchemaRef = getValidatorSchemaRef(context, ifLocation)
  context.validatorSchemaRefs.add(ifSchemaRef)

  // `then` is optional: a schema may pair `if` with `else` alone. In that case
  // the true branch adds no keywords, so it serializes with the root schema.
  let thenMergedLocation = rootLocation
  if (thenSchema !== undefined) {
    const thenLocation = location.getPropertyLocation('then')
    let thenMergedSchemaId = context.mergedSchemasIds.get(thenSchema)
    if (thenMergedSchemaId) {
      thenMergedLocation = getMergedLocation(context, thenMergedSchemaId)
    } else {
      thenMergedSchemaId = generateMergedSchemaId(context)
      context.mergedSchemasIds.set(thenSchema, thenMergedSchemaId)

      thenMergedLocation = mergeLocations(context, thenMergedSchemaId, [
        rootLocation,
        thenLocation
      ])
    }
  }

  if (!elseSchema) {
    return `
      if (${buildValidation(context, ifSchemaRef, input)}) {
        ${buildValue(context, thenMergedLocation, input)}
      } else {
        ${buildValue(context, rootLocation, input)}
      }
    `
  }

  const elseLocation = location.getPropertyLocation('else')
  let elseMergedSchemaId = context.mergedSchemasIds.get(elseSchema)
  let elseMergedLocation = null
  if (elseMergedSchemaId) {
    elseMergedLocation = getMergedLocation(context, elseMergedSchemaId)
  } else {
    elseMergedSchemaId = generateMergedSchemaId(context)
    context.mergedSchemasIds.set(elseSchema, elseMergedSchemaId)

    elseMergedLocation = mergeLocations(context, elseMergedSchemaId, [
      rootLocation,
      elseLocation
    ])
  }

  return `
    if (${buildValidation(context, ifSchemaRef, input)}) {
      ${buildValue(context, thenMergedLocation, input)}
    } else {
      ${buildValue(context, elseMergedLocation, input)}
    }
  `
}

function buildValue (context, location, input) {
  return buildValueStatements(buildNonNullValue(context, location, input), input)
}

// The statements that serialize a value, null included, from buildNonNullValue()
function buildValueStatements (value, input) {
  return value.nullable
    ? `
      if (${input} == null) {
        json += JSON_STR_NULL
      } else {
    ${value.code}
      }
    `
    : value.code
}

// The serializer of a value as `code`. With `nullable` it is the serializer
// of a value that is not null, and null is left to the caller.
function buildNonNullValue (context, location, input) {
  let schema = location.schema

  if (schema.$ref) {
    location = resolveRef(context, location)
    schema = location.schema
  }

  // Nothing is valid against `false`: fail instead of writing the raw value.
  if (schema === false) {
    return {
      nullable: false,
      code: `throw new TypeError(${JSON.stringify(`The value of '${getSafeSchemaRef(context, location)}' does not match schema definition.`)})`
    }
  }

  if (schema === true) {
    return { nullable: false, code: `json += ${buildUntypedValue(input)}` }
  }

  if (schema.allOf) {
    return { nullable: false, code: buildAllOf(context, location, input) }
  }

  if (schema.anyOf || schema.oneOf) {
    return { nullable: false, code: buildOneOf(context, location, input) }
  }

  if (schema.if && (schema.then || schema.else)) {
    return { nullable: false, code: buildIfThenElse(context, location, input) }
  }

  if (schema.type === undefined) {
    const inferredType = inferTypeByKeyword(schema)
    if (inferredType) {
      schema.type = inferredType
    }
  }

  const type = schema.type
  let code

  if (schema.const !== undefined) {
    code = buildConstSerializer(location, input)
  } else if (Array.isArray(type)) {
    code = buildMultiTypeSerializer(context, location, input)
  } else {
    code = buildSingleTypeSerializer(context, location, input)
  }

  return { nullable: schema.nullable === true, code }
}

module.exports = build
module.exports.default = build
module.exports.build = build

module.exports.validLargeArrayMechanisms = validLargeArrayMechanisms

module.exports.restore = function ({ code, validator, serializer }) {
  // eslint-disable-next-line
  return (Function.apply(null, ['validator', 'serializer', code])
    .apply(null, [validator, serializer]))
}
