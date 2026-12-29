'use strict'

const { test } = require('node:test')
const build = require('..')

function makeNestedSchema () {
  return {
    $id: 'https://example.test/root',
    type: 'object',
    definitions: {
      P: { type: 'object', properties: { rootField: { type: 'string' } } },
      A: {
        $id: 'https://example.test/A',
        type: 'object',
        definitions: {
          P: { type: 'object', properties: { aField: { type: 'string' } } }
        },
        properties: { p: { $ref: '#/definitions/P' } }
      }
    },
    properties: {
      a: { $ref: '#/definitions/A' }
    }
  }
}

for (const objectMechanism of ['default', 'native']) {
  test(`a schema under a nested $id resolves relative refs in its own document (${objectMechanism})`, (t) => {
    const stringify = build(makeNestedSchema(), { objectMechanism })
    t.assert.equal(
      stringify({ a: { p: { aField: 'A', rootField: 'ROOT' } } }),
      '{"a":{"p":{"aField":"A"}}}'
    )
  })
}

test('a nested $id declared directly on a property definition is its own scope', (t) => {
  const schema = {
    $id: 'https://example.test/root',
    type: 'object',
    definitions: {
      P: { type: 'object', properties: { rootField: { type: 'string' } } }
    },
    properties: {
      a: {
        $id: 'https://example.test/A',
        type: 'object',
        definitions: {
          P: { type: 'object', properties: { aField: { type: 'string' } } }
        },
        properties: { p: { $ref: '#/definitions/P' } }
      }
    }
  }
  const stringify = build(schema, { objectMechanism: 'default' })
  t.assert.equal(
    stringify({ a: { p: { aField: 'A', rootField: 'ROOT' } } }),
    '{"a":{"p":{"aField":"A"}}}'
  )
})

test('validator schemas inside a nested $id use their own definitions', (t) => {
  const schema = {
    $id: 'https://example.test/root',
    type: 'object',
    definitions: {
      P: { type: 'object', required: ['rootField'], properties: { rootField: { type: 'string' } } },
      A: {
        $id: 'https://example.test/A',
        type: 'object',
        definitions: {
          P: { type: 'object', required: ['aField'], properties: { aField: { type: 'string' } } }
        },
        properties: { p: { $ref: '#/definitions/P' } },
        anyOf: [{ type: 'object', required: ['p'] }]
      }
    },
    properties: {
      a: { $ref: '#/definitions/A' }
    }
  }
  const stringify = build(schema, { objectMechanism: 'default' })
  t.assert.equal(
    stringify({ a: { p: { aField: 'A' } } }),
    '{"a":{"p":{"aField":"A"}}}'
  )
})
