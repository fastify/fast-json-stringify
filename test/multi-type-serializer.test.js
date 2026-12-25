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

test('the number and boolean branches write what asNumber() and asBoolean() write', (t) => {
  const Serializer = require('../lib/serializer')
  const serializer = new Serializer()
  const scalars = {
    number: [0, -0, 1, -1.5, 0.1, 1e21, 1e-7, 5e-324, Number.MAX_VALUE, Number.MAX_SAFE_INTEGER + 2, NaN, Infinity, -Infinity],
    boolean: [true, false]
  }
  const helpers = {
    number: (value) => serializer.asNumber(value),
    boolean: (value) => serializer.asBoolean(value)
  }
  const others = ['null', 'string', 'integer', 'object', 'array', 'number', 'boolean']
  // [schema, input, expected output, whether undefined reaches the branch]
  const positions = [
    [(leaf) => leaf, (value) => value, (json) => json, true],
    [(leaf) => ({ type: 'object', properties: { x: leaf } }), (value) => ({ x: value }), (json) => `{"x":${json}}`, false],
    [(leaf) => ({ type: 'array', items: leaf }), (value) => [value], (json) => `[${json}]`, true]
  ]

  for (const type of ['number', 'boolean']) {
    for (const other of others) {
      if (other === type) continue
      const values = scalars[type].slice()
      // Only an `array` sibling leaves null and undefined to this branch.
      if (other === 'array') values.push(null, undefined)
      for (const types of [[type, other], [other, type]]) {
        for (const objectMechanism of ['native', 'default']) {
          for (const [schemaAt, valueAt, jsonAt, takesUndefined] of positions) {
            const stringify = build(schemaAt({ type: types }), { objectMechanism })
            for (const value of values) {
              if (value === undefined && !takesUndefined) continue
              let expected
              try {
                expected = jsonAt(helpers[type](value))
              } catch (err) {
                t.assert.throws(() => stringify(valueAt(value)), { message: err.message }, `${types} ${value}`)
                continue
              }
              t.assert.equal(stringify(valueAt(value)), expected, `${types} ${value}`)
            }
          }
        }
      }
    }
  }
})
