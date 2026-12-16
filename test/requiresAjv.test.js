'use strict'

const { test } = require('node:test')
const { spawnSync } = require('node:child_process')
const build = require('..')

test('nested ref requires ajv', async t => {
  t.test('nested ref requires ajv', async t => {
    const schemaA = {
      $id: 'urn:schema:a',
      definitions: {
        foo: { anyOf: [{ type: 'string' }, { type: 'null' }] }
      }
    }

    const schemaB = {
      $id: 'urn:schema:b',
      type: 'object',
      properties: {
        results: {
          type: 'object',
          properties: {
            items: {
              type: 'object',
              properties: {
                bar: {
                  type: 'array',
                  items: { $ref: 'urn:schema:a#/definitions/foo' }
                }
              }
            }
          }
        }
      }
    }

    const stringify = build(schemaB, {
      schema: {
        [schemaA.$id]: schemaA
      }
    })
    const result = stringify({
      results: {
        items: {
          bar: ['baz']
        }
      }
    })
    t.assert.equal(result, '{"results":{"items":{"bar":["baz"]}}}')
  })
})

test('ajv is loaded only by the schemas that need it', t => {
  // A fresh process: this file has already loaded ajv through the test above.
  const script = `
    const build = require(${JSON.stringify(require.resolve('..'))})
    const ajvPath = require.resolve('ajv')
    const loaded = []
    loaded.push(require.cache[ajvPath] !== undefined)
    build({ type: 'object', properties: { a: { type: 'string' } } })({ a: 'x' })
    loaded.push(require.cache[ajvPath] !== undefined)
    build({ anyOf: [{ type: 'string' }, { type: 'null' }] })('x')
    loaded.push(require.cache[ajvPath] !== undefined)
    process.stdout.write(JSON.stringify(loaded))
  `
  const child = spawnSync(process.execPath, ['-e', script], { cwd: __dirname, encoding: 'utf8' })
  t.assert.equal(child.stderr, '')
  t.assert.deepStrictEqual(JSON.parse(child.stdout), [false, false, true])
})
