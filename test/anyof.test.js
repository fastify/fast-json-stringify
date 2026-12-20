'use strict'

const { test } = require('node:test')
const build = require('..')

process.env.TZ = 'UTC'

test('object with multiple types field', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with multiple types field',
    type: 'object',
    properties: {
      str: {
        anyOf: [{
          type: 'string'
        }, {
          type: 'boolean'
        }]
      }
    }
  }
  const stringify = build(schema)

  t.assert.equal(stringify({
    str: 'string'
  }), '{"str":"string"}')

  t.assert.equal(stringify({
    str: true
  }), '{"str":true}')
})

test('object with field of type object or null', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with field of type object or null',
    type: 'object',
    properties: {
      prop: {
        anyOf: [{
          type: 'object',
          properties: {
            str: {
              type: 'string'
            }
          }
        }, {
          type: 'null'
        }]
      }
    }
  }
  const stringify = build(schema)

  t.assert.equal(stringify({
    prop: null
  }), '{"prop":null}')

  t.assert.equal(stringify({
    prop: {
      str: 'string'
    }
  }), '{"prop":{"str":"string"}}')
})

test('object with field of type object or array', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with field of type object or array',
    type: 'object',
    properties: {
      prop: {
        anyOf: [{
          type: 'object',
          properties: {},
          additionalProperties: true
        }, {
          type: 'array',
          items: {
            type: 'string'
          }
        }]
      }
    }
  }
  const stringify = build(schema)

  t.assert.equal(stringify({
    prop: {
      str: 'string'
    }
  }), '{"prop":{"str":"string"}}')

  t.assert.equal(stringify({
    prop: ['string']
  }), '{"prop":["string"]}')
})

test('object with field of type string and coercion disable ', (t) => {
  t.plan(1)

  const schema = {
    title: 'object with field of type string',
    type: 'object',
    properties: {
      str: {
        anyOf: [{
          type: 'string'
        }]
      }
    }
  }
  const stringify = build(schema)
  t.assert.throws(() => stringify({ str: 1 }))
})

test('object with field of type string and coercion enable ', (t) => {
  t.plan(1)

  const schema = {
    title: 'object with field of type string',
    type: 'object',
    properties: {
      str: {
        anyOf: [{
          type: 'string'
        }]
      }
    }
  }

  const options = {
    ajv: {
      coerceTypes: true
    }
  }
  const stringify = build(schema, options)

  const value = stringify({
    str: 1
  })
  t.assert.equal(value, '{"str":"1"}')
})

test('object with field with type union of multiple objects', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with anyOf property value containing objects',
    type: 'object',
    properties: {
      anyOfSchema: {
        anyOf: [
          {
            type: 'object',
            properties: {
              baz: { type: 'number' }
            },
            required: ['baz']
          },
          {
            type: 'object',
            properties: {
              bar: { type: 'string' }
            },
            required: ['bar']
          }
        ]
      }
    },
    required: ['anyOfSchema']
  }

  const stringify = build(schema)

  t.assert.equal(stringify({ anyOfSchema: { baz: 5 } }), '{"anyOfSchema":{"baz":5}}')

  t.assert.equal(stringify({ anyOfSchema: { bar: 'foo' } }), '{"anyOfSchema":{"bar":"foo"}}')
})

test('null value in schema', (t) => {
  t.plan(0)

  const schema = {
    title: 'schema with null child',
    type: 'string',
    nullable: true,
    enum: [null]
  }

  build(schema)
})

test('symbol value in schema', (t) => {
  t.plan(4)

  const ObjectKind = Symbol('LiteralKind')
  const UnionKind = Symbol('UnionKind')
  const LiteralKind = Symbol('LiteralKind')

  const schema = {
    kind: ObjectKind,
    type: 'object',
    properties: {
      value: {
        kind: UnionKind,
        anyOf: [
          { kind: LiteralKind, type: 'string', enum: ['foo'] },
          { kind: LiteralKind, type: 'string', enum: ['bar'] },
          { kind: LiteralKind, type: 'string', enum: ['baz'] }
        ]
      }
    },
    required: ['value']
  }

  const stringify = build(schema)
  t.assert.equal(stringify({ value: 'foo' }), '{"value":"foo"}')
  t.assert.equal(stringify({ value: 'bar' }), '{"value":"bar"}')
  t.assert.equal(stringify({ value: 'baz' }), '{"value":"baz"}')
  t.assert.throws(() => stringify({ value: 'qux' }))
})

test('anyOf and $ref together', (t) => {
  t.plan(2)

  const schema = {
    type: 'object',
    properties: {
      cs: {
        anyOf: [
          {
            $ref: '#/definitions/Option'
          },
          {
            type: 'boolean'
          }
        ]
      }
    },
    definitions: {
      Option: {
        type: 'string'
      }
    }
  }

  const stringify = build(schema)

  t.assert.equal(stringify({ cs: 'franco' }), '{"cs":"franco"}')

  t.assert.equal(stringify({ cs: true }), '{"cs":true}')
})

