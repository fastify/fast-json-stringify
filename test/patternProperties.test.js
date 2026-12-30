'use strict'

const { test } = require('node:test')
const build = require('..')

test('patternProperties', (t) => {
  t.plan(1)
  const stringify = build({
    title: 'patternProperties',
    type: 'object',
    properties: {
      str: {
        type: 'string'
      }
    },
    patternProperties: {
      foo: {
        type: 'string'
      }
    }
  })

  const obj = { str: 'test', foo: 42, ofoo: true, foof: 'string', objfoo: { a: true }, notMe: false }
  t.assert.equal(stringify(obj), '{"str":"test","foo":"42","ofoo":"true","foof":"string","objfoo":"[object Object]"}')
})

test('patternProperties should not change properties', (t) => {
  t.plan(1)
  const stringify = build({
    title: 'patternProperties should not change properties',
    type: 'object',
    properties: {
      foo: {
        type: 'string'
      }
    },
    patternProperties: {
      foo: {
        type: 'number'
      }
    }
  })

  const obj = { foo: '42', ofoo: 42 }
  t.assert.equal(stringify(obj), '{"foo":"42","ofoo":42}')
})

test('patternProperties - string coerce', (t) => {
  t.plan(1)
  const stringify = build({
    title: 'check string coerce',
    type: 'object',
    properties: {},
    patternProperties: {
      foo: {
        type: 'string'
      }
    }
  })

  const obj = { foo: true, ofoo: 42, arrfoo: ['array', 'test'], objfoo: { a: 'world' } }
  t.assert.equal(stringify(obj), '{"foo":"true","ofoo":"42","arrfoo":"array,test","objfoo":"[object Object]"}')
})

test('patternProperties - number coerce', (t) => {
  t.plan(2)
  const stringify = build({
    title: 'check number coerce',
    type: 'object',
    properties: {},
    patternProperties: {
      foo: {
        type: 'number'
      }
    }
  })

  const coercibleValues = { foo: true, ofoo: '42' }
  t.assert.equal(stringify(coercibleValues), '{"foo":1,"ofoo":42}')

  const incoercibleValues = { xfoo: 'string', arrfoo: [1, 2], objfoo: { num: 42 } }
  try {
    stringify(incoercibleValues)
    t.fail('should throw an error')
  } catch (err) {
    t.assert.ok(err)
  }
})

test('patternProperties - boolean coerce', (t) => {
  t.plan(1)
  const stringify = build({
    title: 'check boolean coerce',
    type: 'object',
    properties: {},
    patternProperties: {
      foo: {
        type: 'boolean'
      }
    }
  })

  const obj = { foo: 'true', ofoo: 0, arrfoo: [1, 2], objfoo: { a: true } }
  t.assert.equal(stringify(obj), '{"foo":true,"ofoo":false,"arrfoo":true,"objfoo":true}')
})

test('patternProperties - object coerce', (t) => {
  t.plan(1)
  const stringify = build({
    title: 'check object coerce',
    type: 'object',
    properties: {},
    patternProperties: {
      foo: {
        type: 'object',
        properties: {
          answer: {
            type: 'number'
          }
        }
      }
    }
  })

  const obj = { objfoo: { answer: 42 } }
  t.assert.equal(stringify(obj), '{"objfoo":{"answer":42}}')
})

test('patternProperties - array coerce', (t) => {
  t.plan(2)
  const stringify = build({
    title: 'check array coerce',
    type: 'object',
    properties: {},
    patternProperties: {
      foo: {
        type: 'array',
        items: {
          type: 'string'
        }
      }
    }
  })

  const coercibleValues = { arrfoo: [1, 2] }
  t.assert.equal(stringify(coercibleValues), '{"arrfoo":["1","2"]}')

  const incoercibleValues = { foo: 'true', ofoo: 0, objfoo: { tyrion: 'lannister' } }
  t.assert.throws(() => stringify(incoercibleValues))
})

test('patternProperties - fail on invalid regex, handled by ajv', (t) => {
  t.plan(1)

  t.assert.throws(() => build({
    title: 'check array coerce',
    type: 'object',
    properties: {},
    patternProperties: {
      'foo/\\': {
        type: 'array',
        items: {
          type: 'string'
        }
      }
    }
  }), new Error('schema is invalid: data/patternProperties must match format "regex"'))
})

test('required key not in properties + patternProperties produces valid JSON', (t) => {
  // Regression: symmetric case to the additionalProperties variant. `required`
  // names a key not in `properties`, so after sorting propertiesKeys[0] is not
  // required and the "first declared property anchors the comma" premise does
  // not hold. The patternProperties branch shares the same code path, so the
  // same stray-leading-comma bug would surface here without the tightened
  // guard in `index.js`.
  t.plan(2)
  const stringify = build({
    type: 'object',
    properties: {
      num: { type: 'number' }
    },
    patternProperties: {
      '^s_': { type: 'string' }
    },
    required: ['s_x']
  })

  const out = stringify({ s_x: 'x' })
  t.assert.equal(out, '{"s_x":"x"}')
  t.assert.deepStrictEqual(JSON.parse(out), { s_x: 'x' })
})

test('patternProperties - anchored and non-literal patterns', (t) => {
  t.plan(1)
  const stringify = build({
    title: 'anchored and non-literal patterns',
    type: 'object',
    patternProperties: {
      '^user_': {
        type: 'string'
      },
      '[0-9]$': {
        type: 'number'
      }
    },
    additionalProperties: false
  })

  const obj = { user_name: 'a', my_user_x: 'b', user_1: 1, n2: '2', n2x: 3 }
  t.assert.equal(stringify(obj), '{"user_name":"a","user_1":"1","n2":2}')
})

