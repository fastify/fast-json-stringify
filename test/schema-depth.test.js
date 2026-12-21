'use strict'

const { test } = require('node:test')
const build = require('..')

function createNestedSchema (depth) {
  let schema = { type: 'string' }

  for (let i = 0; i < depth; i++) {
    schema = {
      type: 'object',
      properties: { value: schema }
    }
  }

  return schema
}

function createNestedNotSchema (depth) {
  let schema = { type: 'string' }
  for (let i = 0; i < depth; i++) schema = { not: schema }
  return { anyOf: [schema] }
}

function createReferencedNotSchema (depth) {
  const definitions = {}
  for (let i = 0; i < depth; i++) {
    definitions[`schema-${i}`] = {
      not: i + 1 < depth
        ? { $ref: `#/definitions/schema-${i + 1}` }
        : { type: 'string' }
    }
  }
  return {
    definitions,
    anyOf: [{ $ref: '#/definitions/schema-0' }]
  }
}

test('rejects schemas deeper than the default maximum without exhausting the stack', (t) => {
  t.assert.throws(
    () => build(createNestedSchema(101)),
    (error) => {
      t.assert.equal(error.constructor, Error)
      t.assert.equal(error.message, 'schema exceeds maximum depth of 100')
      return true
    }
  )
  t.assert.doesNotThrow(() => build(createNestedSchema(100)))
})

test('accepted boundary is safe for eager and lazy Ajv compilation', (t) => {
  for (const createSchema of [createNestedNotSchema, createReferencedNotSchema]) {
    for (const compileValidators of [false, true]) {
      const stringify = build(createSchema(99), { compileValidators })
      t.assert.doesNotThrow(() => stringify(42))
    }
  }

  t.assert.throws(
    () => build(createReferencedNotSchema(100)),
    { message: 'schema exceeds maximum depth of 100' }
  )
})

test('rejects deeply nested non-schema values before dependency traversal', (t) => {
  let defaultValue = 'value'
  for (let i = 0; i < 2000; i++) defaultValue = { value: defaultValue }

  t.assert.throws(
    () => build({ allOf: [{ type: 'object', default: defaultValue }] }),
    { message: 'schema exceeds maximum depth of 100' }
  )
})

test('supports a configurable maximum schema depth', (t) => {
  t.assert.throws(
    () => build(createNestedSchema(3), { maxDepth: 2 }),
    { message: 'schema exceeds maximum depth of 2' }
  )
  t.assert.throws(
    () => build({ not: { not: { not: { type: 'string' } } } }, { maxDepth: 2 }),
    { message: 'schema exceeds maximum depth of 2' }
  )
  t.assert.doesNotThrow(() => build(createNestedSchema(3), { maxDepth: 3 }))
  t.assert.doesNotThrow(() => build({ type: 'string' }, { maxDepth: 0 }))
  t.assert.doesNotThrow(() => build(false, { maxDepth: 0 }))
  t.assert.throws(
    () => build({ type: 'object', properties: { value: true } }, { maxDepth: 0 }),
    { message: 'schema exceeds maximum depth of 0' }
  )
})

test('rejects invalid maximum schema depths', (t) => {
  t.assert.throws(() => build(null), { message: /^schema is invalid:/ })
  t.assert.throws(
    () => build({}, { maxDepth: '100' }),
    { message: 'Unsupported max schema depth 100. Expected an integer between 0 and 100.' }
  )
  t.assert.throws(
    () => build({}, { maxDepth: -1 }),
    { message: 'Unsupported max schema depth -1. Expected an integer between 0 and 100.' }
  )
  t.assert.throws(
    () => build({}, { maxDepth: 101 }),
    { message: 'Unsupported max schema depth 101. Expected an integer between 0 and 100.' }
  )
})

test('checks schema dependencies without treating property lists as schemas', (t) => {
  t.assert.doesNotThrow(() => build({
    type: 'object',
    definitions: {
      valueProp: { type: 'string' },
      any: true
    },
    // Include a $ref so recursive-schema detection runs and walks dependency
    // schema forms (property-list dependencies must still be ignored). Boolean
    // schemas must also be visited so traverse's non-object early-return stays covered.
    properties: {
      link: { $ref: '#/definitions/valueProp' },
      flag: { $ref: '#/definitions/any' },
      open: true
    },
    dependencies: {
      enabled: { properties: { value: { $ref: '#/definitions/valueProp' } } },
      value: ['enabled']
    }
  }, { maxDepth: 3 }))
})

