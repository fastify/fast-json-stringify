'use strict'

const { test } = require('node:test')
const fastJsonStringify = require('..')

// These tests exercise the array fast paths of the default mechanism.
const build = (schema, options) => fastJsonStringify(schema, { ...options, objectMechanism: 'default' })

// The copy-then-JSON.stringify fast path for primitive arrays must produce the
// same output whether or not Array.prototype.toJSON has been patched, and must
// never invoke such a hook.

const numbers = Array.from({ length: 1000 }, (_, i) => i * 1.37)
const integers = Array.from({ length: 1000 }, (_, i) => i)
const strings = Array.from({ length: 1000 }, (_, i) => 'item-' + i)

const cases = [
  ['number', { type: 'array', items: { type: 'number' } }, numbers, {}],
  ['integer', { type: 'array', items: { type: 'integer' } }, integers, {}],
  ['string', { type: 'array', items: { type: 'string' } }, strings, { largeArraySize: 100 }]
]

for (const [name, schema, data, options] of cases) {
  test(`${name} array fast path with pristine Array.prototype`, t => {
    t.plan(2)
    t.assert.equal(Array.prototype.toJSON, undefined)
    const stringify = build(schema, options)
    t.assert.equal(stringify(data), JSON.stringify(data))
  })

  test(`${name} array fast path ignores a patched Array.prototype.toJSON`, t => {
    t.plan(2)
    const expected = JSON.stringify(data)
    let called = 0
    // eslint-disable-next-line no-extend-native
    Array.prototype.toJSON = function () { called++; return 'hooked' }
    t.after(() => { delete Array.prototype.toJSON })
    const stringify = build(schema, options)
    t.assert.equal(stringify(data), expected)
    t.assert.equal(called, 0)
  })

  test(`${name} array fast path resumes per-item coercion after a miss, with patched toJSON`, t => {
    t.plan(1)
    const mixed = data.slice()
    mixed[500] = name === 'string' ? 42 : '7'
    const stringify = build(schema, options)
    const expected = stringify(mixed)
    // eslint-disable-next-line no-extend-native
    Array.prototype.toJSON = function () { return 'hooked' }
    t.after(() => { delete Array.prototype.toJSON })
    t.assert.equal(build(schema, options)(mixed), expected)
  })
}

// On V8 >= 13.8 arrays of booleans and small integers are copied and handed to
// JSON.stringify, and a string array that misses early escapes its prefix in
// JS. Whatever item defeats them, the output, the error thrown and the reads of
// the input must be those of the per-item serializer.
test('primitive array fast paths match the per-item serializer', t => {
  const HOLE = {}
  const edges = [
    true, false, 0, 1, -1, -0, 0.5, 1.5, NaN, Infinity, -Infinity,
    1048575, 1048576, -1048575, -1048576, 2 ** 31, Number.MAX_SAFE_INTEGER, 2 ** 53, 10n,
    '7', '1.5', 'x', 'a"\\\n\u2028\ud800', null, undefined, HOLE,
    { valueOf () { return 3 } }, { toJSON () { return 4 } }, [], [1], new Date(0), /re/
  ]
  const strings = ['plain', 'a"b', 'back\\slash', 'line\nbreak', '\u2028', '\ud800', '\u00e9', '']
  const kinds = [
    ['boolean', [0, 15, 16, 511, 512, 513, 700], (i) => i % 3 === 0],
    ['integer', [0, 15, 16, 511, 512, 513], (i) => (i * 37) % 2001 - 1000],
    ['string', [8, 16], (i) => strings[i % strings.length]]
  ]
  class SubArray extends Array {}
  const environments = [
    ['', () => {}],
    // eslint-disable-next-line no-extend-native
    [' with Array.prototype.toJSON', () => { Array.prototype.toJSON = function () { return 'hooked' } }],
    [' with an indexed accessor on Array.prototype', () => {
      // eslint-disable-next-line no-extend-native
      Object.defineProperty(Array.prototype, '600', { get () { return 'hooked' }, set () {}, configurable: true })
    }]
  ]

  const failures = []
  for (const [type, lengths, filler] of kinds) {
    const item = fastJsonStringify({ type })
    const reference = (input) => {
      let json = '['
      for (let i = 0; i < input.length; i++) {
        if (i > 0) json += ','
        json += item(input[i])
      }
      return json + ']'
    }
    const inputs = []
    for (const length of lengths) {
      const plain = []
      for (let i = 0; i < length; i++) plain.push(filler(i))
      inputs.push(plain)
      const positions = [0, 1, 7, 8, length - 1]
      for (let p = 0; p < positions.length; p++) {
        const position = positions[p]
        if (position >= length || positions.indexOf(position) !== p) continue
        for (const edge of edges) {
          const input = plain.slice()
          if (edge === HOLE) delete input[position]
          else input[position] = edge
          inputs.push(input)
        }
      }
    }
    const subclass = new SubArray()
    for (let i = 0; i < 16; i++) subclass.push(filler(i))
    inputs.push(subclass)

    for (const [environment, install] of environments) {
      // Everything the loop below stores into is made before the hook is
      // installed, so that no array of the test itself reaches it.
      const runs = []
      for (const input of inputs) {
        let expectedReads = ' length'
        for (let i = 0; i < input.length; i++) expectedReads += ' ' + i
        // A new serializer for every input: an earlier miss must not keep the
        // fast path from running.
        runs.push({ input, stringify: build({ type: 'array', items: { type } }), expectedReads, reads: '', actual: '', expected: '' })
      }
      const call = (fn, value) => {
        try {
          return fn(value)
        } catch (error) {
          return 'throws ' + error.message
        }
      }
      install()
      try {
        for (const run of runs) {
          const proxy = new Proxy(run.input, { get (target, key) { run.reads += ' ' + String(key); return target[key] } })
          run.actual = call(run.stringify, proxy)
          run.expected = call(reference, run.input)
        }
      } finally {
        delete Array.prototype.toJSON
        delete Array.prototype[600]
      }
      for (const run of runs) {
        if (run.actual !== run.expected || (run.reads !== run.expectedReads && !run.expected.startsWith('throws'))) {
          failures.push(`${type}[${run.input.length}]${environment}: ${run.actual} !== ${run.expected}, reads${run.reads.slice(0, 40)}`)
        }
      }
    }
  }
  t.assert.deepStrictEqual(failures.slice(0, 5), [])
})