test('anyOf and $ref: 2 levels are fine', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    properties: {
      cs: {
        anyOf: [
          {
            $ref: '#/definitions/Option'
          },
          {
            type: 'boolean'
          }
        ]
      }
    },
    definitions: {
      Option: {
        anyOf: [
          {
            type: 'number'
          },
          {
            type: 'boolean'
          }
        ]
      }
    }
  }

  const stringify = build(schema)
  const value = stringify({ cs: 3 })
  t.assert.equal(value, '{"cs":3}')
})

test('anyOf and $ref: multiple levels should throw at build.', (t) => {
  t.plan(3)

  const schema = {
    type: 'object',
    properties: {
      cs: {
        anyOf: [
          {
            $ref: '#/definitions/Option'
          },
          {
            type: 'boolean'
          }
        ]
      }
    },
    definitions: {
      Option: {
        anyOf: [
          {
            $ref: '#/definitions/Option2'
          },
          {
            type: 'string'
          }
        ]
      },
      Option2: {
        type: 'number'
      }
    }
  }

  const stringify = build(schema)

  t.assert.equal(stringify({ cs: 3 }), '{"cs":3}')
  t.assert.equal(stringify({ cs: true }), '{"cs":true}')
  t.assert.equal(stringify({ cs: 'pippo' }), '{"cs":"pippo"}')
})

