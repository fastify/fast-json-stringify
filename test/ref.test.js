'use strict'

const clone = require('rfdc')({ proto: true })

const { test } = require('node:test')
const build = require('..')

test('ref internal - properties', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with $ref',
    definitions: {
      def: {
        type: 'object',
        properties: {
          str: {
            type: 'string'
          }
        }
      }
    },
    type: 'object',
    properties: {
      obj: {
        $ref: '#/definitions/def'
      }
    }
  }

  const object = {
    obj: {
      str: 'test'
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"str":"test"}}')
})

test('ref internal - items', (t) => {
  t.plan(2)

  const schema = {
    title: 'array with $ref',
    definitions: {
      def: {
        type: 'object',
        properties: {
          str: {
            type: 'string'
          }
        }
      }
    },
    type: 'array',
    items: { $ref: '#/definitions/def' }
  }

  const array = [{
    str: 'test'
  }]

  const stringify = build(schema)
  const output = stringify(array)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '[{"str":"test"}]')
})

test('ref external - properties', (t) => {
  t.plan(2)

  const externalSchema = {
    first: require('./ref.json'),
    second: {
      definitions: {
        num: {
          type: 'object',
          properties: {
            int: {
              type: 'integer'
            }
          }
        }
      }
    },
    third: {
      type: 'string'
    }
  }

  const schema = {
    title: 'object with $ref',
    type: 'object',
    properties: {
      obj: {
        $ref: 'first#/definitions/def'
      },
      num: {
        $ref: 'second#/definitions/num'
      },
      strPlain: {
        $ref: 'third'
      },
      strHash: {
        $ref: 'third#'
      }
    }
  }

  const object = {
    obj: {
      str: 'test'
    },
    num: {
      int: 42
    },
    strPlain: 'test',
    strHash: 'test'
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"str":"test"},"num":{"int":42},"strPlain":"test","strHash":"test"}')
})

test('ref internal - patternProperties', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with $ref',
    definitions: {
      def: {
        type: 'object',
        properties: {
          str: {
            type: 'string'
          }
        }
      }
    },
    type: 'object',
    properties: {},
    patternProperties: {
      obj: {
        $ref: '#/definitions/def'
      }
    }
  }

  const object = {
    obj: {
      str: 'test'
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"str":"test"}}')
})

test('ref internal - additionalProperties', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with $ref',
    definitions: {
      def: {
        type: 'object',
        properties: {
          str: {
            type: 'string'
          }
        }
      }
    },
    type: 'object',
    properties: {},
    additionalProperties: {
      $ref: '#/definitions/def'
    }
  }

  const object = {
    obj: {
      str: 'test'
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"str":"test"}}')
})

test('ref internal - pattern-additional Properties', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with $ref',
    definitions: {
      def: {
        type: 'object',
        properties: {
          str: {
            type: 'string'
          }
        }
      }
    },
    type: 'object',
    properties: {},
    patternProperties: {
      reg: {
        $ref: '#/definitions/def'
      }
    },
    additionalProperties: {
      $ref: '#/definitions/def'
    }
  }

  const object = {
    reg: {
      str: 'test'
    },
    obj: {
      str: 'test'
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"reg":{"str":"test"},"obj":{"str":"test"}}')
})

