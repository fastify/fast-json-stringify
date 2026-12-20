'use strict'

// eslint-disable-next-line
const STR_ESCAPE = /[\u0000-\u001f\u0022\u005c\ud800-\udfff]/

const { HAS_FAST_JSON_STRINGIFY } = require('./v8')

// Since V8 13.8 the native JSON.stringify escapes a string faster than the
// character loop below once the string has a few characters: on V8 14.6 the
// loop still wins by 6-46% under 8 characters (call overhead), the native call
// wins from 8 on (+48% on 12 characters, +120% on 30 with escapes, +59% on
// 200, measured with the output flattened as a socket write would). Keep the
// loop for older runtimes. Array lookup rather than a condition so that both
// functions are coverable on every runtime (the test suite calls both directly).
const NATIVE_STRING_ESCAPE_MIN_LENGTH = 8
// Bun already handles short prefixes efficiently in JSON.stringify.
const STRING_PREFIX_LIMIT = 8 * Number(!process.versions.bun)

function escapeStringNative (str) {
  return str.length < NATIVE_STRING_ESCAPE_MIN_LENGTH ? escapeStringLoop(str) : JSON.stringify(str)
}

// Char codes of the two digits of 0 ... 99
const TENS_DIGIT = new Array(100)
const ONES_DIGIT = new Array(100)
for (let i = 0; i < 100; i++) {
  TENS_DIGIT[i] = 48 + ((i / 10) | 0)
  ONES_DIGIT[i] = 48 + i % 10
}

// Quoted ISO 8601 date-time of a Date, the same string as Date.prototype.toISOString().
// One String.fromCharCode() call returns a flat string instead of a rope.
function asDateTimeString (date) {
  const year = date.getUTCFullYear()
  // also true for an invalid Date, whose toISOString() throws
  if (!(year >= 0 && year <= 9999)) return '"' + date.toISOString() + '"'
  const ms = date.getUTCMilliseconds()
  const month = date.getUTCMonth() + 1
  const day = date.getUTCDate()
  const hours = date.getUTCHours()
  const minutes = date.getUTCMinutes()
  const seconds = date.getUTCSeconds()
  const century = (year / 100) | 0
  const yearOfCentury = year - century * 100
  const centiseconds = (ms / 10) | 0
  return String.fromCharCode(
    34,
    TENS_DIGIT[century], ONES_DIGIT[century], TENS_DIGIT[yearOfCentury], ONES_DIGIT[yearOfCentury],
    45, TENS_DIGIT[month], ONES_DIGIT[month],
    45, TENS_DIGIT[day], ONES_DIGIT[day],
    84, TENS_DIGIT[hours], ONES_DIGIT[hours],
    58, TENS_DIGIT[minutes], ONES_DIGIT[minutes],
    58, TENS_DIGIT[seconds], ONES_DIGIT[seconds],
    46, TENS_DIGIT[centiseconds], ONES_DIGIT[centiseconds], 48 + ms - centiseconds * 10,
    90, 34
  )
}

function escapeStringLoop (str) {
  const len = str.length
  if (len === 0) {
    return '""'
  } else if (len < 42) {
    // magically escape strings for json
    // relying on their charCodeAt
    // everything below 32 needs JSON.stringify()
    // every string that contain surrogate needs JSON.stringify()
    // 34 and 92 happens all the time, so we
    // have a fast case for them
    let result = ''
    let last = -1
    let point = 255
    for (let i = 0; i < len; i++) {
      point = str.charCodeAt(i)
      if (
        point === 0x22 || // '"'
        point === 0x5c // '\'
      ) {
        last === -1 && (last = 0)
        result += str.slice(last, i) + '\\'
        last = i
      } else if (point < 32 || (point >= 0xD800 && point <= 0xDFFF)) {
        // The current character is non-printable characters or a surrogate.
        return JSON.stringify(str)
      }
    }
    return (last === -1 && ('"' + str + '"')) || ('"' + result + str.slice(last) + '"')
  } else if (len < 5000 && STR_ESCAPE.test(str) === false) {
    // Only use the regular expression for shorter input. The overhead is otherwise too much.
    return '"' + str + '"'
  } else {
    return JSON.stringify(str)
  }
}