test('anyOf and $ref - multiple external $ref', (t) => {
  t.plan(2)

  const externalSchema = {
    external: {
      definitions: {
        def: {
          type: 'object',
          properties: {
            prop: { anyOf: [{ $ref: 'external2#/definitions/other' }] }
          }
        }
      }
    },
    external2: {
      definitions: {
        internal: {
          type: 'string'
        },
        other: {
          type: 'object',
          properties: {
            prop2: { $ref: '#/definitions/internal' }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref',
    type: 'object',
    properties: {
      obj: {
        $ref: 'external#/definitions/def'
      }
    }
  }

  const object = {
    obj: {
      prop: {
        prop2: 'test'
      }
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"prop":{"prop2":"test"}}}')
})

test('anyOf with registered $ref branches validates directly against the ref target', (t) => {
  t.plan(3)

  const schema = {
    title: 'anyOf with registered $ref branches',
    type: 'object',
    properties: {
      content: {
        anyOf: [
          { $ref: 'Foo#' },
          { $ref: 'Bar#/definitions/Baz' }
        ]
      }
    }
  }
  const externalSchema = {
    Foo: {
      type: 'object',
      properties: { a: { type: 'string' } },
      required: ['a'],
      additionalProperties: false
    },
    Bar: {
      definitions: {
        Baz: {
          type: 'object',
          properties: { b: { type: 'string' } },
          required: ['b'],
          additionalProperties: false
        }
      }
    }
  }

  const code = build(schema, { mode: 'standalone', schema: externalSchema })
  t.assert.ok(code.includes('validator.getSchemaValidator("Foo#"'), 'validates directly against the bare registered id')
  t.assert.ok(code.includes('validator.getSchemaValidator("Bar#/definitions/Baz"'), 'validates directly against the registered sub-path ref')

  const stringify = build(schema, { schema: externalSchema })
  t.assert.equal(stringify({ content: { b: 'yo' } }), '{"content":{"b":"yo"}}')
})

test('anyOf looks for all of the array items', (t) => {
  t.plan(1)

  const schema = {
    title: 'type array that may have any of declared items',
    type: 'array',
    items: {
      anyOf: [
        {
          type: 'object',
          properties: {
            savedId: {
              type: 'string'
            }
          },
          required: ['savedId']
        },
        {
          type: 'object',
          properties: {
            error: {
              type: 'string'
            }
          },
          required: ['error']
        }
      ]
    }
  }
  const stringify = build(schema)

  const value = stringify([{ savedId: 'great' }, { error: 'oops' }])
  t.assert.equal(value, '[{"savedId":"great"},{"error":"oops"}]')
})

test('anyOf with enum with more than 100 entries', (t) => {
  t.plan(1)

  const schema = {
    title: 'type array that may have any of declared items',
    type: 'array',
    items: {
      anyOf: [
        {
          type: 'string',
          enum: ['EUR', 'USD', ...(new Set([...new Array(200)].map(() => Math.random().toString(36).substr(2, 3)))).values()]
        },
        { type: 'null' }
      ]
    }
  }
  const stringify = build(schema)

  const value = stringify(['EUR', 'USD', null])
  t.assert.equal(value, '["EUR","USD",null]')
})

test('anyOf object with field date-time of type string with format or null', (t) => {
  t.plan(1)
  const toStringify = new Date()
  const withOneOfSchema = {
    type: 'object',
    properties: {
      prop: {
        anyOf: [{
          type: 'string',
          format: 'date-time'
        }, {
          type: 'null'
        }]
      }
    }
  }

  const withOneOfStringify = build(withOneOfSchema)

  t.assert.equal(withOneOfStringify({
    prop: toStringify
  }), `{"prop":"${toStringify.toISOString()}"}`)
})

test('anyOf object with nested field date-time of type string with format or null', (t) => {
  t.plan(1)
  const withOneOfSchema = {
    type: 'object',
    properties: {
      prop: {
        anyOf: [{
          type: 'object',
          properties: {
            nestedProp: {
              type: 'string',
              format: 'date-time'
            }
          }
        }]
      }
    }
  }

  const withOneOfStringify = build(withOneOfSchema)

  const data = {
    prop: { nestedProp: new Date() }
  }

  t.assert.equal(withOneOfStringify(data), JSON.stringify(data))
})

test('anyOf object with nested field date of type string with format or null', (t) => {
  t.plan(1)
  const withOneOfSchema = {
    type: 'object',
    properties: {
      prop: {
        anyOf: [{
          type: 'object',
          properties: {
            nestedProp: {
              type: 'string',
              format: 'date'
            }
          }
        }]
      }
    }
  }

  const withOneOfStringify = build(withOneOfSchema)

  const data = {
    prop: { nestedProp: new Date(1674263005800) }
  }

  t.assert.equal(withOneOfStringify(data), '{"prop":{"nestedProp":"2023-01-21"}}')
})

test('anyOf object with nested field time of type string with format or null', (t) => {
  t.plan(1)
  const withOneOfSchema = {
    type: 'object',
    properties: {
      prop: {
        anyOf: [{
          type: 'object',
          properties: {
            nestedProp: {
              type: 'string',
              format: 'time'
            }
          }
        }]
      }
    }
  }

  const withOneOfStringify = build(withOneOfSchema)

  const data = {
    prop: { nestedProp: new Date(1674263005800) }
  }
  t.assert.equal(withOneOfStringify(data), '{"prop":{"nestedProp":"01:03:25"}}')
})

test('anyOf object with field date of type string with format or null', (t) => {
  t.plan(1)
  const toStringify = '2011-01-01'
  const withOneOfSchema = {
    type: 'object',
    properties: {
      prop: {
        anyOf: [{
          type: 'string',
          format: 'date'
        }, {
          type: 'null'
        }]
      }
    }
  }

  const withOneOfStringify = build(withOneOfSchema)
  t.assert.equal(withOneOfStringify({
    prop: toStringify
  }), '{"prop":"2011-01-01"}')
})

test('anyOf object with invalid field date of type string with format or null', (t) => {
  t.plan(1)
  const toStringify = 'foo bar'
  const withOneOfSchema = {
    type: 'object',
    properties: {
      prop: {
        anyOf: [{
          type: 'string',
          format: 'date'
        }, {
          type: 'null'
        }]
      }
    }
  }

  const withOneOfStringify = build(withOneOfSchema)
  t.assert.throws(() => withOneOfStringify({ prop: toStringify }))
})

test('anyOf with a nested external schema', (t) => {
  t.plan(1)

  const externalSchemas = {
    schema1: {
      definitions: {
        def1: {
          $id: 'external',
          type: 'string'
        }
      },
      type: 'number'
    }
  }
  const schema = { anyOf: [{ $ref: 'external' }] }

  const stringify = build(schema, { schema: externalSchemas })
  t.assert.equal(stringify('foo'), '"foo"')
})

test('object with ref and validated properties', (t) => {
  t.plan(1)

  const externalSchemas = {
    RefSchema: {
      $id: 'RefSchema',
      type: 'string'
    }
  }

  const schema = {
    $id: 'root',
    type: 'object',
    properties: {
      id: {
        anyOf: [
          { type: 'string' },
          { type: 'number' }
        ]
      },
      reference: { $ref: 'RefSchema' }
    }
  }

  const stringify = build(schema, { schema: externalSchemas })
  t.assert.equal(stringify({ id: 1, reference: 'hi' }), '{"id":1,"reference":"hi"}')
})

test('anyOf required props', (t) => {
  t.plan(3)

  const schema = {
    type: 'object',
    properties: {
      prop1: { type: 'string' },
      prop2: { type: 'string' },
      prop3: { type: 'string' }
    },
    required: ['prop1'],
    anyOf: [{ required: ['prop2'] }, { required: ['prop3'] }]
  }
  const stringify = build(schema)
  t.assert.equal(stringify({ prop1: 'test', prop2: 'test2' }), '{"prop1":"test","prop2":"test2"}')
  t.assert.equal(stringify({ prop1: 'test', prop3: 'test3' }), '{"prop1":"test","prop3":"test3"}')
  t.assert.equal(stringify({ prop1: 'test', prop2: 'test2', prop3: 'test3' }), '{"prop1":"test","prop2":"test2","prop3":"test3"}')
})

test('anyOf required props', (t) => {
  t.plan(3)

  const schema = {
    type: 'object',
    properties: {
      prop1: { type: 'string' }
    },
    anyOf: [
      {
        properties: {
          prop2: { type: 'string' }
        }
      },
      {
        properties: {
          prop3: { type: 'string' }
        }
      }
    ]
  }
  const stringify = build(schema)
  t.assert.equal(stringify({ prop1: 'test1' }), '{"prop1":"test1"}')
  t.assert.equal(stringify({ prop2: 'test2' }), '{"prop2":"test2"}')
  t.assert.equal(stringify({ prop1: 'test1', prop2: 'test2' }), '{"prop1":"test1","prop2":"test2"}')
})

test('recursive nested anyOfs', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    properties: {
      foo: {
        additionalProperties: false,
        anyOf: [{ $ref: '#' }]
      }
    }
  }

  const data = { foo: {} }
  const stringify = build(schema)
  t.assert.equal(stringify(data), JSON.stringify(data))
})

test('recursive nested anyOfs', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    properties: {
      foo: {
        additionalProperties: false,
        anyOf: [{ anyOf: [{ $ref: '#' }] }]
      }
    }
  }

  const data = { foo: {} }
  const stringify = build(schema)
  t.assert.equal(stringify(data), JSON.stringify(data))
})

