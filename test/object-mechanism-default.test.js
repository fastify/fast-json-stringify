'use strict'

const { test } = require('node:test')
const build = require('..')

// objectMechanism: 'native' is the default. These tests ask for the default
// mechanism explicitly, on the schemas that the projection would take over.

test('objectMechanism default: can still be selected', (t) => {
  t.plan(4)
  const schema = { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } }
  const input = { id: 1, name: 'a', extra: true }

  const byDefault = build(schema, { objectMechanism: 'default' })
  const native = build(schema, { objectMechanism: 'native' })
  const noOption = build(schema)

  t.assert.equal(byDefault(input), '{"id":1,"name":"a"}')
  t.assert.equal(native(input), '{"id":1,"name":"a"}')
  t.assert.equal(noOption(input), '{"id":1,"name":"a"}')
  // the default mechanism never generates projection code
  const code = build(schema, { objectMechanism: 'default', mode: 'standalone' })
  t.assert.equal(code.includes('stringifyProjectedFallback'), false)
})

test('objectMechanism default: nullable nested objects', (t) => {
  t.plan(3)
  const stringify = build({
    type: 'object',
    properties: {
      plain: { type: 'object', properties: { a: { type: 'string' } } },
      maybe: { type: 'object', nullable: true, properties: { a: { type: 'string' } } }
    }
  }, { objectMechanism: 'default' })

  t.assert.equal(stringify({ plain: null, maybe: null }), '{"plain":{},"maybe":null}')
  t.assert.equal(stringify({ plain: { a: 'x' }, maybe: { a: 'y' } }), '{"plain":{"a":"x"},"maybe":{"a":"y"}}')
  t.assert.equal(stringify({}), '{}')
})

test('objectMechanism default: arrays of strings with a format or nullable items', (t) => {
  t.plan(4)
  const date = new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 6))
  const options = { objectMechanism: 'default' }
  const repeat = (value) => Array.from({ length: 10 }, () => value)

  const plain = build({ type: 'array', items: { type: 'string' } }, options)
  const dates = build({ type: 'array', items: { type: 'string', format: 'date-time' } }, options)
  const nullable = build({ type: 'array', items: { type: 'string', nullable: true } }, options)
  const nested = build({ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } }, options)

  t.assert.equal(plain(repeat('a')), JSON.stringify(repeat('a')))
  t.assert.equal(dates(repeat(date)), JSON.stringify(repeat('2026-01-02T03:04:05.006Z')))
  t.assert.equal(nullable(['a', null, 'b']), '["a",null,"b"]')
  t.assert.equal(nested({ tags: repeat('t') }), JSON.stringify({ tags: repeat('t') }))
})
