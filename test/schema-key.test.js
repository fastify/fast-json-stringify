'use strict'

const { test } = require('node:test')
const build = require('..')

function refWithSibling (sibling) {
  return build({
    type: 'object',
    definitions: { string: { type: 'string' } },
    properties: {
      value: { $ref: '#/definitions/string', ...sibling }
    }
  })
}

test('a merge key handles values JSON.stringify cannot represent', (t) => {
  const symbol = Symbol('value')
  const values = [
    1n,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    -0,
    () => 'default',
    symbol,
    null,
    true,
    false,
    [1n, undefined, () => 'x', symbol, -0, NaN, Infinity, -Infinity, true, false, null],
    [],
    { nested: 1n, fn: () => 'x', sym: symbol, undef: undefined, nan: NaN },
    {},
    'string',
    1
  ]

  for (const value of values) {
    const stringify = refWithSibling({ custom: value })
    t.assert.equal(stringify({ value: 'ok' }), '{"value":"ok"}')
  }
})

test('a merge key distinguishes bigint defaults from omitted defaults', (t) => {
  const withBigInt = refWithSibling({ custom: 1n })
  const withoutDefault = refWithSibling({})

  t.assert.equal(withBigInt({ value: 'first' }), '{"value":"first"}')
  t.assert.equal(withoutDefault({ value: 'second' }), '{"value":"second"}')
})
