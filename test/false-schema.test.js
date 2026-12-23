'use strict'

const { test } = require('node:test')
const build = require('..')

const profile = { type: 'object', properties: { name: { type: 'string' } } }
const strict = { type: 'object', properties: { id: { type: 'integer' } }, additionalProperties: false }
const input = { id: 1, profile: { name: 'a', extra: 'b' } }
const mismatch = /does not match schema definition/

test('a property with a false schema is not written', (t) => {
  const schemas = {
    optional: { type: 'object', properties: { id: { type: 'integer' }, profile: false } },
    required: { type: 'object', properties: { profile: false, id: { type: 'integer' } }, required: ['profile', 'id'] },
    'additionalProperties: true': { type: 'object', properties: { id: { type: 'integer' }, profile: false }, additionalProperties: true },
    $ref: {
      type: 'object',
      definitions: { never: false },
      properties: { id: { type: 'integer' }, profile: { $ref: '#/definitions/never' } }
    },
    patternProperties: { type: 'object', properties: { id: { type: 'integer' } }, patternProperties: { '^prof': false }, additionalProperties: true },
    'additionalProperties: $ref': {
      type: 'object',
      definitions: { never: false },
      properties: { id: { type: 'integer' } },
      additionalProperties: { $ref: '#/definitions/never' }
    }
  }

  for (const [name, schema] of Object.entries(schemas)) {
    t.assert.equal(build(schema)(input), '{"id":1}', name)
  }
})

test('an object with only false properties is empty', (t) => {
  t.assert.equal(build({ type: 'object', properties: { profile: false } })(input), '{}')
  t.assert.equal(build({ type: 'object', patternProperties: { '^(id|profile)$': false } })(input), '{}')
})

test('a required property with a false schema still throws when missing', (t) => {
  const stringify = build({ type: 'object', properties: { profile: false }, required: ['profile'] })
  t.assert.throws(() => stringify({}), /"profile" is required!/)
})

test('a property merged to a false schema is not written', (t) => {
  const schemas = {
    allOf: { allOf: [{ type: 'object', properties: { profile }, required: ['profile'] }, strict] },
    'if/then': {
      type: 'object',
      properties: { profile },
      if: { required: ['id'] },
      then: { properties: { id: { type: 'integer' } }, additionalProperties: false }
    },
    '$ref with siblings': {
      $defs: { strict },
      $ref: '#/$defs/strict',
      properties: { profile }
    }
  }

  for (const [name, schema] of Object.entries(schemas)) {
    t.assert.equal(build(schema)(input), '{"id":1}', name)
  }
})

test('items: false only accepts an empty array', (t) => {
  const stringify = build({ type: 'array', items: false })
  t.assert.equal(stringify([]), '[]')
  t.assert.throws(() => stringify([1]), mismatch)
})

test('items: false next to prefixItems writes the items', (t) => {
  const stringify = build({ type: 'array', prefixItems: [{ type: 'string' }], items: false })
  t.assert.equal(stringify(['a']), '["a"]')
})

test('a false schema in a tuple throws', (t) => {
  const tuple = { type: 'array', items: [{ type: 'integer' }, false] }
  for (const [stringify, wrap] of [
    [build(tuple), (value) => value],
    [build({ type: 'object', properties: { tuple } }), (value) => ({ tuple: value })]
  ]) {
    t.assert.doesNotThrow(() => stringify(wrap([1])))
    t.assert.throws(() => stringify(wrap([1, 'a'])), mismatch)
  }
})

test('true schemas still write any value', (t) => {
  const stringify = build({
    type: 'object',
    definitions: { any: true },
    properties: { a: true, b: { $ref: '#/definitions/any' } }
  })
  t.assert.equal(stringify({ a: { x: 1 }, b: [1] }), '{"a":{"x":1},"b":[1]}')
})