test('external recursive anyOfs', (t) => {
  t.plan(1)

  const externalSchema = {
    type: 'object',
    properties: {
      foo: {
        properties: {
          bar: { type: 'string' }
        },
        anyOf: [{ $ref: '#' }]
      }
    }
  }

  const schema = {
    type: 'object',
    properties: {
      a: { $ref: 'externalSchema#/properties/foo' },
      b: { $ref: 'externalSchema#/properties/foo' }
    }
  }

  const data = {
    a: {
      foo: {},
      bar: '42',
      baz: 42
    },
    b: {
      foo: {},
      bar: '42',
      baz: 42
    }
  }
  const stringify = build(schema, { schema: { externalSchema } })
  t.assert.equal(stringify(data), '{"a":{"bar":"42","foo":{}},"b":{"bar":"42","foo":{}}}')
})

test('should build merged schemas twice', (t) => {
  t.plan(2)

  const schema = {
    type: 'object',
    properties: {
      enums: {
        type: 'string',
        anyOf: [
          { type: 'string', const: 'FOO' },
          { type: 'string', const: 'BAR' }
        ]
      }
    }
  }

  {
    const stringify = build(schema)
    t.assert.equal(stringify({ enums: 'FOO' }), '{"enums":"FOO"}')
  }

  {
    const stringify = build(schema)
    t.assert.equal(stringify({ enums: 'BAR' }), '{"enums":"BAR"}')
  }
})

test('invalid anyOf schema', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    properties: {
      prop: {
        anyOf: 'not array'  // invalid, anyOf must be array
      }
    }
  }

  try {
    build(schema)
    t.assert.fail('Should throw')
  } catch (err) {
    t.assert.ok(err.message.includes('schema is invalid'))
  }
})

test('anyOf branch with propertyNames does not emit Ajv strictTypes warnings', (t) => {
  t.plan(7)

  const warnMock = t.mock.method(console, 'warn')

  const stringify = build({
    type: 'object',
    definitions: {
      KeySchema: { type: 'string', minLength: 1 }
    },
    properties: {
      fields: {
        anyOf: [
          { type: 'object', propertyNames: { type: 'string' }, additionalProperties: { type: 'string' } },
          { type: 'null' }
        ]
      },
      nestedCombinators: {
        anyOf: [
          {
            type: 'object',
            propertyNames: {
              allOf: [{ type: 'string', minLength: 1 }, { $ref: '#/definitions/KeySchema' }],
              anyOf: [{ type: 'string', pattern: '^[a-z]+$' }],
              oneOf: [{ type: 'string' }],
              not: { type: 'string', enum: ['forbidden'] }
            },
            additionalProperties: { type: 'string' }
          },
          { type: 'null' }
        ]
      }
    }
  })

  t.assert.equal(stringify({ fields: { a: 'b' }, nestedCombinators: { abc: 'x' } }), '{"fields":{"a":"b"},"nestedCombinators":{"abc":"x"}}')
  t.assert.equal(stringify({ fields: { a: new Date('2026-01-01T00:00:00.000Z') }, nestedCombinators: null }), '{"fields":{"a":"2026-01-01T00:00:00.000Z"},"nestedCombinators":null}')
  t.assert.equal(stringify({ fields: null, nestedCombinators: null }), '{"fields":null,"nestedCombinators":null}')
  t.assert.throws(() => stringify({ fields: { a: 'b' }, nestedCombinators: { forbidden: 'x' } }))
  t.assert.throws(() => stringify({ fields: { a: 'b' }, nestedCombinators: { 123: 'x' } }))
  t.assert.throws(() => stringify({ fields: 123, nestedCombinators: null }))
  t.assert.equal(warnMock.mock.callCount(), 0)
})

