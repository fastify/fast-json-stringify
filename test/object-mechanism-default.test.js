'use strict'

const { test } = require('node:test')
const build = require('..')

test('objectMechanism default: a property is read once and written with its key', (t) => {
  const consts = ['say "hi"', 'back\\slash', 'line\nbreak\u0001', 'unicode é 😀 \u2028 \ud800', { a: ['"', null] }, [1, {}], null]
  const defaults = [{ a: ['"', null] }, [1, 'two'], 'say "hi"\n', null, 0, true]
  const absent = Symbol('absent')
  // [property schema, input value, value written (absent: no property)]
  const cases = [
    [{ type: 'number' }, 1.5, 1.5],
    [{ type: 'integer' }, 2, 2],
    [{ type: 'boolean' }, true, true],
    [{ type: 'boolean' }, 0, false],
    [{ type: 'boolean' }, 'yes', true],
    [{ type: 'null' }, null, null],
    [{ type: 'number', nullable: true }, null, null],
    [{ type: 'boolean', nullable: true }, false, false],
    [{ type: ['integer', 'null'] }, null, null],
    [{}, null, null],
    [{}, { a: 1 }, { a: 1 }],
    [true, 'x', 'x'],
    [{ type: 'object', properties: { n: { type: 'number' } } }, { n: 1, x: 2 }, { n: 1 }],
    [{ type: 'array', items: { type: 'number' }, nullable: true }, null, null],
    [{ type: 'number' }, absent, absent]
  ]
  for (let i = 0; i < consts.length; i++) {
    cases.push([{ const: consts[i] }, 'ignored', consts[i]])
    cases.push([{ const: consts[i], nullable: true }, null, null])
    cases.push([{ const: consts[i], default: consts[i] }, absent, consts[i]])
  }
  for (let i = 0; i < defaults.length; i++) {
    cases.push([{ default: defaults[i] }, absent, defaults[i]])
    cases.push([{ type: 'number', default: defaults[i] }, 3, 3])
  }
  // where the property stands: alone, first, after a required property,
  // between optional properties, before additional properties
  const layouts = [
    { properties: ['p'], required: [] },
    { properties: ['p', 's'], required: ['p'] },
    { properties: ['r', 'p'], required: ['r'] },
    { properties: ['r', 'p'], required: ['r', 'p'] },
    { properties: ['a', 'p', 'b'], required: [] },
    { properties: ['p'], required: [], additionalProperties: true }
  ]
  const others = { s: 'S', r: 7, a: 'A', b: false, extra: 'E' }

  for (const [property, value, written] of cases) {
    for (const layout of layouts) {
      const properties = {}
      for (const key of layout.properties) {
        properties[key] = key === 'p' ? property : { type: typeof others[key] }
      }
      const stringify = build({
        type: 'object',
        properties,
        required: layout.required,
        additionalProperties: layout.additionalProperties ?? false
      }, { objectMechanism: 'default' })

      const reads = []
      const input = {}
      const keys = layout.additionalProperties ? layout.properties.concat('extra') : layout.properties
      for (const key of keys) {
        if (key === 'p' && value === absent) continue
        const v = key === 'p' ? value : others[key]
        Object.defineProperty(input, key, { enumerable: true, get () { reads.push(key); return v } })
      }

      // required properties first, each read once in that order
      const order = layout.required.slice()
      for (const key of layout.properties) {
        if (!layout.required.includes(key)) order.push(key)
      }
      const expected = {}
      const expectedReads = []
      let error = null
      for (const key of order) {
        if (key !== 'p' || value !== absent) expectedReads.push(key)
        const v = key === 'p' ? written : others[key]
        if (v !== absent) {
          expected[key] = v
        } else if (layout.required.includes(key)) {
          error = '"p" is required!'
          break
        }
      }
      if (layout.additionalProperties && error === null) {
        expectedReads.push('extra')
        expected.extra = 'E'
      }

      const label = JSON.stringify(property) + ' in ' + JSON.stringify(layout)
      if (error === null) {
        t.assert.equal(stringify(input), JSON.stringify(expected), label)
      } else {
        t.assert.throws(() => stringify(input), { message: error }, label)
      }
      t.assert.deepStrictEqual(reads, expectedReads, label)
    }
  }
})
