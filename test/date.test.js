'use strict'

const { test } = require('node:test')
const validator = require('./utils/validator')
const build = require('..')
const Serializer = require('../lib/serializer')

process.env.TZ = 'UTC'

test('render a date in a string as JSON', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string'
  }
  const toStringify = new Date(1674263005800)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, JSON.stringify(toStringify))
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('render a date in a string when format is date-format as ISOString', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date-time'
  }
  const toStringify = new Date(1674263005800)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, JSON.stringify(toStringify))
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('render a nullable date in a string when format is date-format as ISOString', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date-time',
    nullable: true
  }
  const toStringify = new Date(1674263005800)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, JSON.stringify(toStringify))
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('render a date in a string when format is date as YYYY-MM-DD', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date'
  }
  const toStringify = new Date(1674263005800)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, '"2023-01-21"')
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('render a nullable date in a string when format is date as YYYY-MM-DD', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date',
    nullable: true
  }
  const toStringify = new Date(1674263005800)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, '"2023-01-21"')
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('verify padding for rendered date in a string when format is date', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date'
  }
  const toStringify = new Date(2020, 0, 1, 0, 0, 0, 0)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, '"2020-01-01"')
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('render a date in a string when format is time as kk:mm:ss', (t) => {
  t.plan(3)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'time'
  }
  const toStringify = new Date(1674263005800)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  validate(JSON.parse(output))
  t.assert.equal(validate.errors, null)

  t.assert.equal(output, '"01:03:25"')
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('render a nullable date in a string when format is time as kk:mm:ss', (t) => {
  t.plan(3)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'time',
    nullable: true
  }
  const toStringify = new Date(1674263005800)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  validate(JSON.parse(output))
  t.assert.equal(validate.errors, null)

  t.assert.equal(output, '"01:03:25"')
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('render a midnight time', (t) => {
  t.plan(3)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'time'
  }
  const midnight = new Date(new Date(1674263005800).setHours(24))

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(midnight)

  validate(JSON.parse(output))
  t.assert.equal(validate.errors, null)

  t.assert.equal(output, '"00:03:25"')
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('verify padding for rendered date in a string when format is time', (t) => {
  t.plan(3)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'time'
  }
  const toStringify = new Date(2020, 0, 1, 1, 1, 1, 1)

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  validate(JSON.parse(output))
  t.assert.equal(validate.errors, null)

  t.assert.equal(output, '"01:01:01"')
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('render a time in a string when the year needs the ISO 8601 expanded notation', (t) => {
  t.plan(3)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'time'
  }
  const stringify = build(schema)

  // Years outside 0-9999 render as '+275760-09-12T23:59:59.999Z', which is
  // longer than the 24 character form the time used to be sliced out of.
  t.assert.equal(stringify(new Date(8640000000000000 - 1)), '"23:59:59"')
  t.assert.equal(stringify(new Date(8640000000000000)), '"00:00:00"')
  t.assert.equal(stringify(new Date(-8640000000000000)), '"00:00:00"')
})

// Builds a UTC date with an arbitrary year; the Date constructor maps years
// 0-99 to 1900-1999, so the year is set explicitly afterwards.
function dateWithYear (year, month = 0, day = 1, hours = 0, minutes = 0, seconds = 0, ms = 0) {
  const date = new Date(Date.UTC(2000, month, day, hours, minutes, seconds, ms))
  date.setUTCFullYear(year)
  return date
}

test('verify year and millisecond padding when format is date-time', (t) => {
  t.plan(5)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date-time'
  }
  const stringify = build(schema)

  t.assert.equal(stringify(dateWithYear(0)), '"0000-01-01T00:00:00.000Z"')
  t.assert.equal(stringify(dateWithYear(1, 1, 3, 4, 5, 6, 7)), '"0001-02-03T04:05:06.007Z"')
  t.assert.equal(stringify(dateWithYear(99, 11, 31, 23, 59, 59, 99)), '"0099-12-31T23:59:59.099Z"')
  t.assert.equal(stringify(dateWithYear(999, 5, 15, 12, 0, 0, 0)), '"0999-06-15T12:00:00.000Z"')
  t.assert.equal(stringify(dateWithYear(9999, 11, 31, 23, 59, 59, 999)), '"9999-12-31T23:59:59.999Z"')
})

test('verify year padding when format is date', (t) => {
  t.plan(4)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date'
  }
  const stringify = build(schema)

  t.assert.equal(stringify(dateWithYear(0)), '"0000-01-01"')
  t.assert.equal(stringify(dateWithYear(1, 1, 3)), '"0001-02-03"')
  t.assert.equal(stringify(dateWithYear(99, 11, 31)), '"0099-12-31"')
  t.assert.equal(stringify(dateWithYear(999, 5, 15)), '"0999-06-15"')
})

test('render a date-time in a string when the year needs the ISO 8601 expanded notation', (t) => {
  t.plan(4)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date-time'
  }
  const stringify = build(schema)

  // Years outside 0-9999 keep the '+YYYYYY' / '-YYYYYY' form of toISOString()
  t.assert.equal(stringify(dateWithYear(-1)), '"-000001-01-01T00:00:00.000Z"')
  t.assert.equal(stringify(dateWithYear(10000)), '"+010000-01-01T00:00:00.000Z"')
  t.assert.equal(stringify(new Date(8640000000000000)), '"+275760-09-13T00:00:00.000Z"')
  t.assert.equal(stringify(new Date(-8640000000000000)), '"-271821-04-20T00:00:00.000Z"')
})