test('checks external schemas before validating them recursively', (t) => {
  t.assert.throws(
    () => build({ type: 'string' }, {
      maxDepth: 1,
      schema: { external: createNestedSchema(2) }
    }),
    { message: '"external" schema exceeds maximum depth of 1' }
  )
})

test('counts nested schema levels reached through external references', (t) => {
  const externalSchemas = {
    first: {
      $id: 'first',
      type: 'object',
      properties: { value: { $ref: 'second' } }
    },
    second: {
      $id: 'second',
      type: 'object',
      properties: { value: { $ref: 'third' } }
    },
    third: {
      $id: 'third',
      type: 'object',
      properties: { value: { type: 'string' } }
    }
  }

  t.assert.throws(
    () => build({ $ref: 'first' }, { maxDepth: 1, schema: externalSchemas }),
    { message: 'schema exceeds maximum depth of 1' }
  )
  t.assert.doesNotThrow(() => build({ $ref: 'first' }, { maxDepth: 3, schema: externalSchemas }))
})

test('limits reference chains reached through validator-only keywords', (t) => {
  const externalSchemas = {}
  const dependencyCount = 1000

  for (let i = 0; i < dependencyCount; i++) {
    externalSchemas[`dependency-${i}`] = {
      $id: `dependency-${i}`,
      ...(i + 1 < dependencyCount
        ? { $ref: `dependency-${i + 1}` }
        : { type: 'string' })
    }
  }

  const schema = {
    anyOf: [{ not: { $ref: 'dependency-0' } }]
  }

  for (const compileValidators of [false, true]) {
    t.assert.throws(
      () => build(schema, { compileValidators, schema: externalSchemas }),
      { message: 'schema exceeds maximum depth of 100' }
    )
  }
})

test('walks references in non-schema values without recursive dependency discovery', (t) => {
  const externalSchemas = {}
  const dependencyCount = 10000

  for (let i = 0; i < dependencyCount; i++) {
    externalSchemas[`annotation-${i}`] = {
      $id: `annotation-${i}`,
      $ref: i + 1 < dependencyCount ? `annotation-${i + 1}` : 'root'
    }
  }

  t.assert.doesNotThrow(() => build({
    $id: 'root',
    type: 'string',
    anyOf: [{ type: 'string' }],
    default: { $ref: 'annotation-0' }
  }, { schema: externalSchemas }))
})

test('limits and detects reference-only chains', (t) => {
  const externalSchemas = {
    first: { $id: 'first', $ref: 'second' },
    second: { $id: 'second', $ref: 'third' },
    third: { $id: 'third', type: 'string' }
  }

  t.assert.throws(
    () => build({ $ref: 'first' }, { maxDepth: 1, schema: externalSchemas }),
    { message: 'schema exceeds maximum depth of 1' }
  )

  externalSchemas.third = { $id: 'third', $ref: 'first' }
  t.assert.throws(
    () => build({ $ref: 'first' }, { schema: externalSchemas }),
    { message: 'Cannot resolve circular reference "second"' }
  )
})

test('rejects circular object graphs before schema validation', (t) => {
  const schema = { type: 'object', properties: {} }
  schema.properties.self = schema

  t.assert.throws(
    () => build(schema),
    { message: 'schema contains a circular object reference; use $ref instead' }
  )
})

