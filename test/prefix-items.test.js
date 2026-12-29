'use strict'

const { test } = require('node:test')
const build = require('..')

test('prefixItems schemas apply to the leading items and items to the rest', (t) => {
  const stringify = build({
    type: 'array',
    prefixItems: [{ type: 'string' }, { type: 'integer' }],
    items: { type: 'boolean' }
  })
  t.assert.equal(stringify(['a', 1, true, false]), '["a",1,true,false]')
  t.assert.equal(stringify(['a']), '["a"]')
  t.assert.equal(stringify([]), '[]')
})

test('prefixItems without items writes the remaining items as they are', (t) => {
  const stringify = build({
    type: 'array',
    prefixItems: [{ type: 'integer' }]
  })
  t.assert.equal(stringify([1, 'a', null]), '[1,"a",null]')
})

test('items: false next to prefixItems closes the tuple', (t) => {
  const stringify = build({
    type: 'array',
    prefixItems: [{ type: 'string' }],
    items: false
  })
  t.assert.equal(stringify(['a']), '["a"]')
  t.assert.throws(() => stringify(['a', 'b']), /Item at 1 does not match schema definition/)
})

test('prefixItems applies inside objects and nested arrays', (t) => {
  const stringify = build({
    type: 'object',
    properties: {
      pair: {
        type: 'array',
        prefixItems: [{ type: 'string' }],
        items: { type: 'integer' }
      }
    }
  })
  t.assert.equal(stringify({ pair: ['a', 1, 2] }), '{"pair":["a",1,2]}')
})

test('prefixItems applies to a nested array with the default object mechanism', (t) => {
  const stringify = build({
    type: 'object',
    properties: {
      pair: {
        type: 'array',
        prefixItems: [{ type: 'string' }],
        items: { type: 'integer' }
      }
    }
  }, { objectMechanism: 'default' })
  t.assert.equal(stringify({ pair: ['a', 1, 2] }), '{"pair":["a",1,2]}')
})

test('prefixItems applies through allOf', (t) => {
  const stringify = build({
    allOf: [{
      type: 'array',
      prefixItems: [{ type: 'string' }],
      items: { type: 'integer' }
    }]
  })
  t.assert.equal(stringify(['a', 1, 2]), '["a",1,2]')
})