test('render a date in a string when the year needs the ISO 8601 expanded notation', (t) => {
  t.plan(4)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date'
  }
  const stringify = build(schema)

  // Years outside 0-9999 keep the pre-existing toISOString().slice(0, 10) output
  for (const date of [dateWithYear(-1), dateWithYear(10000), new Date(8640000000000000), new Date(-8640000000000000)]) {
    t.assert.equal(stringify(date), JSON.stringify(date.toISOString().slice(0, 10)))
  }
})

test('throw a RangeError for an invalid Date when format is date-time, date or time', (t) => {
  t.plan(3)

  for (const format of ['date-time', 'date', 'time']) {
    const stringify = build({
      title: 'a date in a string',
      type: 'string',
      format
    })
    t.assert.throws(() => stringify(new Date(NaN)), RangeError)
  }
})

test('render date-time, date and time like toISOString() and the local getters in several time zones', (t) => {
  // The expected strings come from toISOString() and the padded local getters,
  // the same as the serializer used to build them with concatenation.
  const pad = (value, length) => String(value).padStart(length, '0')
  const expected = {
    'date-time': (date) => date.toISOString(),
    date: (date) => {
      const year = date.getFullYear()
      if (!(year >= 0 && year <= 9999)) {
        return new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().slice(0, 10)
      }
      return pad(year, 4) + '-' + pad(date.getMonth() + 1, 2) + '-' + pad(date.getDate(), 2)
    },
    time: (date) => {
      date.toISOString() // throws a RangeError for an invalid Date
      return pad(date.getHours(), 2) + ':' + pad(date.getMinutes(), 2) + ':' + pad(date.getSeconds(), 2)
    }
  }
  const outcome = (fn) => {
    try {
      return fn()
    } catch (err) {
      return err.constructor.name
    }
  }
  const utcDates = [
    dateWithYear(0),
    dateWithYear(0).getTime() - 1,
    dateWithYear(1, 1, 3, 4, 5, 6, 7),
    dateWithYear(99, 11, 31, 23, 59, 59, 99),
    dateWithYear(100),
    dateWithYear(999, 11, 31, 23, 59, 59, 999),
    dateWithYear(1000),
    Date.UTC(1900, 1, 28, 23, 59, 59, 999),
    Date.UTC(1969, 11, 31, 23, 59, 59, 999),
    0,
    Date.UTC(2000, 1, 29, 12, 30, 45, 100),
    Date.UTC(2024, 11, 31, 23, 59, 59, 999),
    Date.UTC(2025, 0, 1),
    dateWithYear(9999, 11, 31, 23, 59, 59, 999),
    dateWithYear(10000),
    8640000000000000,
    -8640000000000000,
    NaN
  ]
  // Spread over the years -1 to 10000, with every millisecond digit
  for (let i = 0; i < 300; i++) {
    utcDates.push(-62198755200000 + i * 1053597418369)
  }
  const zones = ['UTC', 'Australia/Lord_Howe', 'Asia/Tashkent', 'America/St_Johns']
  const schemas = []
  for (const format of ['date-time', 'date', 'time']) {
    const schema = { type: 'string', format }
    schemas.push([format, (s) => s, schema])
    schemas.push([format, (s) => '{"v":' + s + '}', { type: 'object', properties: { v: schema }, required: ['v'] }])
    schemas.push([format, (s) => '[' + s + ']', { type: 'array', items: schema }])
  }
  const inputs = utcDates.length + 4 + 2
  t.plan(zones.length * 2 * schemas.length * inputs)

  try {
    for (const zone of zones) {
      process.env.TZ = zone
      const dates = []
      for (const time of utcDates) {
        dates.push(new Date(time))
      }
      // The first and the last millisecond of a local day and year
      dates.push(new Date(2024, 0, 1), new Date(2023, 11, 31, 23, 59, 59, 999), new Date(1900, 0, 1), new Date(1923, 5, 15, 23, 59, 59, 999))
      for (const objectMechanism of ['native', 'default']) {
        for (const [format, wrap, schema] of schemas) {
          const stringify = build(schema, { objectMechanism })
          const value = (input) => schema.type === 'object' ? { v: input } : schema.type === 'array' ? [input] : input
          for (const date of dates) {
            t.assert.equal(
              outcome(() => stringify(value(date))),
              outcome(() => wrap(JSON.stringify(expected[format](date)))),
              `${zone} ${objectMechanism} ${JSON.stringify(schema)} ${date.getTime()}`
            )
          }
          for (const string of ['2023-01-21T01:03:25.800Z', 'a "quoted" \\ string']) {
            t.assert.equal(stringify(value(string)), wrap(JSON.stringify(string)))
          }
        }
      }
    }
  } finally {
    process.env.TZ = 'UTC'
  }
})