test('object walk accepts shared objects and rejects only cycles on the path', (t) => {
  const shared = { type: 'string' }
  const dag = {
    type: 'object',
    properties: { a: shared, b: shared, c: { anyOf: [shared, { not: shared }] } }
  }
  t.assert.equal(build(dag)({ a: 'x', b: 'y', c: 'z' }), '{"a":"x","b":"y","c":"z"}')

  const viaArray = { type: 'object', properties: {} }
  viaArray.properties.list = { type: 'array', items: [{ anyOf: [viaArray] }] }
  t.assert.throws(
    () => build({ type: 'string' }, { schema: { s: viaArray } }),
    { message: 'schema contains a circular object reference; use $ref instead' }
  )

  t.assert.throws(
    () => build({ type: 'string' }, { schema: { s: { a: { b: { c: {} } } } }, maxDepth: 1 }),
    { message: '"s" schema exceeds maximum depth of 1' }
  )

  const fn = function () {}
  fn.self = fn
  fn.nested = { a: { b: {} } }
  t.assert.throws(() => build(fn), { message: 'schema is invalid: data must be object,boolean' })
  t.assert.throws(() => build(fn, { maxDepth: 0 }), { message: 'schema is invalid: data must be object,boolean' })
  t.assert.throws(
    () => build({ type: 'string' }, { schema: { s: fn } }),
    { message: '"s" schema is invalid: data must be object,boolean' }
  )
})

test('a definition shared by several references counts the depth of each one', (t) => {
  // A definition reached through several $refs is walked once and its height
  // reused: compare with the same schema where every $ref has its own copy.
  const leaf = () => ({
    type: 'object',
    properties: { a: { type: 'object', properties: { b: { type: 'string' } } } }
  })
  const deep = (ref) => ({
    type: 'object',
    properties: { c: { type: 'object', properties: { d: { $ref: ref } } } }
  })
  const shapes = [
    (ref1, ref2) => ({ type: 'object', properties: { x: { $ref: ref1 }, y: deep(ref2) } }),
    (ref1, ref2) => ({ type: 'object', properties: { y: deep(ref1), x: { $ref: ref2 } } }),
    (ref1, ref2) => ({ type: 'array', items: [{ $ref: ref1 }, { anyOf: [deep(ref2)] }] })
  ]
  const run = (schema, maxDepth) => {
    try {
      return build(schema, { maxDepth })({ x: { a: { b: 'v' } }, y: { c: { d: { a: { b: 'w' } } } } })
    } catch (err) {
      return err.message
    }
  }

  t.plan(shapes.length * 10)
  for (const shape of shapes) {
    for (let maxDepth = 1; maxDepth <= 10; maxDepth++) {
      const shared = { definitions: { leaf: leaf() }, ...shape('#/definitions/leaf', '#/definitions/leaf') }
      const copies = { definitions: { leaf1: leaf(), leaf2: leaf() }, ...shape('#/definitions/leaf1', '#/definitions/leaf2') }
      t.assert.equal(run(shared, maxDepth), run(copies, maxDepth), `maxDepth ${maxDepth}`)
    }
  }
})

// `count` definitions that all reference each other
function createMutualReferences (count) {
  const definitions = {}
  for (let i = 0; i < count; i++) {
    const properties = {}
    for (let j = 0; j < count; j++) {
      properties[`p${j}`] = { $ref: `#/definitions/d${j}` }
    }
    definitions[`d${i}`] = { type: 'object', properties }
  }
  return { definitions, type: 'object', properties: { a: { $ref: '#/definitions/d0' } } }
}

test('walks each location of a recursive schema once', (t) => {
  // The number of paths is factorial: fail on the number of reads, not on time
  const countReads = (schemas) => {
    let reads = 0
    for (const key in schemas) {
      const properties = schemas[key].properties
      Object.defineProperty(schemas[key], 'properties', {
        enumerable: true,
        get () {
          if (++reads > 1e5) throw new Error('too many reads')
          return properties
        }
      })
    }
  }

  const mutual = createMutualReferences(12)
  countReads(mutual.definitions)
  t.assert.equal(build(mutual)({ a: { p3: { p11: { x: 1 } } } }), '{"a":{"p3":{"p11":{}}}}')

  // Siblings that differ give each child its own merged schema
  const root = { type: 'object', properties: {} }
  for (let i = 0; i < 12; i++) {
    root.properties[`p${i}`] = { $ref: '#', required: [`p${i}`] }
  }
  countReads({ root })
  t.assert.throws(() => build(root)({ p0: {} }), { message: '"p0" is required!' })
})