test('anyOf branch with user-defined property named propertyNames preserves Date serialization', (t) => {
  t.plan(3)

  const warnMock = t.mock.method(console, 'warn')

  const stringify = build({
    type: 'object',
    properties: {
      data: {
        anyOf: [
          {
            type: 'object',
            properties: {
              propertyNames: { type: 'string', format: 'date-time' }
            },
            required: ['propertyNames']
          },
          { type: 'null' }
        ]
      }
    }
  })

  t.assert.equal(
    stringify({ data: { propertyNames: new Date('2026-01-01T00:00:00.000Z') } }),
    '{"data":{"propertyNames":"2026-01-01T00:00:00.000Z"}}'
  )
  t.assert.equal(stringify({ data: null }), '{"data":null}')
  t.assert.equal(warnMock.mock.callCount(), 0)
})

test('$defs entry named propertyNames is still converted (Date serialization)', (t) => {
  t.plan(2)

  const warnMock = t.mock.method(console, 'warn')

  const stringify = build({
    type: 'object',
    $defs: {
      propertyNames: { type: 'string', format: 'date-time' }
    },
    properties: {
      data: {
        anyOf: [
          { $ref: '#/$defs/propertyNames' },
          { type: 'null' }
        ]
      }
    }
  })

  t.assert.equal(
    stringify({ data: new Date('2026-01-01T00:00:00.000Z') }),
    '{"data":"2026-01-01T00:00:00.000Z"}'
  )
  t.assert.equal(warnMock.mock.callCount(), 0)
})

test('property named $id inside anyOf compiles and serializes correctly (#918)', (t) => {
  t.plan(2)

  const stringify = build({
    anyOf: [
      {
        type: 'object',
        properties: {
          $id: { type: 'string' }
        }
      },
      {
        type: 'number'
      }
    ]
  })

  t.assert.equal(stringify({ $id: 'x' }), '{"$id":"x"}')
  t.assert.equal(stringify(42), '42')
})

test('anyOf/oneOf type tests select the same branch as the Ajv validators', (t) => {
  const types = ['string', 'number', 'integer', 'boolean', 'null', 'array', 'object']
  const values = [
    'string', '', '1', 0, -0, 1, 1.5, -1, 2 ** 53, NaN, Infinity, -Infinity,
    true, false, null, undefined, 10n,
    [], [1], ['a'], {}, { a: 1 }, Object.create(null),
    new Date(0), { toJSON: () => 'json' }, { toJSON: () => 1 }, { toJSON: 'not a function' },
    () => {}, Symbol('symbol')
  ]

  // Any keyword besides `type` and `nullable` keeps the validator call behind the type test.
  const validated = (type) => ({ type, description: 'validated' })
  const pairs = types.flatMap((first) => types.filter((second) => second !== first).map((second) => [first, second]))

  const schemas = [
    ...types.map((type) => ({ anyOf: [{ type }] })),
    ...types.map((type) => ({ anyOf: [{ type, nullable: true }] })),
    ...pairs.map(([first, second]) => ({ anyOf: [{ type: [first, second] }] })),
    ...pairs.map(([first, second]) => ({ anyOf: [{ type: first }, { type: second }] })),
    ...pairs.map(([first, second]) => ({ oneOf: [{ type: first }, { type: second }] })),
    ...pairs.map(([first, second]) => ({ anyOf: [validated(first), validated(second)] })),
    ...pairs.map(([first, second]) => ({ anyOf: [validated(first), { type: second }] })),
    ...pairs.map(([first, second]) => ({ anyOf: [{ ...validated(first), nullable: true }, validated(second)] })),
    ...pairs.map(([first, second]) => ({ anyOf: [validated([first, second]), validated('null')] })),
    // every branch accepts the same types: no type test
    ...types.map((type) => ({ anyOf: [validated(type), { type, title: 'second' }] }))
  ]

  const run = (stringify, value) => {
    try {
      return stringify(value)
    } catch (err) {
      // the ids of the generated schemas differ from one build to the next
      return `${err.name}: ${err.message.replace(/__fjs_\w+_\d+/g, '__fjs_id')}`
    }
  }

  let compared = 0
  for (const schema of schemas) {
    const typed = build(schema)
    // Custom Ajv options turn the type tests off: every branch calls its validator.
    const validators = build(schema, { ajv: {} })
    const inProperty = { type: 'object', properties: { value: schema } }
    const typedInProperty = build(inProperty)
    const validatorsInProperty = build(inProperty, { ajv: {} })

    for (const value of values) {
      const expected = run(validators, value)
      const actual = run(typed, value)
      if (actual !== expected) {
        t.assert.equal(actual, expected, `${JSON.stringify(schema)} with ${String(value)}`)
      }
      const expectedInProperty = run(validatorsInProperty, { value })
      const actualInProperty = run(typedInProperty, { value })
      if (actualInProperty !== expectedInProperty) {
        t.assert.equal(actualInProperty, expectedInProperty, `${JSON.stringify(inProperty)} with ${String(value)}`)
      }
      compared += 2
    }
  }

  t.assert.equal(compared, schemas.length * values.length * 2)
})