test('render a Date in a string without format as toISOString() for all years', (t) => {
  const dates = [
    new Date(1674263005800),
    dateWithYear(0),
    dateWithYear(1, 1, 3, 4, 5, 6, 7),
    dateWithYear(999, 5, 15, 23, 59, 59, 50),
    dateWithYear(9999, 11, 31, 23, 59, 59, 999),
    dateWithYear(-1),
    dateWithYear(10000),
    new Date(8640000000000000),
    new Date(-8640000000000000)
  ]
  const schemas = [
    { type: 'string' },
    { type: 'string', nullable: true },
    { type: ['string', 'null'] },
    { anyOf: [{ type: 'string' }, { type: 'null' }] }
  ]
  t.plan(schemas.length * (dates.length + 1))

  for (const schema of schemas) {
    const stringify = build(schema)
    for (const date of dates) {
      t.assert.equal(stringify(date), JSON.stringify(date.toISOString()))
    }
    t.assert.throws(() => stringify(new Date(NaN)), RangeError)
  }
})

test('render a Date subclass in a string without format like format date-time', (t) => {
  t.plan(2)

  class CustomDate extends Date {
    toISOString () { return 'custom' }
  }
  const date = new CustomDate(1674263005800)

  // A toISOString() override is not called, the same as for format: 'date-time'
  t.assert.equal(build({ type: 'string' })(date), '"2023-01-21T01:03:25.800Z"')
  t.assert.equal(build({ type: 'string', format: 'date-time' })(date), '"2023-01-21T01:03:25.800Z"')
})

