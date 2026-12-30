'use strict'

const { test } = require('node:test')
const build = require('..')

test('should throw a TypeError with the path to the key of the invalid value', (t) => {
  t.plan(1)
  const schema = {
    type: 'object',
    properties: {
      num: {
        type: ['number']
      }
    }
  }

  const stringify = build(schema)
  t.assert.throws(() => stringify({ num: { bla: 123 } }), new TypeError('The value of \'#/properties/num\' does not match schema definition.'))
})

test('number/null unions preserve strict types and escaped property paths in either order', t => {
  for (const type of [['number', 'null'], ['null', 'number']]) {
    const stringify = build({
      type: 'object',
      properties: { 'a/b~': { type } },
      required: ['a/b~']
    }, { objectMechanism: 'default' })
    t.assert.equal(stringify({ 'a/b~': null }), '{"a/b~":null}')
    t.assert.equal(stringify({ 'a/b~': 1.5 }), '{"a/b~":1.5}')
    t.assert.throws(() => stringify({ 'a/b~': '1' }), new TypeError("The value of '#/properties/a~1b~0' does not match schema definition."))
  }
})