test('patternProperties - keys are written the same on every call', (t) => {
  // The `"key":` text of a patternProperties key is remembered between calls,
  // up to a bound. Every call must write what JSON.stringify writes: on the
  // first call, from the cache, past the cache size, once the cache is
  // dropped, and in a second serializer that met the same keys.
  const keys = [
    'a', 'kk', 'same_prefix_1', 'same_prefix_2', '"', '\\', 'line\nbreak', '\u0000', '\u001f', '\u2028', '\ud800', '😀', 'é',
    '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf',
    '0', '10', '-1', '1.5', '', 'k'.repeat(64), 'k'.repeat(65), 'x\n'.repeat(2500)
  ]
  const ownProperties = (names, value) => {
    const obj = {}
    for (let i = 0; i < names.length; i++) {
      Object.defineProperty(obj, names[i], { value, enumerable: true })
    }
    return obj
  }
  // The first matching pattern gives the type: '1' is written as 1 under
  // '^k' and as "1" under '.*'.
  const expected = (input, integerFirst) => {
    const names = Object.keys(input)
    const out = {}
    for (let i = 0; i < names.length; i++) {
      const value = integerFirst && names[i][0] === 'k' ? Number(input[names[i]]) : input[names[i]]
      Object.defineProperty(out, names[i], { value, enumerable: true })
    }
    return JSON.stringify(out)
  }

  const integerFirst = build({
    type: 'object',
    patternProperties: { '^k': { type: 'integer' }, '.*': { type: 'string' } }
  })
  const stringFirst = build({
    type: 'object',
    patternProperties: { '.*': { type: 'string' }, '^k': { type: 'integer' } }
  })

  const input = ownProperties(keys, '1')
  const many = []
  for (let i = 0; i < 2000; i++) many.push('id' + i + (i % 3 === 0 ? '"' : ''))
  const manyInput = ownProperties(many, '1')

  for (let call = 0; call < 3; call++) {
    t.assert.equal(integerFirst(input), expected(input, true))
    t.assert.equal(stringFirst(input), expected(input, false))
  }
  // More distinct keys than the cache holds, then more misses than it allows.
  for (let call = 0; call < 2; call++) {
    t.assert.equal(integerFirst(manyInput), expected(manyInput, true))
  }
  t.assert.equal(integerFirst(input), expected(input, true))
  t.assert.equal(stringFirst(input), expected(input, false))
})

test('patternProperties - keys tested with string methods match the regular expression', (t) => {
  // Literal patterns are tested with includes/startsWith/endsWith/=== instead
  // of the regular expression: both must pick the same keys.
  const patterns = [
    // literal
    'id', '^id', 'id$', '^id$', 'x-y_z', 'a b', 'a"b', "a'b", 'a,b:c;d<e>f=g!h@i~j#k%l&m',
    'a\\.b', '^a\\.b$', 'a\\/b', 'a/b', 'a\\\\/b', 'a\\\\b', 'a\\$', '\\^a', 'a\\$$', 'a\\\\$', 'a\\-b', 'a\\?',
    // not literal
    'a.b', '\\d', 'a\\d', '\\w$', 'a\\b', '\\n', '\\0', '\\x41', '\\u0041', '\\cA', '[ab]', '[^a]',
    'a+', 'a*', 'a?', 'a{2}', 'a|b', '(a)', '(?:a)', 'a^', '$a', 'a$b', '^^a', 'a$$', '^', '$', '^$',
    'é', '^é$', '😀', '😀$', 'ID'
  ]
  const keys = [
    '', 'id', 'ID', 'x_id', 'id_x', 'x_id_x', 'idid', 'id\n', '\nid', 'x-y_z', 'a.b', 'axb', 'a/b', 'a\\/b', 'a\\b',
    'a$', '^a', 'a-b', 'a?', 'a b', 'a"b', "a'b", 'a,b:c;d<e>f=g!h@i~j#k%l&m', 'a', 'aa', 'b', 'ab', '1', 'a1',
    'A', 'é', 'xé', 'é\n', '😀', 'x😀', '😀x'
  ]
  const input = {}
  for (const key of keys) input[key] = key

  t.plan(patterns.length * 2)
  for (const objectMechanism of ['native', 'default']) {
    for (const pattern of patterns) {
      const stringify = build({
        type: 'object',
        patternProperties: { [pattern]: { type: 'string' } },
        additionalProperties: false
      }, { objectMechanism })

      const regExp = new RegExp(pattern)
      const expected = {}
      for (const key of Object.keys(input)) {
        if (regExp.test(key)) expected[key] = key
      }
      t.assert.equal(stringify(input), JSON.stringify(expected), `${objectMechanism} ${pattern}`)
    }
  }
})

test('patternProperties keys with line terminators', (t) => {
  const patterns = ['a\nb', '^a\rb$', 'a\u2028b', 'a\u2029', 'a\\\nb', 'a\\\\\nb', '\n|x']
  const keys = ['a\nb', 'a\rb', 'a\u2028b', 'a\u2029', 'a\\\nb', 'a\\nb', 'ab', '\n', 'x', 'y']
  const input = {}
  for (const key of keys) input[key] = key

  t.plan(patterns.length * 2)
  for (const objectMechanism of ['native', 'default']) {
    for (const pattern of patterns) {
      const stringify = build({
        type: 'object',
        patternProperties: { [pattern]: { type: 'string' } },
        additionalProperties: false
      }, { objectMechanism })

      const regExp = new RegExp(pattern)
      const expected = {}
      for (const key of Object.keys(input)) {
        if (regExp.test(key)) expected[key] = key
      }
      t.assert.equal(stringify(input), JSON.stringify(expected), `${objectMechanism} ${JSON.stringify(pattern)}`)
    }
  }
})
