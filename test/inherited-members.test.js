'use strict'

const { test } = require('node:test')
const build = require('..')

const mechanisms = ['default', 'native']
const inherited = Object.getOwnPropertyNames(Object.prototype)

// JSON.parse, because "__proto__" in an object literal sets the prototype
const owning = (key, value) => JSON.parse(`{${JSON.stringify(key)}:${JSON.stringify(value)}}`)

for (const objectMechanism of mechanisms) {
  for (const key of inherited) {
    test(`${objectMechanism}: "${key}" is only serialized when the object owns it`, (t) => {
      t.plan(2)

      const stringify = build({
        type: 'object',
        properties: owning(key, { type: 'string' })
      }, { objectMechanism })

      t.assert.equal(stringify({}), '{}')
      t.assert.equal(stringify(owning(key, 'own')), `{"${key}":"own"}`)
    })
  }

  test(`${objectMechanism}: a missing required "constructor" throws`, (t) => {
    t.plan(3)

    const error = new Error('"constructor" is required!')
    const declared = build({
      type: 'object',
      required: ['constructor'],
      properties: { constructor: { type: 'string' } }
    }, { objectMechanism })
    const undeclared = build({
      type: 'object',
      required: ['constructor'],
      properties: { id: { type: 'integer' } }
    }, { objectMechanism })

    t.assert.throws(() => declared({}), error)
    t.assert.throws(() => undeclared({ id: 1 }), error)
    t.assert.equal(declared({ constructor: 'McLaren' }), '{"constructor":"McLaren"}')
  })

  test(`${objectMechanism}: a missing "constructor" uses its default`, (t) => {
    t.plan(1)

    const stringify = build({
      type: 'object',
      properties: { constructor: { type: 'string', default: 'none' } }
    }, { objectMechanism })

    t.assert.equal(stringify({}), '{"constructor":"none"}')
  })

  test(`${objectMechanism}: a getter defined by a class is still serialized`, (t) => {
    t.plan(1)

    class User {
      first = 'Ayrton'
      get name () { return `${this.first} Senna` }
    }
    const stringify = build({
      type: 'object',
      properties: { first: { type: 'string' }, name: { type: 'string' }, constructor: { type: 'string' } }
    }, { objectMechanism })

    t.assert.equal(stringify(new User()), '{"first":"Ayrton","name":"Ayrton Senna"}')
  })
}
