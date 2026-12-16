'use strict'

// Ajv standalone keeps emitting `require("ajv...")` for runtime helpers even when
// `code.esm` is set. Inside an ESM module those calls throw. Lift them to top-level
// default imports. Node's default import of these CJS files is `module.exports`, so
// the `.default` / `.fullFormats` access that follows each require stays valid.
// The inlined Ajv wrapper still uses `const exports = validators`, so Ajv itself
// must keep generating CommonJS assignments rather than `export` statements.
function hoistEsmRequires (code) {
  const imports = []
  let n = 0
  const rewritten = code.replace(
    /require\((["'])(ajv(?:-formats)?\/[^"']+)\1\)/g,
    (_match, _quote, spec) => {
      const local = `__ajvImport${n++}`
      imports.push(`import ${local} from '${spec}.js'`)
      return local
    }
  )
  return { imports, code: rewritten }
}

function buildStandaloneCode (contextFunc, context, serializer, validator) {
  // Mirror AJV's standalone `code.esm` option so ESM consumers can import the generated
  // serializer directly instead of wrapping the CJS output in an interop layer.
  const esm = context.options?.ajv?.code?.esm === true
  let hoistedImports = ''

  // ESM resolution requires the explicit file extension, whereas CommonJS `require` does not.
  const requireOrImport = (name, path) => esm
    ? `import ${name} from '${path}.js'\n`
    : `const ${name} = require('${path}')\n`

  let ajvDependencyCode = ''
  if (context.validatorSchemasIds.size > 0) {
    if (context.options.inlineValidators) {
      const standaloneCode = require('ajv/dist/standalone').default
      const schemaRefs = Object.fromEntries(
        [...context.validatorSchemaRefs].map(schemaRef => [schemaRef, schemaRef])
      )

      let snippet = standaloneCode(validator.ajv, schemaRefs)
      if (esm) {
        const hoisted = hoistEsmRequires(snippet)
        snippet = hoisted.code
        hoistedImports = hoisted.imports.join('\n')
      }

      ajvDependencyCode += `const validator = (() => {
        const validators = {}
        const exports = validators
        ${snippet}
        return {
          validate (schemaRef, data) {
            const validate = validators[schemaRef]
            return validate(data)
          },
          getSchemaValidator (schemaRef) {
            return validators[schemaRef]
          }
        }
      })()\n`
    } else {
      ajvDependencyCode += requireOrImport('Validator', 'fast-json-stringify/lib/validator')
      ajvDependencyCode += `const validatorState = ${JSON.stringify(validator.getState())}\n`
      ajvDependencyCode += 'const validator = Validator.restoreFromState(validatorState)\n'
    }
  } else {
    ajvDependencyCode += 'const validator = null\n'
  }

  // Don't need to keep external schemas once compiled
  // validatorState will hold external schemas if it needs them
  const { schema, ...serializerState } = serializer.getState()

  // `export default fn(...)` parses `fn` as a function declaration, so the immediate invocation
  // is lost. Wrap it in parentheses to keep it an expression, unlike the `module.exports =` form.
  const exportStatement = esm
    ? `export default (${contextFunc.toString()})(validator, serializer)`
    : `module.exports = ${contextFunc.toString()}(validator, serializer)`

  return `
  'use strict'
${hoistedImports === '' ? '' : `\n${hoistedImports}`}

  ${requireOrImport('Serializer', 'fast-json-stringify/lib/serializer')}
  const serializerState = ${JSON.stringify(serializerState)}
  const serializer = Serializer.restoreFromState(serializerState)

  ${ajvDependencyCode}

  ${exportStatement}`
}

module.exports = buildStandaloneCode

module.exports.dependencies = {
  Serializer: require('./serializer'),
  Validator: require('./validator')
}