test('anyOf/oneOf format prechecks select the same branch as the Ajv validators', (t) => {
  const seeds = {
    date: ['2024-02-29', '2023-02-29', '0000-01-01', '2024-13-01', '2024-04-31'],
    'date-time': [
      '2024-05-06T10:20:30Z', '2024-05-06t10:20:30z', '2024-05-06 10:20:30Z',
      '2024-05-06T10:20:30.123456+05:30', '2024-05-06T10:20:30-0530', '2024-05-06T10:20:30+05',
      '2016-12-31T23:59:60Z', '2024-05-06T10:20:30'
    ],
    uuid: ['123e4567-e89b-12d3-a456-426614174000', '123E4567-E89B-12D3-A456-426614174000', 'urn:uuid:123e4567-e89b-12d3-a456-426614174000']
  }
  const edits = ['', '-', '0', '9', 'a', '.', ':', ' ', '\n', '\u0660', '\u{1f600}']

  // Every seed, its prefixes, and the seed with one character removed, replaced or inserted.
  const strings = new Set(['', 'plain text', '-'.repeat(36), '-'.repeat(45)])
  for (const seed of Object.values(seeds).flat()) {
    strings.add(seed)
    for (let i = 0; i <= seed.length; i++) {
      strings.add(seed.slice(0, i))
      for (const edit of edits) {
        strings.add(seed.slice(0, i) + edit + seed.slice(i + 1))
        strings.add(seed.slice(0, i) + edit + seed.slice(i))
      }
    }
  }
  const others = [
    0, 1.5, NaN, Infinity, 10n, true, null, undefined, [], ['2024-05-06'], {}, Object.create(null),
    new Date(0), new Date(NaN), { toJSON: () => '2024-05-06' }, { toJSON: () => 1 }, { toJSON: 'not a function' },
    () => {}, Symbol('symbol')
  ]

  const run = (stringify, value) => {
    try {
      return stringify(value)
    } catch (err) {
      // the ids of the generated schemas differ from one build to the next
      return `${err.name}: ${err.message.replace(/__fjs_\w+_\d+/g, '__fjs_id')}`
    }
  }

  // Custom Ajv options turn the prechecks off: every branch calls its validator.
  const compare = (schema, values) => {
    const prechecked = build(schema)
    const validators = build(schema, { ajv: {} })
    let accepted = 0
    for (const value of values) {
      const expected = run(validators, value)
      const actual = run(prechecked, value)
      if (actual !== expected) {
        t.assert.equal(actual, expected, `${JSON.stringify(schema)} with ${String(value)}`)
      }
      if (!expected.startsWith('TypeError')) accepted++
    }
    return accepted
  }

  for (const format of Object.keys(seeds)) {
    const branch = { type: 'string', format }
    const accepted = compare({ anyOf: [branch, { type: 'null' }] }, strings)
    t.assert.ok(accepted > 1 && accepted < strings.size, `${format} accepts ${accepted} of ${strings.size} strings`)

    const values = [...seeds[format], ...others]
    compare({ oneOf: [branch, { type: 'integer' }] }, values)
    compare({ anyOf: [{ ...branch, nullable: true }, { type: 'integer' }] }, values)
    compare({ anyOf: [{ ...branch, maxLength: 25 }, { type: 'integer' }] }, values)
    compare({ anyOf: [{ type: ['string', 'number'], format }, { type: 'null' }] }, values)
    compare({ anyOf: [{ type: ['string', 'object'], format }, { type: 'null' }] }, values)
    for (const other of Object.keys(seeds)) {
      // both branches accept the same types
      compare({ anyOf: [branch, { type: 'string', format: other }] }, [...values, ...seeds[other]])
    }
  }
})