test('render Dates in a long string array without format as toISOString()', (t) => {
  t.plan(2)

  const stringify = build({ type: 'array', items: { type: 'string' } })
  const dates = Array.from({ length: 200 }, (_, i) => dateWithYear(i * 61 - 1, i % 12, 1 + i % 28, i % 24, i % 60, i % 60, i))
  dates.unshift('first')

  t.assert.equal(stringify(dates), JSON.stringify(dates.map((v) => v instanceof Date ? v.toISOString() : v)))
  t.assert.throws(() => stringify(['first', ...dates.slice(1), new Date(NaN)]), RangeError)
})

test('render a nested object in a string when type is date-format as ISOString', (t) => {
  t.plan(2)

  const schema = {
    title: 'an object in a string',
    type: 'object',
    properties: {
      date: {
        type: 'string',
        format: 'date-time'
      }
    }
  }
  const toStringify = { date: new Date(1674263005800) }

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, JSON.stringify(toStringify))
  t.assert.ok(validate(JSON.parse(output)), 'valid schema')
})

test('serializing null value', async t => {
  const input = { updatedAt: null }

  function createSchema (properties) {
    return {
      title: 'an object in a string',
      type: 'object',
      properties
    }
  }

  function serialize (schema, input) {
    const validate = validator(schema)
    const stringify = build(schema)
    const output = stringify(input)

    return {
      validate,
      output
    }
  }

  t.plan(3)

  await t.test('type::string', async t => {
    t.plan(3)

    await t.test('format::date-time', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: 'string',
          format: 'date-time'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":""}')
      t.assert.equal(validate(JSON.parse(output)), false, 'an empty string is not a date-time format')
    })

    await t.test('format::date', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: 'string',
          format: 'date'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":""}')
      t.assert.equal(validate(JSON.parse(output)), false, 'an empty string is not a date format')
    })

    await t.test('format::time', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: 'string',
          format: 'time'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":""}')
      t.assert.equal(validate(JSON.parse(output)), false, 'an empty string is not a time format')
    })
  })

  await t.test('type::array', async t => {
    t.plan(6)

    await t.test('format::date-time', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: ['string'],
          format: 'date-time'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":""}')
      t.assert.equal(validate(JSON.parse(output)), false, 'an empty string is not a date-time format')
    })

    await t.test('format::date', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: ['string'],
          format: 'date'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":""}')
      t.assert.equal(validate(JSON.parse(output)), false, 'an empty string is not a date format')
    })

    await t.test('format::date', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: ['string'],
          format: 'date'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":""}')
      t.assert.equal(validate(JSON.parse(output)), false, 'an empty string is not a date format')
    })

    await t.test('format::time, Date object', t => {
      t.plan(1)

      const schema = {
        oneOf: [
          {
            type: 'object',
            properties: {
              updatedAt: {
                type: ['string', 'number'],
                format: 'time'
              }
            }
          }
        ]
      }

      const date = new Date(1674263005800)
      const input = { updatedAt: date }
      const { output } = serialize(schema, input)

      t.assert.equal(output, JSON.stringify({ updatedAt: '01:03:25' }))
    })

    await t.test('format::time, Date object', t => {
      t.plan(1)

      const schema = {
        oneOf: [
          {
            type: ['string', 'number'],
            format: 'time'
          }
        ]
      }

      const date = new Date(1674263005800)
      const { output } = serialize(schema, date)

      t.assert.equal(output, '"01:03:25"')
    })

    await t.test('format::time, Date object', t => {
      t.plan(1)

      const schema = {
        oneOf: [
          {
            type: ['string', 'number'],
            format: 'time'
          }
        ]
      }

      const { output } = serialize(schema, 42)

      t.assert.equal(output, JSON.stringify(42))
    })
  })

  await t.test('type::array::nullable', async t => {
    t.plan(3)

    await t.test('format::date-time', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: ['string', 'null'],
          format: 'date-time'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":null}')
      t.assert.ok(validate(JSON.parse(output)), 'valid schema')
    })

    await t.test('format::date', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: ['string', 'null'],
          format: 'date'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":null}')
      t.assert.ok(validate(JSON.parse(output)), 'valid schema')
    })

    await t.test('format::time', t => {
      t.plan(2)

      const prop = {
        updatedAt: {
          type: ['string', 'null'],
          format: 'time'
        }
      }

      const {
        output,
        validate
      } = serialize(createSchema(prop), input)

      t.assert.equal(output, '{"updatedAt":null}')
      t.assert.ok(validate(JSON.parse(output)), 'valid schema')
    })
  })
})

