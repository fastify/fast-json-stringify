'use strict'

const { test, after } = require('node:test')
const fjs = require('..')
const fs = require('fs')
const path = require('path')
const url = require('node:url')

function build (opts, schema) {
  return fjs(schema || {
    title: 'default string',
    type: 'object',
    properties: {
      firstName: {
        type: 'string'
      }
    },
    required: ['firstName']
  }, opts)
}

const tmpDir = 'test/fixtures'

test('activate standalone mode', async (t) => {
  t.plan(3)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const code = build({ mode: 'standalone' })
  t.assert.ok(typeof code === 'string')
  t.assert.equal(code.indexOf('ajv'), -1)

  const destination = path.resolve(tmpDir, 'standalone.js')

  await fs.promises.writeFile(destination, code)
  const standalone = require(destination)
  t.assert.equal(standalone({ firstName: 'Foo', surname: 'bar' }), JSON.stringify({ firstName: 'Foo' }), 'surname evicted')
})

test('test ajv schema', async (t) => {
  t.plan(4)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const code = build({ mode: 'standalone', inlineValidators: false }, {
    type: 'object',
    properties: {
    },
    if: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['foobar'] }
      }
    },
    then: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['foobar'] },
        foo: { type: 'string' },
        bar: { type: 'number' },
        list: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              value: { type: 'string' }
            }
          }
        }
      }
    },
    else: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['greeting'] },
        hi: { type: 'string' },
        hello: { type: 'number' },
        list: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              value: { type: 'string' }
            }
          }
        }
      }
    }
  })
  t.assert.ok(typeof code === 'string')
  t.assert.equal(code.indexOf('ajv') > 0, true)
  t.assert.match(code, /fast-json-stringify\/lib\/validator/)

  const destination = path.resolve(tmpDir, 'standalone2.js')

  await fs.promises.writeFile(destination, code)
  const standalone = require(destination)
  t.assert.equal(standalone({
    kind: 'foobar',
    foo: 'FOO',
    list: [{
      name: 'name',
      value: 'foo'
    }],
    bar: 42,
    hi: 'HI',
    hello: 45,
    a: 'A',
    b: 35
  }), JSON.stringify({
    kind: 'foobar',
    foo: 'FOO',
    bar: 42,
    list: [{
      name: 'name',
      value: 'foo'
    }]
  }))
})

test('standalone mode emits ESM syntax when ajv.code.esm is enabled', async (t) => {
  t.plan(6)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const code = build({ mode: 'standalone', ajv: { code: { esm: true } } })
  t.assert.ok(typeof code === 'string')
  t.assert.ok(code.includes("import Serializer from 'fast-json-stringify/lib/serializer.js'"))
  t.assert.ok(code.includes('export default'))
  t.assert.equal(code.includes('require('), false, 'no CJS require')
  t.assert.equal(code.includes('module.exports'), false, 'no CJS module.exports')

  const destination = path.resolve(tmpDir, 'standalone-esm.mjs')
  await fs.promises.writeFile(destination, code)
  const { default: stringify } = await import(url.pathToFileURL(destination).href)
  t.assert.equal(stringify({ firstName: 'Foo', surname: 'bar' }),
    JSON.stringify({ firstName: 'Foo' }), 'surname evicted')
})

test('standalone ESM output imports the ajv validator', async (t) => {
  t.plan(4)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const code = build({ mode: 'standalone', ajv: { code: { esm: true } } }, {
    type: 'object',
    if: {
      type: 'object',
      properties: { kind: { type: 'string', const: 'foo' } }
    },
    then: {
      type: 'object',
      properties: { kind: { type: 'string' }, foo: { type: 'string' } }
    },
    else: {
      type: 'object',
      properties: { kind: { type: 'string' }, bar: { type: 'string' } }
    }
  })
  t.assert.ok(code.includes("import Validator from 'fast-json-stringify/lib/validator.js'"))
  t.assert.equal(code.includes('require('), false, 'no CJS require even with a validator')

  const destination = path.resolve(tmpDir, 'standalone-esm-ajv.mjs')
  await fs.promises.writeFile(destination, code)
  const { default: stringify } = await import(url.pathToFileURL(destination).href)
  t.assert.equal(stringify({ kind: 'foo', foo: 'FOO', bar: 'BAR' }),
    JSON.stringify({ kind: 'foo', foo: 'FOO' }), 'then branch serialized')
  t.assert.equal(stringify({ kind: 'other', foo: 'FOO', bar: 'BAR' }),
    JSON.stringify({ kind: 'other', bar: 'BAR' }), 'else branch serialized')
})

