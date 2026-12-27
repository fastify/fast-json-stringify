'use strict'

const { test } = require('node:test')
const build = require('..')

// Covers issue #139
test('Should throw on invalid schema', t => {
  t.plan(1)
  t.assert.throws(() => {
    build({}, {
      schema: {
        invalid: {
          type: 'Dinosaur'
        }
      }
    })
  }, { message: /^"invalid" schema is invalid:.*/ })
})

test('invalid not schema', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    properties: {
      prop: {
        not: 'not object'  // invalid, not must be object
      }
    }
  }

  try {
    build(schema)
    t.assert.fail('Should throw')
  } catch (err) {
    t.assert.ok(err.message.includes('schema is invalid'))
  }
})

test('schema validator reports the same errors as Ajv for property names that need escaping', (t) => {
  // lib/schema-validator.js escapes the property names of an error path with
  // its own helper instead of Ajv's code: compare it with Ajv itself, set up
  // as in build/build-schema-validator.js.
  const Ajv = require('ajv')
  const ajvFormats = require('ajv-formats')
  const validateSchema = require('../lib/schema-validator')

  const ajv = new Ajv({ addUsedSchema: false, allowUnionTypes: true })
  ajvFormats(ajv)
  const reference = ajv.compile(require('ajv/lib/refs/json-schema-draft-07.json'))

  const names = ['plain', 'a/b', 'a~b', '~/', '/~', '~0', '~1', 'a//b~~c', '', '/', '~']
  const schemas = []
  for (const name of names) {
    schemas.push(
      { properties: { [name]: { type: 'foo' } } },
      { definitions: { [name]: { type: 1 } } },
      { patternProperties: { [name]: { minimum: 'x' } } },
      { dependencies: { [name]: { type: [] } } },
      { dependencies: { [name]: [1] } },
      { dependencies: { [name]: ['x', 'x'] } },
      { dependencies: { [name]: 'x' } },
      { properties: { [name]: { properties: { [name]: { items: [{ type: 'bar' }] } } } } }
    )
  }

  t.plan(schemas.length * 2)
  for (const schema of schemas) {
    t.assert.equal(validateSchema(schema), reference(schema))
    t.assert.deepStrictEqual(validateSchema.errors, reference.errors)
  }
})