test('Validate Date object as string type', (t) => {
  t.plan(1)

  const schema = {
    oneOf: [
      { type: 'string' }
    ]
  }
  const toStringify = new Date(1674263005800)

  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, JSON.stringify(toStringify))
})

test('nullable date', (t) => {
  t.plan(1)

  const schema = {
    anyOf: [
      {
        format: 'date',
        type: 'string',
        nullable: true
      }
    ]
  }

  const stringify = build(schema)

  const data = new Date(1674263005800)
  const result = stringify(data)

  t.assert.equal(result, '"2023-01-21"')
})

test('non-date format should not affect data serialization (issue #491)', (t) => {
  t.plan(1)

  const schema = {
    type: 'object',
    properties: {
      hello: {
        type: 'string',
        format: 'int64',
        pattern: '^[0-9]*$'
      }
    }
  }

  const stringify = build(schema)
  const data = { hello: 123n }
  t.assert.equal(stringify(data), '{"hello":"123"}')
})

test('should serialize also an invalid string value, even if it is not a valid date', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date-time',
    nullable: true
  }
  const toStringify = 'invalid'

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, JSON.stringify(toStringify))
  t.assert.equal(validate(JSON.parse(output)), false, 'valid schema')
})

test('should throw an error if value can not be transformed to date-time', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date-time',
    nullable: true
  }
  const toStringify = true

  const validate = validator(schema)
  const stringify = build(schema)

  t.assert.throws(() => stringify(toStringify), new Error('The value "true" cannot be converted to a date-time.'))
  t.assert.equal(validate(toStringify), false)
})

test('should throw an error if value can not be transformed to date', (t) => {
  t.plan(2)

  const schema = {
    title: 'a date in a string',
    type: 'string',
    format: 'date',
    nullable: true
  }
  const toStringify = true

  const validate = validator(schema)
  const stringify = build(schema)

  t.assert.throws(() => stringify(toStringify), new Error('The value "true" cannot be converted to a date.'))
  t.assert.equal(validate(toStringify), false)
})

test('should throw an error if value can not be transformed to time', (t) => {
  t.plan(2)

  const schema = {
    title: 'a time in a string',
    type: 'string',
    format: 'time',
    nullable: true
  }
  const toStringify = true

  const validate = validator(schema)
  const stringify = build(schema)

  t.assert.throws(() => stringify(toStringify), new Error('The value "true" cannot be converted to a time.'))
  t.assert.equal(validate(toStringify), false)
})

test('should serialize also an invalid string value, even if it is not a valid time', (t) => {
  t.plan(2)

  const schema = {
    title: 'a time in a string',
    type: 'string',
    format: 'time',
    nullable: true
  }
  const toStringify = 'invalid'

  const validate = validator(schema)
  const stringify = build(schema)
  const output = stringify(toStringify)

  t.assert.equal(output, JSON.stringify(toStringify))
  t.assert.equal(validate(JSON.parse(output)), false, 'valid schema')
})

