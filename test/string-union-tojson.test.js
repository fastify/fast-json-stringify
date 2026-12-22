'use strict'

const { test } = require('node:test')
const build = require('..')

class Doc {
  constructor (fields) { Object.assign(this, fields) }
  toJSON () { return { ...this } }
  toString () { return 'Doc ' + JSON.stringify({ ...this }) }
}

class Id {
  toJSON () { return 'abc' }
  toString () { return 'abc' }
}

// toJSON() returns an object, as for a BSON Decimal128
class Decimal {
  toJSON () { return { $decimal: '1.5' } }
  toString () { return '1.5' }
}

const user = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] }
const wrap = (value) => ({ type: 'object', properties: { value } })
const doc = new Doc({ name: 'a', extra: 'b' })

const unions = {
  anyOf: { anyOf: [{ type: 'string' }, user] },
  oneOf: { oneOf: [{ type: 'string' }, user] },
  'with null': { anyOf: [{ type: 'null' }, { type: ['string', 'null'] }, user] },
  'untyped object': { anyOf: [{ type: 'string' }, { properties: user.properties, required: ['name'] }] },
  allOf: { anyOf: [{ type: 'string' }, { allOf: [user] }] }
}

for (const [name, union] of Object.entries(unions)) {
  test(`an object whose toJSON() returns an object uses the object branch: ${name}`, (t) => {
    const stringify = build(wrap(union))
    t.assert.equal(stringify({ value: doc }), '{"value":{"name":"a"}}')
    t.assert.equal(stringify({ value: { name: 'a', extra: 'b' } }), '{"value":{"name":"a"}}')
    t.assert.equal(stringify({ value: 'x' }), '{"value":"x"}')
    t.assert.equal(stringify({ value: new Id() }), '{"value":"abc"}')
    t.assert.equal(stringify({ value: new Date(0) }), '{"value":"1970-01-01T00:00:00.000Z"}')
  })
}

test('an object whose toJSON() returns an object uses the object branch: $ref', (t) => {
  const stringify = build({
    ...wrap({ anyOf: [{ $ref: '#/definitions/id' }, { $ref: '#/definitions/user' }] }),
    definitions: { id: { type: 'string' }, user }
  })
  t.assert.equal(stringify({ value: doc }), '{"value":{"name":"a"}}')
  t.assert.equal(stringify({ value: new Id() }), '{"value":"abc"}')
})

test('an object whose toJSON() returns an object uses the object branch: format and pattern', (t) => {
  for (const string of [{ type: 'string', format: 'uuid' }, { type: 'string', format: 'date-time' }, { type: 'string', pattern: '^[0-9a-f]{24}$' }]) {
    const stringify = build(wrap({ anyOf: [string, user] }))
    t.assert.equal(stringify({ value: doc }), '{"value":{"name":"a"}}')
  }
})

test('an object whose toJSON() returns an object uses the object type of a type list', (t) => {
  for (const type of [['string', 'object'], ['object', 'string'], ['null', 'string', 'object']]) {
    const stringify = build(wrap({ type, properties: user.properties }))
    t.assert.equal(stringify({ value: doc }), '{"value":{"name":"a"}}')
    t.assert.equal(stringify({ value: 'x' }), '{"value":"x"}')
  }
  t.assert.equal(build(wrap({ type: ['string', 'object'] }))({ value: new Id() }), '{"value":"abc"}')
})

test('an object whose toJSON() returns an object is still a string when no object branch is valid', (t) => {
  const value = new Decimal()
  t.assert.equal(build(wrap({ anyOf: [{ type: 'string' }, { type: 'null' }] }))({ value }), '{"value":"1.5"}')
  t.assert.equal(build(wrap({ anyOf: [{ type: 'string' }, user] }))({ value }), '{"value":"1.5"}')
  t.assert.equal(build(wrap({ type: ['string', 'null'] }))({ value }), '{"value":"1.5"}')
})

test('a value that matches no branch still throws', (t) => {
  const stringify = build(wrap({ anyOf: [{ type: 'string' }, user] }))
  t.assert.throws(() => stringify({ value: 1 }), /does not match schema definition/)
})