test('anyOf/oneOf branches with only `required` select the same branch as the Ajv validators', (t) => {
  // every read of a property is recorded: the test must not add or reorder any
  let reads = []
  const tracked = (target) => new Proxy(target, {
    get (target, key, receiver) {
      reads.push(String(key))
      return Reflect.get(target, key, receiver)
    }
  })

  const values = [
    () => ({}), () => ({ a: 'a' }), () => ({ b: 1 }), () => ({ a: 'a', b: 1 }),
    () => ({ a: undefined, b: 1 }), () => ({ a: null }), () => ({ 'it\'s "c"\n': 1 }),
    () => Object.create({ a: 'inherited' }), () => Object.assign(Object.create(null), { b: 1 }),
    () => ({ get a () { throw new Error('getter') } }),
    () => ({ toJSON: () => ({ a: 'json' }) }), () => ({ a: 'a', toJSON: () => ({ b: 1 }) }),
    () => Object.assign([], { a: 'a' }), () => Object.assign(() => {}, { a: 'a' }),
    () => new Date(0), () => [], () => [1], () => 'string', () => '', () => 0, () => 1.5, () => NaN,
    () => true, () => false, () => null, () => undefined, () => 10n, () => Symbol('symbol')
  ]

  const object = { type: 'object', properties: { a: { type: 'string' }, b: { type: 'number' } } }
  const a = { required: ['a'] }
  const b = { required: ['b'] }
  const branches = [
    [{ required: Array.from({ length: 200 }, (_, i) => 'key' + i) }, b],
    [a], [a, b], [b, a], [{ required: ['a', 'b'] }, b], [{ required: ['b', 'a'] }, a],
    [{ required: ['it\'s "c"\n'] }, a], [{ required: ['toString'] }], [{ required: ['__proto__', 'a'] }],
    [{ required: [] }, a], [{ required: ['a'], minProperties: 2 }, b]
  ]
  // these types cannot be merged with the `object` siblings
  const mixedBranches = [[a, { type: 'string' }], [{ type: 'number' }, a]]

  const run = (stringify, value) => {
    reads = []
    let result
    try {
      result = stringify(value)
    } catch (err) {
      // the ids of the generated schemas differ from one build to the next
      result = `${err.name}: ${err.message.replace(/__fjs_\w+_\d+/g, '__fjs_id')}`
    }
    return { result, reads }
  }

  for (const [siblings, unions] of [[{}, [...branches, ...mixedBranches]], [object, branches]]) {
    for (const keyword of ['anyOf', 'oneOf']) {
      for (const options of unions) {
        const schema = { ...siblings, [keyword]: options }
        const inlined = build(schema)
        // Custom Ajv options turn the inline test off: every branch calls its validator.
        const validators = build(schema, { ajv: {} })
        for (const value of values) {
          const isObject = typeof value() === 'object' && value() !== null
          const create = () => isObject ? tracked(value()) : value()
          t.assert.deepStrictEqual(run(inlined, create()), run(validators, create()), `${JSON.stringify(schema)} with ${value}`)
        }
      }
    }
  }
})

test('anyOf/oneOf branches with only `enum` select the same branch as the Ajv validators', (t) => {
  const numbers = (length) => Array.from({ length }, (_, i) => i)
  const enums = [
    ['x'], ['x', 'y', 1, null], [false, 0], [''], [1.5, -1, 1e21], ['it\'s "c"\n\u2028'],
    // not inlined: a value that is not a primitive, and as many values as Ajv loops over
    [{ a: 1 }, 'x'], [[1], 1], numbers(199), numbers(200)
  ]
  const values = [
    'x', 'y', 'z', '', '1', 'it\'s "c"\n\u2028', 0, -0, 1, -1, 1.5, 1e21, 198, 199, 200, NaN, Infinity,
    true, false, null, undefined, 10n, {}, { a: 1 }, [], [1], ['x'],
    new Date(0), Object('x'), Object(1), { toJSON: () => 'x' }, () => {}, Symbol('symbol')
  ]

  const run = (stringify, value) => {
    try {
      return stringify(value)
    } catch (err) {
      // the ids of the generated schemas differ from one build to the next
      return `${err.name}: ${err.message.replace(/__fjs_\w+_\d+/g, '__fjs_id')}`
    }
  }

  for (const keyword of ['anyOf', 'oneOf']) {
    for (const list of enums) {
      for (const others of [[], [{ type: 'array', items: { type: 'string' } }], [{ enum: ['z', 200, true] }]]) {
        const schema = { [keyword]: [{ enum: list }, ...others] }
        const inlined = build(schema)
        // Custom Ajv options turn the inline test off: every branch calls its validator.
        const validators = build(schema, { ajv: {} })
        for (const value of values) {
          t.assert.equal(run(inlined, value), run(validators, value), `${JSON.stringify(schema)} with ${String(value)}`)
        }
      }
    }
  }
})