test('should escape strings that are not valid dates', (t) => {
  const formats = ['date-time', 'date', 'time']
  const values = [
    '2026-01-01T00:00:00Z","admin":true,"x":"',
    'back\\slash',
    'new\nline',
    'lone \ud800 surrogate'
  ]

  t.plan(formats.length * values.length * 2)

  for (const format of formats) {
    const stringify = build({
      type: 'object',
      properties: {
        ts: { type: 'string', format }
      }
    })

    for (const value of values) {
      const output = stringify({ ts: value })
      t.assert.equal(output, `{"ts":${JSON.stringify(value)}}`)
      t.assert.deepStrictEqual(JSON.parse(output), { ts: value })
    }
  }
})

test('date-time serialization matches toISOString() and the getUTC*() methods', (t) => {
  const serializer = new Serializer()
  const check = (date, expected, message) => {
    t.assert.equal(serializer.asDateTime(date), `"${expected}"`, message)
    t.assert.equal(serializer.asDateTimeValue(date), expected, message)
  }

  // both sides of every month end, of the years around the leap year rules and
  // of the range written with a four-digit year
  for (const year of [-1, 0, 1, 4, 99, 100, 400, 1600, 1899, 1900, 1969, 1970, 2000, 2023, 2024, 2100, 9999, 10000]) {
    for (let month = 0; month < 12; month++) {
      const start = new Date(0).setUTCFullYear(year, month, 1)
      for (const time of [start - 1, start, start + 45296789]) {
        const date = new Date(time)
        check(date, date.toISOString())
      }
    }
  }

  // an overridden method is called, wherever it comes from
  const iso = '2023-11-21T01:03:25.800Z'
  const fields = {
    getUTCFullYear: '0007-11-21T01:03:25.800Z',
    getUTCMonth: '2023-08-21T01:03:25.800Z',
    getUTCDate: '2023-11-07T01:03:25.800Z',
    getUTCHours: '2023-11-21T07:03:25.800Z',
    getUTCMinutes: '2023-11-21T01:07:25.800Z',
    getUTCSeconds: '2023-11-21T01:03:07.800Z',
    getUTCMilliseconds: '2023-11-21T01:03:25.007Z'
  }
  for (const [method, expected] of Object.entries(fields)) {
    const own = new Date(iso)
    own[method] = () => 7
    check(own, expected, `own ${method}`)

    class CustomDate extends Date {}
    CustomDate.prototype[method] = () => 7
    check(new CustomDate(iso), expected, `inherited ${method}`)
  }

  // a Proxy has no time value: it works only if its methods are bound to the Date
  const reads = []
  const bound = new Proxy(new Date(iso), {
    get (target, key) {
      reads.push(key)
      return target[key].bind(target)
    }
  })
  check(bound, iso)
  t.assert.deepStrictEqual(reads.sort(), Object.keys(fields).concat(Object.keys(fields)).sort())
  for (const notADate of [new Proxy(new Date(iso), {}), Object.create(Date.prototype)]) {
    t.assert.throws(() => serializer.asDateTime(notADate), TypeError)
    t.assert.throws(() => serializer.asDateTimeValue(notADate), TypeError)
  }
  t.assert.throws(() => serializer.asDateTime(new Date(NaN)), RangeError)
  t.assert.throws(() => serializer.asDateTimeValue(new Date(NaN)), RangeError)
})

test('date-time reads custom UTC accessors once in method order', (t) => {
  const serializer = new Serializer()
  for (const method of ['asDateTime', 'asDateTimeValue']) {
    let reads = 0
    const date = Object.defineProperty(new Date(0), 'getUTCHours', {
      get () {
        reads++
        return () => reads
      }
    })
    t.assert.match(serializer[method](date), /T01:00:00/)
    t.assert.equal(reads, 1)
    Object.defineProperty(date, 'getUTCMonth', {
      get () {
        this.setUTCMonth(2)
        return Date.prototype.getUTCMonth
      }
    })
    t.assert.match(serializer[method](date), /1970-03-01/)
    date.getUTCFullYear = null
    t.assert.throws(() => serializer[method](date), /date.getUTCFullYear is not a function/)
  }
})