// Same checks as escapeStringLoop, but returns the content of the JSON string
// without the two quotes: a string with nothing to escape is returned as it is,
// with no allocation. The caller writes the quotes as part of the fixed text
// around the value.
function escapeStringBody (str) {
  const len = str.length
  if (len < 42) {
    let result = ''
    let last = -1
    let point = 255
    for (let i = 0; i < len; i++) {
      point = str.charCodeAt(i)
      if (
        point === 0x22 || // '"'
        point === 0x5c // '\'
      ) {
        last === -1 && (last = 0)
        result += str.slice(last, i) + '\\'
        last = i
      } else if (point < 32 || (point >= 0xD800 && point <= 0xDFFF)) {
        return JSON.stringify(str).slice(1, -1)
      }
    }
    return last === -1 ? str : result + str.slice(last)
  } else if (len < 5000 && STR_ESCAPE.test(str) === false) {
    return str
  } else {
    return JSON.stringify(str).slice(1, -1)
  }
}

const asString = [escapeStringLoop, escapeStringNative][Number(HAS_FAST_JSON_STRINGIFY)]

// Templates for the short array paths. Every index is an own data property,
// so storing into a slice never reaches a prototype accessor. concat() defines
// the indexes, where push() would call an indexed setter on Array.prototype.
const COPY_TEMPLATE_LENGTH = 512
const COPY_TEMPLATES = { integer: [0], boolean: [false] }
while (COPY_TEMPLATES.integer.length < COPY_TEMPLATE_LENGTH) {
  COPY_TEMPLATES.integer = COPY_TEMPLATES.integer.concat(COPY_TEMPLATES.integer)
  COPY_TEMPLATES.boolean = COPY_TEMPLATES.boolean.concat(COPY_TEMPLATES.boolean)
}

