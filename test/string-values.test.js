'use strict'

const { test } = require('node:test')
const build = require('..')

// String values are written together with the fixed text that comes before
// them. The output has to be the one JSON.stringify gives for the same data.

const date = new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 6))
const withToString = { toString () { return 'custom "value"' } }

test('string properties: every kind of value', (t) => {
  const stringify = build({
    type: 'object',
    properties: {
      a: { type: 'string' },
      b: { type: 'string' }
    }
  })

  const cases = [
    [{ a: 'plain', b: 'text' }, '{"a":"plain","b":"text"}'],
    [{ a: 'say "hi"', b: 'back\\slash' }, '{"a":"say \\"hi\\"","b":"back\\\\slash"}'],
    [{ a: 'line\nbreak', b: '' }, '{"a":"line\\nbreak","b":""}'],
    [{ a: 'x'.repeat(100), b: '"'.repeat(50) }, `{"a":"${'x'.repeat(100)}","b":"${'\\"'.repeat(50)}"}`],
    [{ a: null, b: 42 }, '{"a":"","b":"42"}'],
    [{ a: date, b: /re"gex/ }, '{"a":"2026-01-02T03:04:05.006Z","b":"re\\"gex"}'],
    [{ a: withToString, b: true }, '{"a":"custom \\"value\\"","b":"true"}'],
    [{ b: 'only b' }, '{"b":"only b"}'],
    [{ a: 'only a' }, '{"a":"only a"}'],
    [{}, '{}']
  ]

  t.plan(cases.length)
  for (const [input, expected] of cases) {
    t.assert.equal(stringify(input), expected)
  }
})

test('string properties: required, nullable and with a default', (t) => {
  const stringify = build({
    type: 'object',
    required: ['id', 'name'],
    properties: {
      id: { type: 'integer' },
      name: { type: 'string' },
      nick: { type: 'string', nullable: true },
      role: { type: 'string', default: 'user "default"' },
      'we"ird': { type: 'string' }
    }
  })

  const cases = [
    [{ id: 1, name: 'a', nick: 'b', role: 'c', 'we"ird': 'd' }, '{"id":1,"name":"a","nick":"b","role":"c","we\\"ird":"d"}'],
    [{ id: 1, name: 'a', nick: null }, '{"id":1,"name":"a","nick":null,"role":"user \\"default\\""}'],
    [{ id: 1, name: null, nick: 7 }, '{"id":1,"name":"","nick":"7","role":"user \\"default\\""}'],
    [{ id: 1, name: 'a', nick: date, role: null }, '{"id":1,"name":"a","nick":"2026-01-02T03:04:05.006Z","role":""}']
  ]

  t.plan(cases.length + 1)
  for (const [input, expected] of cases) {
    t.assert.equal(stringify(input), expected)
  }
  t.assert.throws(() => stringify({ id: 1 }), /"name" is required!/)
})

test('string properties: date formats and a $ref', (t) => {
  const stringify = build({
    type: 'object',
    definitions: { text: { type: 'string' } },
    properties: {
      at: { type: 'string', format: 'date-time' },
      day: { type: 'string', format: 'date' },
      hour: { type: 'string', format: 'time', nullable: true },
      ref: { $ref: '#/definitions/text' },
      raw: { type: 'string', format: 'unsafe' },
      fixed: { type: 'string', const: 'k' }
    }
  })

  const cases = [
    [{ at: '2026-01-02T03:04:05Z', day: '2026-01-02', hour: '03:04:05', ref: 'r"', raw: 'raw', fixed: 'k' }, '{"at":"2026-01-02T03:04:05Z","day":"2026-01-02","hour":"03:04:05","ref":"r\\"","raw":"raw","fixed":"k"}'],
    [{ at: date, hour: null }, '{"at":"2026-01-02T03:04:05.006Z","hour":null}'],
    [{ at: null, day: null }, '{"at":"","day":""}']
  ]

  t.plan(cases.length + 1)
  for (const [input, expected] of cases) {
    t.assert.equal(stringify(input), expected)
  }
  t.assert.throws(() => stringify({ at: 42 }), /cannot be converted to a date-time/)
})

test('additionalProperties: true writes every value as JSON.stringify does', (t) => {
  const stringify = build({
    type: 'object',
    properties: { id: { type: 'integer' } },
    additionalProperties: true
  })
  const onlyExtra = build({ type: 'object', additionalProperties: true })

  const inputs = [
    { id: 1, text: 'plain', quoted: 'say "hi"', long: 'x'.repeat(100) },
    { id: 1, int: 2, float: 1.5, negativeZero: -0, big: 1e21, small: 1e-7, nan: NaN, infinity: Infinity },
    { id: 1, yes: true, no: false, nothing: null },
    { id: 1, list: [1, 'a', null], nested: { 'k"': 'v' }, when: date },
    { id: 1, skipped: undefined, fn () {}, symbol: Symbol('s'), 'ke"y': 'v', 'tab\tkey': 1 },
    { id: 1 }
  ]

  t.plan(inputs.length * 2)
  for (const input of inputs) {
    t.assert.equal(stringify(input), JSON.stringify(input))
    const { id, ...extra } = input
    t.assert.equal(onlyExtra(extra), JSON.stringify(extra))
  }
})

test('additionalProperties with a schema', (t) => {
  const strings = build({
    type: 'object',
    properties: { id: { type: 'integer' } },
    additionalProperties: { type: 'string' }
  })
  const nullableStrings = build({ type: 'object', additionalProperties: { type: 'string', nullable: true } })
  const dates = build({ type: 'object', additionalProperties: { type: 'string', format: 'date-time' } })
  const refs = build({
    type: 'object',
    definitions: { text: { type: 'string' } },
    additionalProperties: { $ref: '#/definitions/text' }
  })
  const integers = build({ type: 'object', required: ['id'], properties: { id: { type: 'integer' } }, additionalProperties: { type: 'integer' } })
  const withPattern = build({
    type: 'object',
    patternProperties: { '^n': { type: 'integer' } },
    additionalProperties: { type: 'string' }
  })

  t.plan(9)
  t.assert.equal(strings({ id: 1, a: 'x', 'b"': 'y"', c: 3, d: null }), '{"id":1,"a":"x","b\\"":"y\\"","c":"3","d":""}')
  t.assert.equal(strings({ a: 'first' }), '{"a":"first"}')
  t.assert.equal(strings({}), '{}')
  t.assert.equal(nullableStrings({ a: 'x', b: null, c: date }), '{"a":"x","b":null,"c":"2026-01-02T03:04:05.006Z"}')
  t.assert.equal(dates({ a: '2026-01-02T03:04:05Z', b: date, c: null }), '{"a":"2026-01-02T03:04:05Z","b":"2026-01-02T03:04:05.006Z","c":""}')
  t.assert.equal(refs({ a: 'x"', b: 1 }), '{"a":"x\\"","b":"1"}')
  t.assert.equal(integers({ id: 1, a: 2, b: 3.7 }), '{"id":1,"a":2,"b":3}')
  t.assert.equal(withPattern({ n1: 1, s: 'x' }), '{"n1":1,"s":"x"}')
  t.assert.throws(() => dates({ a: 42 }), /cannot be converted to a date-time/)
})