test('limits the depth of the paths through a recursive schema', (t) => {
  // One level to enter the definitions, one for each of them, and back to one
  const mutual = createMutualReferences(5)
  t.assert.throws(() => build(mutual, { maxDepth: 5 }), { message: 'schema exceeds maximum depth of 5' })
  t.assert.doesNotThrow(() => build(mutual, { maxDepth: 6 }))

  // The deepest path, x -> b -> a -> leaf, goes through `b` after it was walked from `a`
  const schema = {
    type: 'object',
    definitions: {
      a: {
        type: 'object',
        properties: {
          b: { $ref: '#/definitions/b' },
          leaf: { type: 'object', properties: { l1: { type: 'object', properties: { l2: { type: 'string' } } } } }
        }
      },
      b: { type: 'object', properties: { a: { $ref: '#/definitions/a' } } }
    },
    properties: { x: { $ref: '#/definitions/b' } }
  }
  t.assert.throws(() => build(schema, { maxDepth: 4 }), { message: 'schema exceeds maximum depth of 4' })
  t.assert.doesNotThrow(() => build(schema, { maxDepth: 5 }))

  // A path that is too deep is reported before an error found after it
  schema.properties.y = { $ref: 'missing#' }
  t.assert.throws(() => build(schema, { maxDepth: 4 }), { message: 'schema exceeds maximum depth of 4' })
  t.assert.throws(
    () => build(schema, { maxDepth: 5 }),
    { message: 'Cannot resolve ref "missing#". Schema with id "missing" is not found.' }
  )
})

test('adds up the depth of the references of a cycle', (t) => {
  const nest = (depth, schema) => depth === 0 ? schema : { type: 'object', properties: { n: nest(depth - 1, schema) } }
  // `a` is walked from n, then reached one level deeper from y: 2 + 3 + 3
  const schema = {
    ...nest(1, { $ref: '#/definitions/a' }),
    definitions: {
      a: nest(3, { $ref: '#/definitions/b' }),
      b: nest(3, { $ref: '#/definitions/a' })
    }
  }
  schema.properties.y = nest(1, { $ref: '#/definitions/a' })

  t.assert.throws(() => build(schema, { maxDepth: 7 }), { message: 'schema exceeds maximum depth of 7' })
  t.assert.doesNotThrow(() => build(schema, { maxDepth: 8 }))
})

test('counts the depth of a path that enters a cycle below one of its definitions', (t) => {
  const object = (properties) => ({ type: 'object', properties })
  const a = { $ref: '#/definitions/a' }
  // y -> a.b (1) -> c (2) -> a (3) -> d (4) -> e (5) -> f (6)
  const schema = {
    definitions: {
      a: object({ b: object({ c: object({ a }) }), d: object({ e: object({ f: a }) }) })
    },
    ...object({ y: { $ref: '#/definitions/a/properties/b' } })
  }
  t.assert.throws(() => build(schema, { maxDepth: 5 }), { message: 'schema exceeds maximum depth of 5' })
  t.assert.doesNotThrow(() => build(schema, { maxDepth: 6 }))
})

test('accepts a dense component whose depth bound overestimates its longest path', (t) => {
  // x and y are only reachable through d0, so a path meets one of them: the
  // deepest one has a depth of 16, the upper bound counts both and is 17
  const schema = createMutualReferences(14)
  for (const name of ['x', 'y']) {
    schema.definitions.d0.properties[name] = { $ref: `#/definitions/${name}` }
    schema.definitions[name] = { type: 'object', properties: { d0: { $ref: '#/definitions/d0' } } }
  }
  t.assert.doesNotThrow(() => build(schema, { maxDepth: 16 }))
})

test('checks a deeper entry even after a dense component has been searched', (t) => {
  const schema = createMutualReferences(12)
  for (const name of ['x', 'y']) {
    schema.definitions.d0.properties[name] = { $ref: `#/definitions/${name}` }
    schema.definitions[name] = { type: 'object', properties: { d0: { $ref: '#/definitions/d0' } } }
  }
  // Entering through d1 one level later allows a path through all twelve
  // definitions, then x or y and back to d0. The old search stopped early.
  schema.properties.late = { type: 'object', properties: { child: { $ref: '#/definitions/d1' } } }
  t.assert.throws(() => build(schema, { maxDepth: 14 }), { message: 'schema exceeds maximum depth of 14' })
  t.assert.doesNotThrow(() => build(schema, { maxDepth: 15 }))
})

