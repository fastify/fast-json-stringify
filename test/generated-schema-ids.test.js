'use strict'

const { test } = require('node:test')
const build = require('..')

function nextCounter () {
  const { code } = build({ type: 'object', allOf: [{ type: 'object' }] }, { mode: 'debug' })
  let next = 0
  for (const match of code.matchAll(/__fjs_(?:root|merged)_(\d+)/g)) {
    next = Math.max(next, Number(match[1]) + 1)
  }
  return next
}

test('a generated root id does not collide with a nested $id', (t) => {
  const schema = {
    type: 'object',
    properties: {
      a: {
        $id: `__fjs_root_${nextCounter()}`,
        type: 'object',
        properties: { x: { type: 'string' } }
      }
    }
  }
  t.assert.equal(build(schema)({ a: { x: 'X' } }), '{"a":{"x":"X"}}')
})

test('a generated root id does not collide with an external schema key', (t) => {
  const externalKey = `__fjs_root_${nextCounter()}`
  const schema = {
    type: 'object',
    properties: {
      a: { $ref: externalKey }
    }
  }
  const stringify = build(schema, {
    schema: {
      [externalKey]: { type: 'object', properties: { x: { type: 'string' } } }
    }
  })
  t.assert.equal(stringify({ a: { x: 'X' } }), '{"a":{"x":"X"}}')
})

test('a generated merged id does not collide with a schema $id', (t) => {
  const mergedId = `__fjs_merged_${nextCounter()}`
  const schema = {
    $id: mergedId,
    type: 'object',
    properties: { a: { type: 'string' } },
    allOf: [{ type: 'object', properties: { b: { type: 'string' } } }]
  }
  t.assert.equal(build(schema)({ a: 'A', b: 'B' }), '{"a":"A","b":"B"}')
})