test('anyOf/oneOf $ref branches select the same branch as the Ajv validators', (t) => {
  const types = ['string', 'number', 'integer', 'boolean', 'null', 'array', 'object']
  const values = [
    'string', '', 1, 1.5, NaN, Infinity, true, null, undefined, 10n, [], [1], {}, { a: 1 },
    new Date(0), { toJSON: () => 'json' }, { toJSON: 'not a function' }, () => {}
  ]

  const targets = {
    '': (type) => ({ type }),
    Nullable: (type) => ({ type, nullable: true }),
    // Any keyword besides `type` and `nullable` keeps the validator call behind the type test.
    Validated: (type) => ({ type, description: 'validated' }),
    Chain: (type) => ({ $ref: `#/definitions/${type}` }),
    Sibling: (type) => ({ $ref: `#/definitions/${type}`, enum: ['string', 1, true, null] })
  }

  const ref = (name) => ({ $ref: `#/definitions/${name}` })
  const schemas = []
  for (const first of types) {
    for (const second of types) {
      const definitions = { [first]: { type: first }, [second]: { type: second } }
      for (const kind in targets) {
        schemas.push({
          definitions: { ...definitions, target: targets[kind](first) },
          anyOf: [ref('target'), ref(second)]
        })
      }
      schemas.push(
        {
          definitions: { a: targets.Validated(first), b: targets.Validated(second) },
          oneOf: [ref('a'), ref('b')]
        },
        { definitions, anyOf: [{ ...ref(first), maxLength: 2 }, ref(second)] },
        { definitions, anyOf: [{ ...ref(first), type: second }, ref(second)] }
      )
    }
  }

  const string = { type: 'string' }
  const number = { type: 'number' }
  const boolean = { type: 'boolean' }
  const nestedIdInExternal = { anyOf: [{ $ref: 'nestedId#/definitions/a/definitions/c' }, boolean] }
  schemas.push(
    { anyOf: [{ $ref: 'string' }, boolean] },
    { definitions: { b: string }, anyOf: [{ $ref: 'external#/definitions/a' }, boolean] },
    // without a type
    { definitions: { a: { const: 1 } }, anyOf: [ref('a'), string] },
    { definitions: { a: true }, anyOf: [ref('a'), string] },
    // Ajv resolves the $ref to another schema, or does not convert its target
    { definitions: { 'a~1b': string, 'a/b': number }, anyOf: [ref('a~1b'), boolean] },
    { definitions: { a: { propertyNames: string } }, anyOf: [ref('a/propertyNames'), boolean] },
    {
      type: 'object',
      definitions: { a: number },
      properties: { value: { $id: 'nested', definitions: { a: string }, anyOf: [ref('a'), boolean] } }
    },
    nestedIdInExternal,
    // types that Ajv rejects, or ignores
    { components: { a: { type: 'unknown', const: 1 } }, anyOf: [{ $ref: '#/components/a' }, string] },
    {
      type: 'object',
      components: { a: { type: [], const: 1 } },
      properties: { value: { anyOf: [{ $ref: '#/components/a' }, string] } }
    },
    // the error of the first branch comes before the missing $ref of the second one
    { components: { a: { type: 'unknown' } }, anyOf: [{ $ref: '#/components/a' }, ref('missing')] },
    { $ref: '', anyOf: [{ $ref: '' }, string] }
  )

  const external = {
    external: { definitions: { a: ref('b'), b: number } },
    string
  }
  const nestedId = {
    definitions: {
      b: number,
      a: { $id: 'inExternal', definitions: { b: string, c: ref('b') } }
    }
  }

  const run = (fn) => {
    try {
      return fn()
    } catch (err) {
      // the ids of the generated schemas differ from one build to the next
      return `${err.name}: ${err.message.replace(/__fjs_\w+_\d+/g, '__fjs_id')}`
    }
  }

  for (const schema of schemas) {
    const options = { schema: schema === nestedIdInExternal ? { nestedId } : external }
    const typed = run(() => build(schema, options))
    // Custom Ajv options turn the type tests off: every branch calls its validator.
    const validators = run(() => build(schema, { ...options, ajv: {} }))
    if (typeof validators === 'string') {
      t.assert.equal(typed, validators)
      continue
    }

    for (const value of values) {
      for (const input of [value, { value }]) {
        const expected = run(() => validators(input))
        const actual = run(() => typed(input))
        if (actual !== expected) {
          t.assert.equal(actual, expected, `${JSON.stringify(schema)} with ${String(value)}`)
        }
      }
    }
  }
})

test('multi-way referenced objects still validate in order before a scalar', t => {
  const object = key => ({ type: 'object', required: [key], properties: { [key]: { type: 'integer' } } })
  const stringify = build({
    definitions: { left: object('a'), right: object('b') },
    anyOf: [{ $ref: '#/definitions/left' }, { $ref: '#/definitions/right' }, { type: 'string' }]
  })
  t.assert.equal(stringify({ a: 1, b: 2 }), '{"a":1}')
  t.assert.equal(stringify({ b: 2 }), '{"b":2}')
  t.assert.equal(stringify('ok'), '"ok"')
})