test('ref external - pattern-additional Properties', (t) => {
  t.plan(2)

  const externalSchema = {
    first: require('./ref.json'),
    second: {
      definitions: {
        num: {
          type: 'object',
          properties: {
            int: {
              type: 'integer'
            }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref',
    type: 'object',
    properties: {},
    patternProperties: {
      reg: {
        $ref: 'first#/definitions/def'
      }
    },
    additionalProperties: {
      $ref: 'second#/definitions/num'
    }
  }

  const object = {
    reg: {
      str: 'test'
    },
    obj: {
      int: 42
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"reg":{"str":"test"},"obj":{"int":42}}')
})

test('ref internal - deepObject schema', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with $ref',
    definitions: {
      def: {
        type: 'object',
        properties: {
          coming: {
            type: 'object',
            properties: {
              where: {
                type: 'string'
              }
            }
          }
        }
      }
    },
    type: 'object',
    properties: {
      winter: {
        type: 'object',
        properties: {
          is: {
            $ref: '#/definitions/def'
          }
        }
      }
    }
  }

  const object = {
    winter: {
      is: {
        coming: {
          where: 'to town'
        }
      }
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"winter":{"is":{"coming":{"where":"to town"}}}}')
})

test('ref internal - plain name fragment', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with $ref',
    definitions: {
      def: {
        $id: '#uri',
        type: 'object',
        properties: {
          str: {
            type: 'string'
          }
        },
        required: ['str']
      }
    },
    type: 'object',
    properties: {
      obj: {
        $ref: '#uri'
      }
    }
  }

  const object = {
    obj: {
      str: 'test'
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"str":"test"}}')
})

test('ref external - plain name fragment', (t) => {
  t.plan(2)

  const externalSchema = {
    first: {
      $id: '#first-schema',
      type: 'object',
      properties: {
        str: {
          type: 'string'
        }
      }
    },
    second: {
      definitions: {
        second: {
          $id: '#second-schema',
          type: 'object',
          properties: {
            int: {
              type: 'integer'
            }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref to external plain name fragment',
    type: 'object',
    properties: {
      first: {
        $ref: 'first#first-schema'
      },
      second: {
        $ref: 'second#second-schema'
      }
    }
  }

  const object = {
    first: {
      str: 'test'
    },
    second: {
      int: 42
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"first":{"str":"test"},"second":{"int":42}}')
})

test('external reference to $id', (t) => {
  t.plan(2)

  const externalSchema = {
    first: {
      $id: 'external-reference',
      type: 'object',
      properties: {
        str: {
          type: 'string'
        }
      }
    }
  }

  const schema = {
    type: 'object',
    properties: {
      first: {
        $ref: 'external-reference'
      }
    }
  }

  const object = { first: { str: 'test' } }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"first":{"str":"test"}}')
})

test('external reference to key#id', (t) => {
  t.plan(2)

  const externalSchema = {
    first: {
      $id: '#external-reference',
      type: 'object',
      properties: {
        str: {
          type: 'string'
        }
      }
    }
  }

  const schema = {
    type: 'object',
    properties: {
      first: {
        $ref: 'first#external-reference'
      }
    }
  }

  const object = { first: { str: 'test' } }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"first":{"str":"test"}}')
})

test('external and inner reference', (t) => {
  t.plan(2)

  const externalSchema = {
    first: {
      $id: 'reference',
      $ref: '#reference',
      definitions: {
        inner: {
          $id: '#reference',
          type: 'object',
          properties: {
            str: {
              type: 'string'
            }
          }
        }
      }
    }
  }

  const schema = {
    type: 'object',
    properties: {
      first: {
        $ref: 'reference'
      }
    }
  }

  const object = { first: { str: 'test' } }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"first":{"str":"test"}}')
})

test('external reference to key', (t) => {
  t.plan(2)

  const externalSchema = {
    first: {
      $id: 'external-reference',
      type: 'object',
      properties: {
        str: {
          type: 'string'
        }
      }
    }
  }

  const schema = {
    type: 'object',
    properties: {
      first: {
        $ref: 'external-reference'
      }
    }
  }

  const object = { first: { str: 'test' } }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"first":{"str":"test"}}')
})

test('ref external - plain name fragment', (t) => {
  t.plan(2)

  const externalSchema = {
    first: {
      $id: 'first-schema',
      type: 'object',
      properties: {
        str: {
          type: 'string'
        }
      }
    },
    second: {
      definitions: {
        second: {
          $id: 'second-schema',
          type: 'object',
          properties: {
            int: {
              type: 'integer'
            }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref to external plain name fragment',
    type: 'object',
    properties: {
      first: {
        $ref: 'first-schema'
      },
      second: {
        $ref: 'second-schema'
      }
    }
  }

  const object = {
    first: {
      str: 'test'
    },
    second: {
      int: 42
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"first":{"str":"test"},"second":{"int":42}}')
})

test('ref external - duplicate plain name fragment', (t) => {
  t.plan(2)

  const externalSchema = {
    external: {
      $id: '#duplicateSchema',
      type: 'object',
      properties: {
        prop: {
          type: 'boolean'
        }
      }
    },
    other: {
      $id: '#otherSchema',
      type: 'object',
      properties: {
        prop: {
          type: 'integer'
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref to plain name fragment',
    type: 'object',
    definitions: {
      duplicate: {
        $id: '#duplicateSchema',
        type: 'object',
        properties: {
          prop: {
            type: 'string'
          }
        }
      }
    },
    properties: {
      local: {
        $ref: '#duplicateSchema'
      },
      external: {
        $ref: 'external#duplicateSchema'
      },
      other: {
        $ref: 'other#otherSchema'
      }
    }
  }

  const object = {
    local: {
      prop: 'test'
    },
    external: {
      prop: true
    },
    other: {
      prop: 42
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"local":{"prop":"test"},"external":{"prop":true},"other":{"prop":42}}')
})

test('ref external - explicit external plain name fragment must not fallback to other external schemas', (t) => {
  t.plan(1)

  const externalSchema = {
    first: {
      $id: '#target',
      type: 'object',
      properties: {
        prop: {
          type: 'string'
        }
      }
    },
    second: {
      $id: '#wrong',
      type: 'object',
      properties: {
        prop: {
          type: 'integer'
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref to plain name fragment',
    type: 'object',
    definitions: {
      third: {
        $id: '#wrong',
        type: 'object',
        properties: {
          prop: {
            type: 'boolean'
          }
        }
      }
    },
    properties: {
      target: {
        $ref: 'first#wrong'
      }
    }
  }

  const object = {
    target: {
      prop: 'test'
    }
  }

  t.assert.throws(() => {
    const stringify = build(schema, { schema: externalSchema })
    const output = stringify(object)
    JSON.parse(output)
  }, {
    message: 'Cannot find reference "first#wrong"'
  })
})

test('ref internal - multiple $ref format', (t) => {
  t.plan(2)

  const schema = {
    type: 'object',
    definitions: {
      one: {
        type: 'string',
        definitions: {
          two: {
            $id: '#twos',
            type: 'string'
          }
        }
      }
    },
    properties: {
      zero: {
        $id: '#three',
        type: 'string'
      },
      a: { $ref: '#/definitions/one' },
      b: { $ref: '#three' },
      c: { $ref: '#/properties/zero' },
      d: { $ref: '#twos' },
      e: { $ref: '#/definitions/one/definitions/two' }
    }
  }

  const object = {
    zero: 'test',
    a: 'test',
    b: 'test',
    c: 'test',
    d: 'test',
    e: 'test'
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"zero":"test","a":"test","b":"test","c":"test","d":"test","e":"test"}')
})

test('ref external - external schema with internal ref (object property)', (t) => {
  t.plan(2)

  const externalSchema = {
    external: {
      definitions: {
        internal: { type: 'string' },
        def: {
          type: 'object',
          properties: {
            prop: { $ref: '#/definitions/internal' }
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
      prop: 'test'
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"prop":"test"}}')
})

test('ref external - external schema with internal ref (array items)', (t) => {
  t.plan(2)

  const externalSchema = {
    external: {
      definitions: {
        internal: { type: 'string' },
        def: {
          type: 'object',
          properties: {
            prop: { $ref: '#/definitions/internal' }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref',
    type: 'object',
    properties: {
      arr: {
        type: 'array',
        items: {
          $ref: 'external#/definitions/def'
        }
      }
    }
  }

  const object = {
    arr: [{
      prop: 'test'
    }]
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"arr":[{"prop":"test"}]}')
})

test('ref external - external schema with internal ref (root)', (t) => {
  t.plan(2)

  const externalSchema = {
    external: {
      definitions: {
        internal: { type: 'string' },
        def: {
          type: 'object',
          properties: {
            prop: { $ref: '#/definitions/internal' }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref',
    $ref: 'external#/definitions/def'
  }

  const object = {
    prop: 'test'
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"prop":"test"}')
})

test('ref external - external schema with internal ref (pattern properties)', (t) => {
  t.plan(2)

  const externalSchema = {
    external: {
      definitions: {
        internal: { type: 'string' },
        def: {
          type: 'object',
          patternProperties: {
            '^p': { $ref: '#/definitions/internal' }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref',
    type: 'object',
    patternProperties: {
      '^o': {
        $ref: 'external#/definitions/def'
      }
    }
  }

  const object = {
    obj: {
      prop: 'test'
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"prop":"test"}}')
})

test('ref in root internal', (t) => {
  t.plan(2)

  const schema = {
    title: 'object with $ref in root schema',
    $ref: '#/definitions/num',
    definitions: {
      num: {
        type: 'object',
        properties: {
          int: {
            $ref: '#/definitions/int'
          }
        }
      },
      int: {
        type: 'integer'
      }
    }
  }

  const object = { int: 42 }
  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"int":42}')
})

test('ref in root external', (t) => {
  t.plan(2)

  const externalSchema = {
    numbers: {
      $id: 'numbers',
      definitions: {
        num: {
          type: 'object',
          properties: {
            int: {
              type: 'integer'
            }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref in root schema',
    type: 'object',
    $ref: 'numbers#/definitions/num'
  }

  const object = { int: 42 }
  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"int":42}')
})

test('ref in root external multiple times', (t) => {
  t.plan(2)

  const externalSchema = {
    numbers: {
      $id: 'numbers',
      $ref: 'subnumbers#/definitions/num'
    },
    subnumbers: {
      $id: 'subnumbers',
      definitions: {
        num: {
          type: 'object',
          properties: {
            int: {
              type: 'integer'
            }
          }
        }
      }
    }
  }

  const schema = {
    title: 'object with $ref in root schema',
    type: 'object',
    $ref: 'numbers'
  }

  const object = { int: 42 }
  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"int":42}')
})

test('ref external to relative definition', (t) => {
  t.plan(2)

  const externalSchema = {
    'relative:to:local': {
      $id: 'relative:to:local',
      type: 'object',
      properties: {
        foo: { $ref: '#/definitions/foo' }
      },
      definitions: {
        foo: { type: 'string' }
      }
    }
  }

  const schema = {
    type: 'object',
    required: ['fooParent'],
    properties: {
      fooParent: { $ref: 'relative:to:local' }
    }
  }

  const object = { fooParent: { foo: 'bar' } }
  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"fooParent":{"foo":"bar"}}')
})

test('ref to nested ref definition', (t) => {
  t.plan(2)

  const externalSchema = {
    'a:b:c1': {
      $id: 'a:b:c1',
      type: 'object',
      definitions: {
        foo: { $ref: 'a:b:c2#/definitions/foo' }
      }
    },
    'a:b:c2': {
      $id: 'a:b:c2',
      type: 'object',
      definitions: {
        foo: { type: 'string' }
      }
    }
  }

  const schema = {
    type: 'object',
    required: ['foo'],
    properties: {
      foo: { $ref: 'a:b:c1#/definitions/foo' }
    }
  }

  const object = { foo: 'foo' }
  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"foo":"foo"}')
})

test('Bad key', async t => {
  await t.test('Find match', t => {
    t.plan(1)
    try {
      build({
        definitions: {
          projectId: {
            type: 'object',
            properties: {
              id: { type: 'integer' }
            }
          }
        },
        type: 'object',
        properties: {
          data: {
            $ref: '#/definitions/porjectId'
          }
        }
      })
      t.fail('Should throw')
    } catch (err) {
      t.assert.equal(err.message, 'Cannot find reference "#/definitions/porjectId"')
    }
  })

  await t.test('No match', t => {
    t.plan(1)

    t.assert.throws(() => {
      build({
        definitions: {
          projectId: {
            type: 'object',
            properties: {
              id: { type: 'integer' }
            }
          }
        },
        type: 'object',
        properties: {
          data: {
            $ref: '#/definitions/foobar'
          }
        }
      })
    }, { message: 'Cannot find reference "#/definitions/foobar"' })
  })

  await t.test('Find match (external schema)', t => {
    t.plan(1)
    t.assert.throws(() => {
      build({
        type: 'object',
        properties: {
          data: {
            $ref: 'external#/definitions/porjectId'
          }
        }
      }, {
        schema: {
          external: {
            definitions: {
              projectId: {
                type: 'object',
                properties: {
                  id: { type: 'integer' }
                }
              }
            }
          }
        }
      })
      t.fail('Should throw')
    }, { message: 'Cannot find reference "external#/definitions/porjectId"' })
  })

  await t.test('No match (external schema)', t => {
    t.plan(1)
    t.assert.throws(() => {
      build({
        type: 'object',
        properties: {
          data: {
            $ref: 'external#/definitions/foobar'
          }
        }
      }, {
        schema: {
          external: {
            definitions: {
              projectId: {
                type: 'object',
                properties: {
                  id: { type: 'integer' }
                }
              }
            }
          }
        }
      })
    }, { message: 'Cannot find reference "external#/definitions/foobar"' })
  })

  await t.test('Find match (external definitions typo)', t => {
    t.plan(1)
    t.assert.throws(() => {
      build({
        type: 'object',
        properties: {
          data: {
            $ref: 'external#/deifnitions/projectId'
          }
        }
      }, {
        schema: {
          external: {
            definitions: {
              projectId: {
                type: 'object',
                properties: {
                  id: { type: 'integer' }
                }
              }
            }
          }
        }
      })
    }, { message: 'Cannot find reference "external#/deifnitions/projectId"' })
  })

  await t.test('Find match (definitions typo)', t => {
    t.plan(1)
    t.assert.throws(() => {
      build({
        definitions: {
          projectId: {
            type: 'object',
            properties: {
              id: { type: 'integer' }
            }
          }
        },
        type: 'object',
        properties: {
          data: {
            $ref: '#/deifnitions/projectId'
          }
        }
      })
    }, { message: 'Cannot find reference "#/deifnitions/projectId"' })
  })

  await t.test('Find match (external schema typo)', t => {
    t.plan(1)
    t.assert.throws(() => {
      build({
        type: 'object',
        properties: {
          data: {
            $ref: 'extrenal#/definitions/projectId'
          }
        }
      }, {
        schema: {
          external: {
            definitions: {
              projectId: {
                type: 'object',
                properties: {
                  id: { type: 'integer' }
                }
              }
            }
          }
        }
      })
    }, { message: 'Cannot resolve ref "extrenal#/definitions/projectId". Schema with id "extrenal" is not found.' })
  })
})

test('Regression 2.5.2', t => {
  t.plan(1)

  const externalSchema = {
    '/models/Bar': {
      $id: '/models/Bar',
      $schema: 'http://json-schema.org/schema#',
      definitions: {
        entity: {
          type: 'object',
          properties: { field: { type: 'string' } }
        }
      }
    },
    '/models/Foo': {
      $id: '/models/Foo',
      $schema: 'http://json-schema.org/schema#',
      definitions: {
        entity: {
          type: 'object',
          properties: {
            field: { type: 'string' },
            sub: {
              oneOf: [
                { $ref: '/models/Bar#/definitions/entity' },
                { type: 'null' }
              ]
            }
          }
        }
      }
    }
  }

  const schema = {
    type: 'array',
    items: {
      $ref: '/models/Foo#/definitions/entity'
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify([{ field: 'parent', sub: { field: 'joined' } }])

  t.assert.equal(output, '[{"field":"parent","sub":{"field":"joined"}}]')
})

test('Reference through multiple definitions', (t) => {
  t.plan(2)

  const schema = {
    $ref: '#/definitions/A',
    definitions: {
      A: {
        type: 'object',
        additionalProperties: false,
        properties: { a: { anyOf: [{ $ref: '#/definitions/B' }] } },
        required: ['a']
      },
      B: {
        type: 'object',
        properties: { b: { anyOf: [{ $ref: '#/definitions/C' }] } },
        required: ['b'],
        additionalProperties: false
      },
      C: {
        type: 'object',
        properties: { c: { type: 'string', const: 'd' } },
        required: ['c'],
        additionalProperties: false
      }
    }
  }

  const object = { a: { b: { c: 'd' } } }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, JSON.stringify(object))
})

test('issue #350', (t) => {
  t.plan(2)

  const schema = {
    title: 'Example Schema',
    type: 'object',
    properties: {
      firstName: { $ref: '#foo' },
      lastName: { $ref: '#foo' },
      nested: {
        type: 'object',
        properties: {
          firstName: { $ref: '#foo' },
          lastName: { $ref: '#foo' }
        }
      }
    },
    definitions: {
      foo: {
        $id: '#foo',
        type: 'string'
      }
    }
  }

  const object = {
    firstName: 'Matteo',
    lastName: 'Collina',
    nested: {
      firstName: 'Matteo',
      lastName: 'Collina'
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, JSON.stringify(object))
})

test('deep union type', (t) => {
  t.plan(1)

  const stringify = build({
    schema: {
      type: 'array',
      items: {
        oneOf: [
          {
            $ref: 'components#/schemas/IDirectory'
          },
          {
            $ref: 'components#/schemas/IImageFile'
          },
          {
            $ref: 'components#/schemas/ITextFile'
          },
          {
            $ref: 'components#/schemas/IZipFile'
          }
        ]
      },
      nullable: false
    },
    components: {
      schemas: {
        IDirectory: {
          $id: 'IDirectory',
          $recursiveAnchor: true,
          type: 'object',
          properties: {
            children: {
              type: 'array',
              items: {
                oneOf: [
                  {
                    $recursiveRef: '#'
                  },
                  {
                    $ref: 'components#/schemas/IImageFile'
                  },
                  {
                    $ref: 'components#/schemas/ITextFile'
                  },
                  {
                    $ref: 'components#/schemas/IZipFile'
                  }
                ]
              },
              nullable: false
            },
            type: {
              type: 'string',
              nullable: false
            },
            id: {
              type: 'string',
              nullable: false
            },
            name: {
              type: 'string',
              nullable: false
            }
          },
          nullable: false,
          required: [
            'children',
            'type',
            'id',
            'name'
          ]
        },
        IImageFile: {
          $id: 'IImageFile',
          type: 'object',
          properties: {
            width: {
              type: 'number',
              nullable: false
            },
            height: {
              type: 'number',
              nullable: false
            },
            url: {
              type: 'string',
              nullable: false
            },
            extension: {
              type: 'string',
              nullable: false
            },
            size: {
              type: 'number',
              nullable: false
            },
            type: {
              type: 'string',
              nullable: false
            },
            id: {
              type: 'string',
              nullable: false
            },
            name: {
              type: 'string',
              nullable: false
            }
          },
          nullable: false,
          required: [
            'width',
            'height',
            'url',
            'extension',
            'size',
            'type',
            'id',
            'name'
          ]
        },
        ITextFile: {
          $id: 'ITextFile',
          type: 'object',
          properties: {
            content: {
              type: 'string',
              nullable: false
            },
            extension: {
              type: 'string',
              nullable: false
            },
            size: {
              type: 'number',
              nullable: false
            },
            type: {
              type: 'string',
              nullable: false
            },
            id: {
              type: 'string',
              nullable: false
            },
            name: {
              type: 'string',
              nullable: false
            }
          },
          nullable: false,
          required: [
            'content',
            'extension',
            'size',
            'type',
            'id',
            'name'
          ]
        },
        IZipFile: {
          $id: 'IZipFile',
          type: 'object',
          properties: {
            files: {
              type: 'number',
              nullable: false
            },
            extension: {
              type: 'string',
              nullable: false
            },
            size: {
              type: 'number',
              nullable: false
            },
            type: {
              type: 'string',
              nullable: false
            },
            id: {
              type: 'string',
              nullable: false
            },
            name: {
              type: 'string',
              nullable: false
            }
          },
          nullable: false,
          required: [
            'files',
            'extension',
            'size',
            'type',
            'id',
            'name'
          ]
        }
      }
    }
  })

  const obj = [
    {
      type: 'directory',
      id: '7b1068a4-dd6e-474a-8d85-09a2d77639cb',
      name: 'ixcWGOKI',
      children: [
        {
          type: 'directory',
          id: '5883e17c-b207-46d4-ad2d-be72249711ce',
          name: 'vecQwFGS',
          children: []
        },
        {
          type: 'file',
          id: '670b6556-a610-4a48-8a16-9c2da97a0d18',
          name: 'eStFddzX',
          extension: 'jpg',
          size: 7,
          width: 300,
          height: 1200,
          url: 'https://github.com/samchon/typescript-json'
        },
        {
          type: 'file',
          id: '85dc796d-9593-4833-b1a1-addc8ebf74ea',
          name: 'kTdUfwRJ',
          extension: 'ts',
          size: 86,
          content: 'console.log("Hello world");'
        },
        {
          type: 'file',
          id: '8933c86a-7a1e-4d4a-b0a6-17d6896fdf89',
          name: 'NBPkefUG',
          extension: 'zip',
          size: 22,
          files: 20
        }
      ]
    }
  ]
  t.assert.equal(JSON.stringify(obj), stringify(obj))
})

test('ref with same id in properties', async (t) => {
  t.plan(2)

  const externalSchema = {
    ObjectId: {
      $id: 'ObjectId',
      type: 'string'
    },
    File: {
      $id: 'File',
      type: 'object',
      properties: {
        _id: { $ref: 'ObjectId' },
        name: { type: 'string' },
        owner: { $ref: 'ObjectId' }
      }
    }
  }

  await t.test('anyOf', (t) => {
    t.plan(1)

    const schema = {
      $id: 'Article',
      type: 'object',
      properties: {
        _id: { $ref: 'ObjectId' },
        image: {
          anyOf: [
            { $ref: 'File' },
            { type: 'null' }
          ]
        }
      }
    }

    const stringify = build(schema, { schema: externalSchema })
    const output = stringify({ _id: 'foo', image: { _id: 'bar', name: 'hello', owner: 'baz' } })

    t.assert.equal(output, '{"_id":"foo","image":{"_id":"bar","name":"hello","owner":"baz"}}')
  })

  await t.test('oneOf', (t) => {
    t.plan(1)

    const schema = {
      $id: 'Article',
      type: 'object',
      properties: {
        _id: { $ref: 'ObjectId' },
        image: {
          oneOf: [
            { $ref: 'File' },
            { type: 'null' }
          ]
        }
      }
    }

    const stringify = build(schema, { schema: externalSchema })
    const output = stringify({ _id: 'foo', image: { _id: 'bar', name: 'hello', owner: 'baz' } })

    t.assert.equal(output, '{"_id":"foo","image":{"_id":"bar","name":"hello","owner":"baz"}}')
  })
})

test('Should not modify external schemas', (t) => {
  t.plan(2)

  const externalSchema = {
    uuid: {
      format: 'uuid',
      $id: 'UUID',
      type: 'string'
    },
    Entity: {
      $id: 'Entity',
      type: 'object',
      properties: {
        id: { $ref: 'UUID' },
        id2: { $ref: 'UUID' }
      }
    }
  }

  const options = { schema: externalSchema }
  const optionsClone = clone(options)

  const stringify = build({ $ref: 'Entity' }, options)

  const data = { id: 'a4e4c954-9f5f-443a-aa65-74d95732249a' }
  const output = stringify(data)

  t.assert.equal(output, JSON.stringify(data))
  t.assert.deepStrictEqual(options, optionsClone)
})

test('input schema is not mutated', (t) => {
  t.plan(3)

  const schema = {
    title: 'object with $ref',
    type: 'object',
    definitions: {
      def: { type: 'string' }
    },
    properties: {
      obj: {
        $ref: '#/definitions/def'
      }
    }
  }

  const clonedSchema = JSON.parse(JSON.stringify(schema))

  const object = {
    obj: 'test'
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":"test"}')
  t.assert.deepStrictEqual(schema, clonedSchema)
})

test('anyOf inside allOf', (t) => {
  t.plan(1)

  const schema = {
    anyOf: [
      {
        type: 'object',
        allOf: [
          {
            properties: {
              a: {
                anyOf: [
                  { const: 'A1' },
                  { const: 'A2' }
                ]
              }
            }
          },
          {
            properties: {
              b: { const: 'B' }
            }
          }
        ]
      }
    ]
  }

  const object = { a: 'A1', b: 'B' }
  const stringify = build(schema)
  const output = stringify(object)

  t.assert.equal(output, JSON.stringify(object))
})

test('should resolve absolute $refs', (t) => {
  t.plan(1)

  const externalSchema = {
    FooSchema: {
      $id: 'FooSchema',
      type: 'object',
      properties: {
        type: {
          anyOf: [
            { type: 'string', const: 'bar' },
            { type: 'string', const: 'baz' }
          ]
        }
      }
    }
  }

  const schema = { $ref: 'FooSchema' }

  const object = { type: 'bar' }
  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.equal(output, JSON.stringify(object))
})

test('nested schema should overwrite anchor scope', (t) => {
  t.plan(2)

  const externalSchema = {
    root: {
      $id: 'root',
      definitions: {
        subschema: {
          $id: 'subschema',
          definitions: {
            anchorSchema: {
              $id: '#anchor',
              type: 'string'
            }
          }
        }
      }
    }
  }

  const data = 'test'
  const stringify = build({ $ref: 'subschema#anchor' }, { schema: externalSchema })
  const output = stringify(data)

  t.assert.equal(output, JSON.stringify(data))
  t.assert.throws(() => build({ $ref: 'root#anchor' }, { schema: externalSchema }))
})

test('object property reference with default value', (t) => {
  t.plan(1)

  const schema = {
    definitions: {
      prop: {
        type: 'string',
        default: 'foo'
      }
    },
    type: 'object',
    properties: {
      prop: {
        $ref: '#/definitions/prop'
      }
    }
  }

  const stringify = build(schema)
  const output = stringify({})

  t.assert.equal(output, '{"prop":"foo"}')
})

test('should throw an Error if two non-identical schemas with same id are provided', (t) => {
  t.plan(1)

  const schema = {
    $id: 'schema',
    type: 'object',
    allOf: [
      {
        $id: 'base',
        type: 'object',
        properties: {
          name: {
            type: 'string'
          }
        },
        required: [
          'name'
        ]
      },
      {
        $id: 'inner_schema',
        type: 'object',
        properties: {
          union: {
            $id: '#id',
            anyOf: [
              {

                $id: 'guid',
                type: 'string'
              },
              {

                $id: 'email',
                type: 'string'
              }
            ]
          }
        },
        required: [
          'union'
        ]
      },
      {
        $id: 'inner_schema',
        type: 'object',
        properties: {
          union: {
            $id: '#id',
            anyOf: [
              {

                $id: 'guid',
                type: 'string'
              },
              {

                $id: 'mail',
                type: 'string'
              }
            ]
          }
        },
        required: [
          'union'
        ]
      }
    ]
  }

  try {
    build(schema)
  } catch (err) {
    t.assert.equal(err.message, 'There is already another schema with id "inner_schema".')
  }
})

test('ref internal - throw if schema has definition twice with different shape', (t) => {
  t.plan(1)

  const schema = {
    $id: 'test',
    title: 'object with $ref',
    definitions: {
      def: {
        $id: '#uri',
        type: 'object',
        properties: {
          str: {
            type: 'string'
          }
        },
        required: ['str']
      },
      def2: {
        $id: '#uri',
        type: 'object',
        properties: {
          num: {
            type: 'number'
          }
        },
        required: ['num']
      }
    },
    type: 'object',
    properties: {
      obj: {
        $ref: '#uri'
      }
    }
  }

  try {
    build(schema)
  } catch (err) {
    t.assert.equal(err.message, 'There is already another anchor "#uri" in schema "test".')
  }
})

test('ref nested', (t) => {
  t.plan(2)

  const schema = {
    definitions: {
      def1: {
        $ref: '#/definitions/def2'
      },
      def2: {
        type: 'string'
      }
    },
    type: 'object',
    properties: {
      str: {
        $ref: '#/definitions/def1'
      }
    }
  }

  const object = {
    str: 'test'
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"str":"test"}')
})

test('ref internal - sibling keywords', (t) => {
  t.plan(3)

  const schema = {
    definitions: {
      def: {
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
    },
    type: 'object',
    properties: {
      obj: {
        $ref: '#/definitions/def',
        required: ['num']
      }
    }
  }

  const object = {
    obj: {
      str: 'test',
      num: 42
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"str":"test","num":42}}')

  t.assert.throws(() => {
    stringify({
      obj: {
        str: 'test'
      }
    })
  }, { message: '"num" is required!' })
})

test('ref external - sibling keywords', (t) => {
  t.plan(3)

  const externalSchema = {
    external: {
      definitions: {
        def: {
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
      }
    }
  }

  const schema = {
    type: 'object',
    properties: {
      obj: {
        $ref: 'external#/definitions/def',
        required: ['num']
      }
    }
  }

  const object = {
    obj: {
      str: 'test',
      num: 42
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"str":"test","num":42}}')

  t.assert.throws(() => {
    stringify({
      obj: {
        str: 'test'
      }
    })
  }, { message: '"num" is required!' })
})

test('ref external - recursive sibling keywords', (t) => {
  t.plan(3)

  const externalSchema = {
    node: {
      $id: 'node',
      type: 'object',
      properties: {
        str: {
          type: 'string'
        },
        next: {
          $ref: 'node#',
          required: ['str']
        }
      }
    }
  }

  const schema = {
    type: 'object',
    properties: {
      root: {
        $ref: 'node#',
        required: ['str']
      }
    }
  }

  const object = {
    root: {
      str: 'test',
      next: {
        str: 'nested'
      }
    }
  }

  const stringify = build(schema, { schema: externalSchema })
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"root":{"str":"test","next":{"str":"nested"}}}')

  t.assert.throws(() => {
    stringify({
      root: {
        str: 'test',
        next: {}
      }
    })
  }, { message: '"str" is required!' })
})

test('ref internal - conflicting sibling keywords', (t) => {
  t.plan(2)

  const schema = {
    definitions: {
      def: {
        type: 'string'
      }
    },
    type: 'object',
    properties: {
      value: {
        $ref: '#/definitions/def',
        type: 'integer'
      }
    }
  }

  const object = {
    value: 42
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"value":"42"}')
})

test('ref external - sibling keywords with a duplicated anchor', (t) => {
  t.plan(1)

  const externalSchema = {
    external: {
      $id: 'external',
      definitions: {
        def: {
          type: 'object',
          properties: {
            str: {
              $id: '#anchor',
              type: 'string'
            }
          }
        }
      }
    }
  }

  const schema = {
    type: 'object',
    properties: {
      obj: {
        $ref: 'external#/definitions/def',
        properties: {
          num: {
            $id: '#anchor',
            type: 'integer'
          }
        }
      }
    }
  }

  t.assert.throws(
    () => build(schema, { schema: externalSchema }),
    { message: /There is already another anchor "#anchor"/ }
  )
})

test('multiple anyOf fields with root $ref do not overflow the stack', (t) => {
  t.plan(3)

  // Regression for https://github.com/fastify/fast-json-stringify/issues/724
  const schema = {
    $schema: 'http://json-schema.org/draft-07/schema#',
    type: 'object',
    properties: {
      field: { type: 'string' },
      field1: { anyOf: [{ $ref: '#' }, { type: 'null' }] },
      field2: { anyOf: [{ $ref: '#' }, { type: 'null' }] }
    }
  }

  const stringify = build(schema)
  t.assert.equal(
    stringify({ field: 'a', field1: null, field2: null }),
    '{"field":"a","field1":null,"field2":null}'
  )
  t.assert.equal(
    stringify({ field: 'a', field1: { field: 'b', field1: null, field2: null }, field2: null }),
    '{"field":"a","field1":{"field":"b","field1":null,"field2":null},"field2":null}'
  )
  t.assert.equal(
    stringify({ field: 'a', field1: null, field2: { field: 'c', field1: null, field2: null } }),
    '{"field":"a","field1":null,"field2":{"field":"c","field1":null,"field2":null}}'
  )
})

test('multiple oneOf fields with root $ref do not overflow the stack', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    properties: {
      field: { type: 'string' },
      field1: { oneOf: [{ $ref: '#' }, { type: 'null' }] },
      field2: { oneOf: [{ $ref: '#' }, { type: 'null' }] }
    }
  }

  const stringify = build(schema)
  t.assert.equal(
    stringify({ field: 'a', field1: null, field2: { field: 'b', field1: null, field2: null } }),
    '{"field":"a","field1":null,"field2":{"field":"b","field1":null,"field2":null}}'
  )
})

test('multiple anyOf root refs with sibling keywords do not overflow the stack', (t) => {
  t.plan(2)

  // Sibling keywords next to anyOf (e.g. a description, as emitted by most
  // schema generators) force a merge of the $ref target: that merge must be
  // memoized by content, or each cloned level merges the root again.
  const schema = {
    type: 'object',
    properties: {
      field: { type: 'string' },
      field1: { description: 'first', anyOf: [{ $ref: '#' }, { type: 'null' }] },
      field2: { description: 'second', anyOf: [{ $ref: '#' }, { type: 'null' }] }
    }
  }

  const stringify = build(schema)
  t.assert.equal(
    stringify({ field: 'a', field1: { field: 'b', field1: null, field2: null }, field2: null }),
    '{"field":"a","field1":{"field":"b","field1":null,"field2":null},"field2":null}'
  )
  t.assert.equal(
    stringify({ field: 'a', field1: null, field2: { field: 'c', field1: { field: 'd', field1: null, field2: null }, field2: null } }),
    '{"field":"a","field1":null,"field2":{"field":"c","field1":{"field":"d","field1":null,"field2":null},"field2":null}}'
  )
})

test('multiple anyOf refs to a non-root definition do not overflow the stack', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    definitions: {
      node: {
        type: 'object',
        properties: {
          value: { type: 'integer' },
          left: { anyOf: [{ $ref: '#/definitions/node' }, { type: 'null' }] },
          right: { anyOf: [{ $ref: '#/definitions/node' }, { type: 'null' }] }
        }
      }
    },
    properties: { root: { $ref: '#/definitions/node' } }
  }

  const stringify = build(schema)
  t.assert.equal(
    stringify({ root: { value: 1, left: { value: 2, left: null, right: null }, right: null } }),
    '{"root":{"value":1,"left":{"value":2,"left":null,"right":null},"right":null}}'
  )
})

test('inline anyOf options reuse their merged schema when the same definition is referenced twice', (t) => {
  t.plan(2)

  const schema = {
    type: 'object',
    definitions: {
      maybeString: { anyOf: [{ type: 'string' }, { type: 'null' }] }
    },
    properties: {
      a: { $ref: '#/definitions/maybeString' },
      b: { $ref: '#/definitions/maybeString' }
    }
  }

  const stringify = build(schema)
  t.assert.equal(stringify({ a: 'x', b: null }), '{"a":"x","b":null}')
  t.assert.equal(stringify({ a: null, b: 'y' }), '{"a":null,"b":"y"}')
})

test('anyOf $ref options with the same sibling keywords in different schemas are merged separately', (t) => {
  t.plan(1)

  // The merge of a $ref option with its sibling keywords is memoized by
  // content: a relative $ref in the siblings must be resolved against its own
  // schema, or S2 would reuse the merge built for S1.
  const common = { $id: 'common', type: 'object', properties: { c: { type: 'string' } } }
  const makeSchema = (id, props) => ({
    $id: id,
    type: 'object',
    definitions: { P: { type: 'object', properties: props } },
    properties: {
      x: {
        type: 'object',
        properties: { p: { $ref: '#/definitions/P' } },
        anyOf: [{ $ref: 'common#' }]
      }
    }
  })
  const S1 = makeSchema('S1', { n: { type: 'integer' } })
  const S2 = makeSchema('S2', { s: { type: 'string' } })

  const stringify = build(
    { type: 'object', properties: { a: { $ref: 'S1#' }, b: { $ref: 'S2#' } } },
    { schema: { common, S1, S2 } }
  )
  t.assert.equal(
    stringify({ a: { x: { c: 'c1', p: { n: 1 } } }, b: { x: { c: 'c2', p: { s: 'str' } } } }),
    '{"a":{"x":{"p":{"n":1},"c":"c1"}},"b":{"x":{"p":{"s":"str"},"c":"c2"}}}'
  )
})

test('multiple anyOf root refs with sibling keywords on the option do not overflow the stack', (t) => {
  t.plan(2)

  const schema = {
    type: 'object',
    properties: {
      field: { type: 'string' },
      field1: { anyOf: [{ $ref: '#', type: 'object', nullable: true }, { type: 'null' }] },
      field2: { description: 'd', anyOf: [{ $ref: '#', title: 't' }, { type: 'null' }] }
    }
  }

  const stringify = build(schema)
  t.assert.equal(
    stringify({ field: 'a', field1: { field: 'b', field1: null, field2: null }, field2: null }),
    '{"field":"a","field1":{"field":"b","field1":null,"field2":null},"field2":null}'
  )
  t.assert.equal(
    stringify({ field: 'a', field1: null, field2: { field: 'c', field1: null, field2: null } }),
    '{"field":"a","field1":null,"field2":{"field":"c","field1":null,"field2":null}}'
  )
})

test('ref internal - percent-encoded definition key with oneOf', (t) => {
  t.plan(2)

  // See https://github.com/fastify/fast-json-stringify/issues/740
  // A definition key that is itself percent-encoded (e.g. `Some%3Cloremipsum%3E`)
  // must still resolve when the referenced schema contains oneOf/anyOf/allOf.
  const schema = {
    title: 'object with $ref',
    definitions: {
      'Some%3Cloremipsum%3E': {
        type: 'object',
        additionalProperties: {
          oneOf: [
            { type: 'string' },
            { type: 'number' },
            { type: 'object' },
            { type: 'null' }
          ]
        }
      }
    },
    type: 'object',
    properties: {
      obj: {
        $ref: '#/definitions/Some%3Cloremipsum%3E'
      }
    }
  }

  const object = {
    obj: {
      str: 'test'
    }
  }

  const stringify = build(schema)
  const output = stringify(object)

  t.assert.doesNotThrow(() => JSON.parse(output))
  t.assert.equal(output, '{"obj":{"str":"test"}}')
})

test('ref internal - percent-encoded definition key with anyOf and compileValidators', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    definitions: {
      'a%20b': {
        type: 'object',
        additionalProperties: {
          anyOf: [{ type: 'string' }, { type: 'number' }]
        }
      }
    },
    properties: {
      obj: { $ref: '#/definitions/a%20b' }
    }
  }

  const stringify = build(schema, { compileValidators: true })
  t.assert.equal(stringify({ obj: { str: 'test', num: 2 } }), '{"obj":{"str":"test","num":2}}')
})

test('ref internal - RFC 6901 percent-encoded $ref seen only by Ajv keeps resolving', (t) => {
  t.plan(2)

  // The key is `a b` and the ref is spec-encoded as `a%20b`. The serializer never
  // resolves this ref (it only lives inside `if`), so it must not be re-escaped
  // for Ajv: Ajv's own decoding is the only thing that can find the key.
  const schema = {
    type: 'object',
    definitions: {
      'a b': { type: 'object', required: ['kind'] }
    },
    if: { $ref: '#/definitions/a%20b' },
    then: { properties: { kind: { type: 'string' } } },
    else: { properties: { other: { type: 'number' } } }
  }

  const stringify = build(schema)
  t.assert.equal(stringify({ kind: 'x' }), '{"kind":"x"}')
  t.assert.equal(stringify({ other: 3 }), '{"other":3}')
})

test('ref internal - literal percent-encoded $ref seen only by Ajv resolves literally', (t) => {
  t.plan(2)

  // Same shape, but the key is the literal `a%20b`: the ref must be escaped so
  // that Ajv lands on the literal key, consistently with the serializer.
  const schema = {
    type: 'object',
    definitions: {
      'a%20b': { type: 'object', required: ['kind'] }
    },
    if: { $ref: '#/definitions/a%20b' },
    then: { properties: { kind: { type: 'string' } } },
    else: { properties: { other: { type: 'number' } } }
  }

  const stringify = build(schema)
  t.assert.equal(stringify({ kind: 'x' }), '{"kind":"x"}')
  t.assert.equal(stringify({ other: 3 }), '{"other":3}')
})

test('Validator.addSchema without a ref resolver escapes every percent-encoded $ref', (t) => {
  t.plan(1)

  const Validator = require('../lib/validator')
  const validator = new Validator()
  validator.addSchema({ type: 'number' }, 'other')
  validator.addSchema({
    definitions: { 'a%20b': { type: 'number' } },
    properties: {
      obj: { $ref: '#/definitions/a%20b' },
      // a $ref without a fragment has nothing to escape
      plain: { $ref: 'other' }
    }
  }, 'test')

  t.assert.deepEqual([
    validator.validate('test#/properties/obj', 1),
    validator.validate('test#/properties/plain', 1)
  ], [true, true])
})

test('ref external - $ref without a fragment seen only by Ajv', (t) => {
  t.plan(2)

  const schema = {
    type: 'object',
    if: { $ref: 'ext' },
    then: { properties: { kind: { type: 'string' } } },
    else: { properties: { other: { type: 'number' } } }
  }

  const stringify = build(schema, {
    schema: { ext: { $id: 'ext', type: 'object', required: ['kind'] } }
  })
  t.assert.equal(stringify({ kind: 'x' }), '{"kind":"x"}')
  t.assert.equal(stringify({ other: 3 }), '{"other":3}')
})

test('ref internal - $id anywhere fails or builds as when registered in a RefResolver', (t) => {
  // build() registers a schema in its RefResolver up front only when the
  // schema has an $id somewhere: compare with registering it directly.
  const { RefResolver } = require('json-schema-ref-resolver')

  const S = { type: 'string' }
  const schemas = [
    { type: 'object', properties: { a: { $id: 'x', type: 'string' }, b: { $id: 'x', type: 'integer' } } },
    { type: 'object', properties: { a: { $id: 'x', type: 'string' }, b: { $id: 'x', type: 'string' } } },
    { type: 'object', properties: { a: { $id: '#x', type: 'string' }, b: { $id: '#x', type: 'integer' } } },
    { type: 'object', properties: { a: { $id: 'x', type: 'string' }, b: { $id: 'y', type: 'integer' } } },
    { $id: 'root', type: 'object', properties: { a: { $id: 'root', type: 'string' } } },
    { $id: '#root', type: 'object', properties: { a: { $id: '#root', type: 'string' } } },
    { type: 'object', examples: [{ $id: 'x' }], properties: { a: { $id: 'x', type: 'string' } } },
    { type: 'object', properties: { a: { type: 'object', default: { $id: 'x' } }, b: { $id: 'x', type: 'string' } } },
    { type: 'object', properties: { a: { const: { $id: 'x', type: 'integer' } }, b: { $id: 'x', type: 'string' } } },
    { type: 'array', items: [{ $id: 'x', type: 'string' }, { $id: 'x', type: 'integer' }] },
    { type: 'object', examples: [{ $id: 'x' }, { $id: 'x', a: 1 }] },
    { type: 'object', properties: { a: { enum: [{ $id: '#x' }, { $id: '#x', a: 1 }] } } },
    { type: 'object', properties: { a: { $id: 'x', type: 'string' }, b: S } }
  ]

  t.plan(schemas.length)
  for (const schema of schemas) {
    let expected = null
    try {
      new RefResolver().addSchema(clone(schema), schema.$id || '__root')
    } catch (err) {
      expected = err.message
    }
    let actual = null
    try {
      build(clone(schema))
    } catch (err) {
      // an anchor error names the root schema by its generated id
      actual = err.message.replace(/__fjs_root_\d+/, '__root')
    }
    t.assert.equal(actual, expected, JSON.stringify(schema))
  }
})

test('ref internal - a shared definition with a $ref that cannot be merged takes a merged id per $ref', (t) => {
  t.plan(1)
  // Each try to merge `bad` takes a merged schema id, also when it fails, and
  // the ids taken show in the generated code of later merges: walking `bad`
  // once for both $refs must not take fewer ids than walking it per $ref.
  const options = {
    mode: 'standalone',
    schema: {
      ext: {
        $id: 'ext',
        definitions: {
          str: { type: 'string' },
          bad: { type: 'object', properties: { v: { $ref: 'ext#/definitions/str', type: 'integer' } } }
        }
      }
    }
  }
  // The id of a merge built right after: the ids taken in between
  const nextMergedId = () => {
    const code = build({ definitions: { a: { type: 'object' } }, $ref: '#/definitions/a', properties: { b: { type: 'string' } } }, { mode: 'standalone' })
    return Number(code.match(/__fjs_merged_(\d+)/)[1])
  }
  const before = nextMergedId()
  build({ type: 'object', properties: { p: { $ref: 'ext#/definitions/bad' }, q: { $ref: 'ext#/definitions/bad' } } }, options)
  // the count taken when the definition was walked again for every $ref
  t.assert.equal(nextMergedId() - before, 6)
})