test('no need to keep external schemas once compiled', async (t) => {
  t.plan(1)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const externalSchema = {
    first: {
      definitions: {
        id1: {
          type: 'object',
          properties: {
            id1: {
              type: 'integer'
            }
          }
        }
      }
    }
  }
  const code = fjs({
    $ref: 'first#/definitions/id1'
  }, {
    mode: 'standalone',
    schema: externalSchema
  })

  const destination = path.resolve(tmpDir, 'standalone3.js')

  await fs.promises.writeFile(destination, code)
  const standalone = require(destination)

  t.assert.equal(standalone({ id1: 5 }), JSON.stringify({ id1: 5 }), 'serialization works with external schemas')
})

test('no need to keep external schemas once compiled - with oneOf validator', async (t) => {
  t.plan(2)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const externalSchema = {
    ext: {
      definitions: {
        oBaz: {
          type: 'object',
          properties: {
            baz: { type: 'number' }
          },
          required: ['baz']
        },
        oBar: {
          type: 'object',
          properties: {
            bar: { type: 'string' }
          },
          required: ['bar']
        },
        other: {
          type: 'string',
          const: 'other'
        }
      }
    }
  }

  const schema = {
    title: 'object with oneOf property value containing refs to external schema',
    type: 'object',
    properties: {
      oneOfSchema: {
        oneOf: [
          { $ref: 'ext#/definitions/oBaz' },
          { $ref: 'ext#/definitions/oBar' }
        ]
      }
    },
    required: ['oneOfSchema']
  }

  const code = fjs(schema, {
    mode: 'standalone',
    schema: externalSchema
  })

  const destination = path.resolve(tmpDir, 'standalone-oneOf-ref.js')

  await fs.promises.writeFile(destination, code)
  const stringify = require(destination)

  t.assert.equal(stringify({ oneOfSchema: { baz: 5 } }), '{"oneOfSchema":{"baz":5}}')
  t.assert.equal(stringify({ oneOfSchema: { bar: 'foo' } }), '{"oneOfSchema":{"bar":"foo"}}')
})

test('inline validators with if/then/else', async (t) => {
  t.plan(6)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const ajvOptions = {
    code: { source: false, esm: true, lines: true }
  }
  const code = fjs({
    type: 'object',
    properties: {},
    if: {
      type: 'object',
      properties: {
        kind: { const: 'foo' }
      },
      required: ['kind']
    },
    then: {
      properties: {
        kind: { type: 'string' },
        foo: { type: 'string' }
      }
    },
    else: {
      properties: {
        kind: { type: 'string' },
        bar: { type: 'integer' }
      }
    }
  }, {
    mode: 'standalone',
    inlineValidators: true,
    ajv: ajvOptions
  })

  t.assert.ok(typeof code === 'string')
  t.assert.doesNotMatch(code, /fast-json-stringify\/lib\/validator/)
  t.assert.match(code, /function validate\d/)
  t.assert.deepEqual(ajvOptions, {
    code: { source: false, esm: true, lines: true }
  })

  const destination = path.resolve(tmpDir, 'standalone-inline-if.mjs')

  await fs.promises.writeFile(destination, code)
  // ajv.code.esm makes the outer standalone module ESM, including when
  // validators are inlined. This schema does not pull in an Ajv runtime helper.
  const { default: stringify } = await import(url.pathToFileURL(destination).href)

  t.assert.equal(stringify({ kind: 'foo', foo: 'FOO', bar: 42 }), '{"kind":"foo","foo":"FOO"}')
  t.assert.equal(stringify({ kind: 'bar', foo: 'FOO', bar: 42 }), '{"kind":"bar","bar":42}')
})

