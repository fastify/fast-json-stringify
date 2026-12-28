'use strict'

const { test } = require('node:test')
const build = require('..')

test('object with custom format field', (t) => {
  t.plan(1)

  const schema = {
    title: 'object with custom format field',
    type: 'object',
    properties: {
      str: {
        type: 'string',
        format: 'test-format'
      }
    }
  }

  const stringify = build(schema)

  t.assert.doesNotThrow(() => {
    stringify({
      str: 'string'
    })
  })
})

test('string formats named like Object.prototype members', (t) => {
  const formats = ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty', 'isPrototypeOf']
  t.plan(formats.length * 2)
  for (const objectMechanism of ['native', 'default']) {
    for (const format of formats) {
      const stringify = build({
        type: 'object',
        properties: { s: { type: 'string', format } }
      }, { objectMechanism })
      t.assert.equal(stringify({ s: 'x' }), '{"s":"x"}', `${objectMechanism} ${format}`)
    }
  }
})