module.exports = class Serializer {
  static escapeStringLoop = escapeStringLoop
  static escapeStringNative = escapeStringNative
  static escapeStringBody = escapeStringBody
  static COPY_TEMPLATE_LENGTH = COPY_TEMPLATE_LENGTH

  constructor (options) {
    switch (options && options.rounding) {
      case 'floor':
        this.parseInteger = Math.floor
        break
      case 'ceil':
        this.parseInteger = Math.ceil
        break
      case 'round':
        this.parseInteger = Math.round
        break
      case 'trunc':
      default:
        this.parseInteger = Math.trunc
        break
    }
    this._options = options
    this.copyTemplates = COPY_TEMPLATES
  }

  asInteger (i) {
    if (Number.isInteger(i)) {
      return '' + i
    } else if (typeof i === 'bigint') {
      return i.toString()
    }
    if (i == null) {
      return '0'
    }
    /* eslint no-undef: "off" */
    const integer = this.parseInteger(i)
    // check if number is Infinity or NaN
    // eslint-disable-next-line no-self-compare
    if (integer === Infinity || integer === -Infinity || integer !== integer) {
      throw new Error(`The value "${i}" cannot be converted to an integer.`)
    }
    return '' + integer
  }

  asNumber (i) {
    if (i == null) {
      return '0'
    }
    // fast cast to number
    const num = Number(i)
    // check if number is NaN
    // eslint-disable-next-line no-self-compare
    if (num !== num) {
      throw new Error(`The value "${i}" cannot be converted to a number.`)
    } else if (num === Infinity || num === -Infinity) {
      return 'null'
    } else {
      return '' + num
    }
  }

  asBoolean (bool) {
    return bool && 'true' || 'false' // eslint-disable-line
  }

  asDateTime (date) {
    if (date == null) return '""'
    if (date instanceof Date) {
      return asDateTimeString(date)
    }
    if (typeof date === 'string') {
      return asString(date)
    }
    throw new Error(`The value "${date}" cannot be converted to a date-time.`)
  }

  asDate (date) {
    if (date == null) return '""'
    if (date instanceof Date) {
      const year = date.getFullYear()
      // also true for an invalid Date; let toISOString() raise as before
      if (!(year >= 0 && year <= 9999)) {
        return '"' + new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().slice(0, 10) + '"'
      }
      const century = (year / 100) | 0
      const yearOfCentury = year - century * 100
      const month = date.getMonth() + 1
      const day = date.getDate()
      return String.fromCharCode(
        34,
        TENS_DIGIT[century], ONES_DIGIT[century], TENS_DIGIT[yearOfCentury], ONES_DIGIT[yearOfCentury],
        45, TENS_DIGIT[month], ONES_DIGIT[month],
        45, TENS_DIGIT[day], ONES_DIGIT[day],
        34
      )
    }
    if (typeof date === 'string') {
      return asString(date)
    }
    throw new Error(`The value "${date}" cannot be converted to a date.`)
  }

  asTime (date) {
    if (date == null) return '""'
    if (date instanceof Date) {
      const hours = date.getHours()
      const hoursTens = TENS_DIGIT[hours]
      // undefined only for an invalid Date; let toISOString() raise as before
      if (hoursTens === undefined) {
        return '"' + new Date(date.getTime() - (date.getTimezoneOffset() * 60000)).toISOString().slice(11, 19) + '"'
      }
      const minutes = date.getMinutes()
      const seconds = date.getSeconds()
      return String.fromCharCode(
        34,
        hoursTens, ONES_DIGIT[hours],
        58, TENS_DIGIT[minutes], ONES_DIGIT[minutes],
        58, TENS_DIGIT[seconds], ONES_DIGIT[seconds],
        34
      )
    }
    if (typeof date === 'string') {
      return asString(date)
    }
    throw new Error(`The value "${date}" cannot be converted to a time.`)
  }

  // The ISO 8601 date-time of a Date, without quotes: the same string as
  // Date.prototype.toISOString(), for the objectMechanism 'native' scratch.
  // It is built with a single String.fromCharCode() call so that it is a flat
  // string: the native JSON.stringify is much slower on a string made by
  // concatenation, which is what asDateTime() returns.
  asDateTimeValue (date) {
    const year = date.getUTCFullYear()
    // also true for an invalid Date, whose toISOString() throws
    if (!(year >= 0 && year <= 9999)) return date.toISOString()
    const month = date.getUTCMonth() + 1
    const day = date.getUTCDate()
    const hours = date.getUTCHours()
    const minutes = date.getUTCMinutes()
    const seconds = date.getUTCSeconds()
    const ms = date.getUTCMilliseconds()
    return String.fromCharCode(
      48 + (year / 1000 | 0), 48 + (year / 100 | 0) % 10, 48 + (year / 10 | 0) % 10, 48 + year % 10,
      45, 48 + (month / 10 | 0), 48 + month % 10,
      45, 48 + (day / 10 | 0), 48 + day % 10,
      84, 48 + (hours / 10 | 0), 48 + hours % 10,
      58, 48 + (minutes / 10 | 0), 48 + minutes % 10,
      58, 48 + (seconds / 10 | 0), 48 + seconds % 10,
      46, 48 + (ms / 100 | 0), 48 + (ms / 10 | 0) % 10, 48 + ms % 10,
      90
    )
  }

  asString (str) {
    return asString(str)
  }

  asStringBody (str) {
    return escapeStringBody(str)
  }

  asUnsafeString (str) {
    return '"' + str + '"'
  }

  // Copy primitive strings once, ignoring array/prototype toJSON hooks. On a
  // miss, serialize the captured prefix and coerce the remaining items in order,
  // matching buildSingleTypeSerializer without rereading getters.
  asPlainStringArray (arr, len = arr.length) {
    const copy = new Array(len)
    // V8's side-effect-free JSON.stringify fast path (V8 >= 13.8) requires the
    // standard Array.prototype; a null prototype halves its throughput. Only
    // detach the prototype when a toJSON hook would otherwise be called.
    if (Array.prototype.toJSON !== undefined) Object.setPrototypeOf(copy, null)
    for (let i = 0; i < len; i++) {
      const value = arr[i]
      if (typeof value !== 'string') {
        let json = '['
        if (i < STRING_PREFIX_LIMIT) {
          for (let j = 0; j < i; j++) {
            if (j > 0) json += ','
            json += asString(copy[j])
          }
        } else {
          copy.length = i
          json = JSON.stringify(copy).slice(0, -1)
        }
        for (let j = i; j < len; j++) {
          const item = j === i ? value : arr[j]
          if (j > 0) json += ','
          if (typeof item === 'string') {
            json += asString(item)
          } else if (item == null) {
            json += '""'
          } else if (item instanceof Date) {
            json += asDateTimeString(item)
          } else if (item instanceof RegExp) {
            json += asString(item.source)
          } else {
            json += asString(item.toString())
          }
        }
        return json + ']'
      }
      copy[i] = value
    }
    return JSON.stringify(copy)
  }

  getState () {
    return this._options
  }

  static restoreFromState (state) {
    return new Serializer(state)
  }
}