test('bare root references preserve depth checks and recursive output', (t) => {
  const schema = {
    type: 'object',
    properties: { value: { type: 'integer' }, children: { type: 'array', items: { $ref: '#' } } }
  }
  for (const objectMechanism of ['native', 'default']) {
    t.assert.throws(() => build(schema, { objectMechanism, maxDepth: 1 }), { message: 'schema exceeds maximum depth of 1' })
    const stringify = build(schema, { objectMechanism, maxDepth: 2 })
    t.assert.equal(stringify({ children: [{ value: 2, extra: true }] }), '{"children":[{"value":2}]}')
  }
})

test('walks two schemas that share a location string', (t) => {
  // The pointer of "a/b" is the one a $ref uses for the literal key "a~1b"
  const schema = {
    type: 'object',
    definitions: {
      'a/b': { type: 'string' },
      aliases: { type: 'array', items: [{ $ref: '#/definitions/a~1b' }, { $ref: '#' }, { $ref: '#' }] },
      'a~1b': { type: 'object', properties: { c: { type: 'object', properties: { d: { type: 'string' } } } } }
    },
    properties: {
      x: { type: 'object', properties: { y: { $ref: '#/definitions/a~1b' } } }
    }
  }
  t.assert.throws(() => build(schema, { maxDepth: 3 }), { message: 'schema exceeds maximum depth of 3' })
  t.assert.equal(build(schema, { maxDepth: 4 })({ x: { y: { c: { d: 'v' } } } }), '{"x":{"y":{"c":{"d":"v"}}}}')
})

test('shared definitions combine the depth of the reference and its target', (t) => {
  const object = properties => ({ type: 'object', properties })
  const ref = () => ({ $ref: '#/definitions/user' })
  const schema = {
    ...object({ user: ref(), friends: { type: 'array', items: ref() } }),
    definitions: { user: object({ info: object({ id: { type: 'integer' } }) }) }
  }
  for (const objectMechanism of ['default', 'native']) {
    t.assert.throws(() => build(schema, { objectMechanism, maxDepth: 3 }), {
      message: 'schema exceeds maximum depth of 3'
    })
    for (const maxDepth of [4, 11, 12, 100]) {
      const stringify = build(schema, { objectMechanism, maxDepth })
      const user = { info: { id: 7, extra: 1 } }
      t.assert.equal(stringify({ user, friends: [user] }), '{"user":{"info":{"id":7}},"friends":[{"info":{"id":7}}]}')
    }
  }
})

test('a local reference inside definitions still checks the whole chain', (t) => {
  const definitions = {}
  for (let i = 0; i < 12; i++) {
    definitions[i] = {
      type: 'object',
      properties: { next: i === 11 ? { type: 'integer' } : { $ref: '#/definitions/' + (i + 1) } }
    }
  }
  const schema = { type: 'object', definitions, properties: { start: { $ref: '#/definitions/0' } } }
  t.assert.throws(() => build(schema, { maxDepth: 12 }), { message: 'schema exceeds maximum depth of 12' })
  t.assert.doesNotThrow(() => build(schema, { maxDepth: 13 }))
})

test('the reference graph visits tuple items and schema dependencies', (t) => {
  const ref = () => ({ $ref: '#/definitions/label' })
  const schema = {
    type: 'object',
    definitions: { label: { type: 'string' } },
    properties: {
      pair: { type: 'array', items: [ref(), ref()] },
      label: ref()
    },
    dependencies: {
      pair: { properties: { label: ref() } },
      label: ['pair']
    }
  }
  const stringify = build(schema, { maxDepth: 3 })
  t.assert.equal(stringify({ pair: ['a', 'b'] }), '{"pair":["a","b"]}')
  schema.dependencies.pair.properties.label = { $ref: '#/definitions/missing' }
  t.assert.doesNotThrow(() => build(schema))
})
