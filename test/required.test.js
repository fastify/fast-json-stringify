'use strict'

const { test } = require('node:test')
const build = require('..')

test('object with required field', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with required field',
    type: 'object',
    properties: {
      str: {
        type: 'string'
      },
      num: {
        type: 'integer'
      }
    },
    required: ['str']
  }
  const stringify = build(schema)

  t.assert.doesNotThrow(() => {
    stringify({
      str: 'string'
    })
  })

  t.assert.throws(() => {
    stringify({
      num: 42
    })
  }, { message: '"str" is required!' })
})

test('object with required field not in properties schema', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with required field',
    type: 'object',
    properties: {
      num: {
        type: 'integer'
      }
    },
    required: ['str']
  }
  const stringify = build(schema)

  t.assert.throws(() => {
    stringify({})
  }, { message: '"str" is required!' })

  t.assert.throws(() => {
    stringify({
      num: 42
    })
  }, { message: '"str" is required!' })
})

test('object with required field not in properties schema with additional properties true', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with required field',
    type: 'object',
    properties: {
      num: {
        type: 'integer'
      }
    },
    additionalProperties: true,
    required: ['str']
  }
  const stringify = build(schema)

  t.assert.throws(() => {
    stringify({})
  }, { message: '"str" is required!' })

  t.assert.throws(() => {
    stringify({
      num: 42
    })
  }, { message: '"str" is required!' })
})

test('object with multiple required field not in properties schema', (t) => {
  t.plan(3)

  const schema = {
    title: 'object with required field',
    type: 'object',
    properties: {
      num: {
        type: 'integer'
      }
    },
    additionalProperties: true,
    required: ['num', 'key1', 'key2']
  }
  const stringify = build(schema)

  t.assert.throws(() => {
    stringify({})
  }, { message: '"key1" is required!' })

  t.assert.throws(() => {
    stringify({
      key1: 42,
      key2: 42
    })
  }, { message: '"num" is required!' })

  t.assert.throws(() => {
    stringify({
      num: 42,
      key1: 'some'
    })
  }, { message: '"key2" is required!' })
})

test('object with required bool', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with required field',
    type: 'object',
    properties: {
      num: {
        type: 'integer'
      }
    },
    additionalProperties: true,
    required: ['bool']
  }
  const stringify = build(schema)

  t.assert.throws(() => {
    stringify({})
  }, { message: '"bool" is required!' })

  t.assert.doesNotThrow(() => {
    stringify({
      bool: false
    })
  })
})

test('required nullable', (t) => {
  t.plan(1)

  const schema = {
    title: 'object with required field',
    type: 'object',
    properties: {
      num: {
        type: ['integer']
      }
    },
    additionalProperties: true,
    required: ['null']
  }
  const stringify = build(schema)

  t.assert.doesNotThrow(() => {
    stringify({
      null: null
    })
  })
})

test('required numbers', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with required field',
    type: 'object',
    properties: {
      str: {
        type: 'string'
      },
      num: {
        type: 'integer'
      }
    },
    required: ['num']
  }
  const stringify = build(schema)

  t.assert.doesNotThrow(() => {
    stringify({
      num: 42
    })
  })

  t.assert.throws(() => {
    stringify({
      num: 'aaa'
    })
  }, { message: 'The value "aaa" cannot be converted to an integer.' })
})

test('wide objects preserve property order within required and optional groups', t => {
  const keys = Array.from({ length: 120 }, (_, i) => 'key' + i)
  const properties = Object.fromEntries(keys.map(key => [key, { type: 'number' }]))
  const value = Object.fromEntries(keys.map((key, i) => [key, i]))
  for (const required of [[], keys.slice().reverse(), ['key99', 'key1']]) {
    const stringify = build({ type: 'object', properties, required })
    const expected = keys.filter(key => required.includes(key)).concat(keys.filter(key => !required.includes(key)))
    t.assert.deepEqual(Object.keys(JSON.parse(stringify(value))), expected)
  }
  const missing = build({ type: 'object', properties, required: ['other'] })
  t.assert.throws(() => missing(value), /"other" is required/)
})

test('undeclared required keys are checked in order alongside declared keys', t => {
  const stringify = build({
    type: 'object',
    properties: { n: { type: 'number', default: 1 } },
    required: ['z', 'n', 'a']
  })
  t.assert.throws(() => stringify({}), /"z" is required/)
  t.assert.throws(() => stringify({ z: 0 }), /"a" is required/)
  t.assert.equal(stringify({ z: 0, a: false }), '{"n":1}')
})