test('inline validators hoist ajv runtime requires when ajv.code.esm is enabled', async (t) => {
  t.plan(10)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
    await fs.promises.rm(cjsDestination, { force: true })
  })

  // Reviewed in https://github.com/fastify/fast-json-stringify/pull/872
  // maxLength, format, and const-object each make Ajv emit a runtime require.
  const schema = {
    type: 'object',
    properties: {
      v: {
        anyOf: [
          { type: 'string', maxLength: 3 },
          { type: 'integer' }
        ]
      },
      when: {
        anyOf: [
          { type: 'string', format: 'date-time' },
          { type: 'integer' }
        ]
      },
      tag: {
        anyOf: [
          { const: { a: 1 } },
          { type: 'integer' }
        ]
      }
    }
  }
  const code = fjs(schema, {
    mode: 'standalone',
    inlineValidators: true,
    ajv: { code: { esm: true } }
  })

  t.assert.equal(code.includes('require('), false, 'no CJS require')
  t.assert.match(code, /import __ajvImport\d+ from 'ajv\/dist\/runtime\/ucs2length\.js'/)
  t.assert.match(code, /import __ajvImport\d+ from 'ajv-formats\/dist\/formats\.js'/)
  t.assert.match(code, /import __ajvImport\d+ from 'ajv\/dist\/runtime\/equal\.js'/)

  const cjs = fjs(schema, { mode: 'standalone', inlineValidators: true })
  t.assert.match(cjs, /require\("ajv\/dist\/runtime\/ucs2length"\)\.default/)
  t.assert.equal(cjs.includes('import '), false, 'CommonJS output stays CommonJS')

  const destination = path.resolve(tmpDir, 'standalone-inline-esm-helpers.mjs')
  const cjsDestination = path.resolve(tmpDir, 'standalone-inline-esm-helpers.cjs')
  await fs.promises.writeFile(destination, code)
  await fs.promises.writeFile(cjsDestination, cjs)

  const { default: stringify } = await import(url.pathToFileURL(destination).href)
  const stringifyCjs = require(cjsDestination)
  const valid = { v: 'abc', when: '2020-01-02T03:04:05.000Z', tag: { a: 1 } }
  const expected = JSON.stringify(valid)
  t.assert.equal(stringify(valid), expected)
  t.assert.equal(stringifyCjs(valid), expected)
  t.assert.throws(
    () => stringify({ v: 'abcd', when: '2020-01-02T03:04:05.000Z', tag: { a: 1 } }),
    /does not match schema definition/
  )
  t.assert.throws(
    () => stringify({ v: 'abc', when: 'not-a-date', tag: { a: 2 } }),
    /does not match schema definition/
  )
})

test('inline validators with external oneOf refs and toJSON values', async (t) => {
  t.plan(4)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const code = fjs({
    type: 'object',
    properties: {
      value: {
        oneOf: [
          { $ref: 'values#/definitions/timestamp' },
          { $ref: 'values#/definitions/count' }
        ]
      }
    }
  }, {
    mode: 'standalone',
    inlineValidators: true,
    schema: {
      values: {
        definitions: {
          timestamp: { type: 'string', format: 'date-time' },
          count: { type: 'integer' }
        }
      }
    }
  })

  t.assert.doesNotMatch(code, /fast-json-stringify\/lib\/validator/)

  const destination = path.resolve(tmpDir, 'standalone-inline-oneOf.js')

  await fs.promises.writeFile(destination, code)
  const stringify = require(destination)

  t.assert.equal(
    stringify({ value: new Date('2020-01-02T03:04:05.000Z') }),
    '{"value":"2020-01-02T03:04:05.000Z"}'
  )
  t.assert.equal(stringify({ value: 42 }), '{"value":42}')
  t.assert.throws(() => stringify({ value: true }), /does not match schema definition/)
})

test('restored validator handles toJSON values', async (t) => {
  t.plan(3)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  const code = fjs({
    type: 'object',
    properties: {
      value: {
        oneOf: [
          { type: 'string', format: 'date-time' },
          { type: 'integer' }
        ]
      }
    }
  }, { mode: 'standalone', inlineValidators: false })

  const destination = path.resolve(tmpDir, 'standalone-restored-toJSON.js')

  await fs.promises.writeFile(destination, code)
  const stringify = require(destination)

  t.assert.equal(
    stringify({ value: new Date('2020-01-02T03:04:05.000Z') }),
    '{"value":"2020-01-02T03:04:05.000Z"}'
  )
  t.assert.equal(stringify({ value: 42 }), '{"value":42}')
  t.assert.throws(() => stringify({ value: true }), /does not match schema definition/)
})

test('does not emit unused inline validators', (t) => {
  const code = build({ mode: 'standalone', inlineValidators: true })

  t.assert.doesNotMatch(code, /function validate\d/)
  t.assert.match(code, /const validator = null/)
})

test('inline validators with percent-encoded $ref definition key', async (t) => {
  t.plan(2)

  after(async () => {
    await fs.promises.rm(destination, { force: true })
  })

  // See https://github.com/fastify/fast-json-stringify/issues/740
  const code = fjs({
    type: 'object',
    definitions: {
      'Some%3Cloremipsum%3E': {
        type: 'object',
        additionalProperties: {
          oneOf: [{ type: 'string' }, { type: 'number' }]
        }
      }
    },
    properties: {
      obj: { $ref: '#/definitions/Some%3Cloremipsum%3E' }
    }
  }, { mode: 'standalone', inlineValidators: true })

  t.assert.doesNotMatch(code, /fast-json-stringify\/lib\/validator/)

  const destination = path.resolve(tmpDir, 'standalone-inline-percent-ref.js')

  await fs.promises.writeFile(destination, code)
  const stringify = require(destination)

  t.assert.equal(stringify({ obj: { str: 'test', num: 1 } }), '{"obj":{"str":"test","num":1}}')
})
