# fast-json-stringify

[![CI](https://github.com/fastify/fast-json-stringify/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/fastify/fast-json-stringify/actions/workflows/ci.yml)
[![NPM version](https://img.shields.io/npm/v/fast-json-stringify.svg?style=flat)](https://www.npmjs.com/package/fast-json-stringify)
[![neostandard javascript style](https://img.shields.io/badge/code_style-neostandard-brightgreen?style=flat)](https://github.com/neostandard/neostandard)
[![NPM downloads](https://img.shields.io/npm/dm/fast-json-stringify.svg?style=flat)](https://www.npmjs.com/package/fast-json-stringify)
[![Socket Badge](https://badge.socket.dev/npm/package/fast-json-stringify)](https://socket.dev/npm/package/fast-json-stringify)

__fast-json-stringify__ serializes JSON payloads described by a JSON Schema: undeclared properties are stripped, types are coerced and formats applied, so the output is exactly what the schema declares. How fast it is relative to `JSON.stringify()` depends on the Node.js version:

- On Node.js 25+, V8 ships a `JSON.stringify()` fast path that no JavaScript code can beat on plain data. With [`objectMechanism: 'native'`](#objectmechanism), the default since fast-json-stringify v8, the serializer delegates to that fast path while still applying the schema. On Node.js 26 it serializes the plain objects of the benchmark below within 4-10% of a bare `JSON.stringify()`, and 1.3-1.9x faster than the generated code (`objectMechanism: 'default'`).
- On Node.js 24 there is no such fast path, and the same mechanism is used only for the schemas made mostly of strings. On the API responses of the benchmark below it is within 4-6% of `JSON.stringify()` and 1.7-2.7x faster than the generated code (`objectMechanism: 'default'`).
- On both, it is several times faster than `JSON.stringify()` when the input carries `Date` values, and 1.8-2.1x faster when half of its properties are not declared by the schema (the extra columns of an ORM entity, for instance): `JSON.stringify()` serializes them, the schema strips them. See [when to use it](#objectmechanism).

### How it works

fast-json-stringify requires a [JSON Schema Draft 7](https://json-schema.org/specification-links#draft-7) input to generate a fast `stringify` function.

##### Benchmarks

**Node.js 26** (`v26.15.1`, fast-json-stringify 8.0.1), machine `Apple Silicon, macOS`. `fast-json-stringify` without a label is the default of v8, [`objectMechanism: 'native'`](#objectmechanism); `[generated code]` is `objectMechanism: 'default'`, the mechanism of v7. On the array rows `[default]` and `[json-stringify]` are the two values of [`largeArrayMechanism`](#largearrays):

```
AJV creation and first stringify x 7,758,516 ops/sec ±1.25% (7489639 runs sampled)
json-accelerator creation and first stringify x 1,258,692 ops/sec ±3.21% (1222045 runs sampled)
compile-json-stringify creation and first stringify x 741,399 ops/sec ±0.20% (729236 runs sampled)
fast-json-stringify creation and first stringify x 152,950 ops/sec ±3.02% (140012 runs sampled)
JSON.stringify array x 29,847 ops/sec ±2.46% (28789 runs sampled)
fast-json-stringify [default] array x 26,387 ops/sec ±0.17% (26180 runs sampled)
fast-json-stringify [json-stringify] array x 10,597 ops/sec ±0.43% (10412 runs sampled)
json-accelerator array x 9,963 ops/sec ±0.98% (9667 runs sampled)
compile-json-stringify array x 9,848 ops/sec ±2.74% (9431 runs sampled)
AJV array x 9,466 ops/sec ±0.53% (9244 runs sampled)
fast-json-stringify [json-stringify] large array x 1,363 ops/sec ±4.03% (1327 runs sampled)
JSON.stringify large array x 1,357 ops/sec ±2.51% (1325 runs sampled)
fast-json-stringify [default] large array x 1,230 ops/sec ±0.72% (1216 runs sampled)
compile-json-stringify large array x 453 ops/sec ±1.28% (446 runs sampled)
AJV large array x 381 ops/sec ±4.70% (333 runs sampled)
JSON.stringify long string x 63,521 ops/sec ±0.11% (63236 runs sampled)
json-accelerator long string x 63,483 ops/sec ±0.15% (63170 runs sampled)
compile-json-stringify long string x 63,050 ops/sec ±3.11% (61310 runs sampled)
fast-json-stringify long string x 62,980 ops/sec ±2.67% (61484 runs sampled)
AJV long string x 28,521 ops/sec ±0.11% (28423 runs sampled)
compile-json-stringify short string x 24,170,717 ops/sec ±2.15% (26021992 runs sampled)
JSON.stringify short string x 23,792,559 ops/sec ±1.60% (23758059 runs sampled)
fast-json-stringify short string x 23,769,388 ops/sec ±2.88% (23406869 runs sampled)
json-accelerator short string x 23,758,897 ops/sec ±3.17% (23326828 runs sampled)
AJV short string x 15,533,366 ops/sec ±2.19% (13729290 runs sampled)
JSON.stringify obj x 16,091,805 ops/sec ±0.63% (14282402 runs sampled)
fast-json-stringify obj x 14,580,415 ops/sec ±0.60% (13284704 runs sampled)
compile-json-stringify obj x 10,729,865 ops/sec ±3.15% (9990595 runs sampled)
json-accelerator obj x 8,601,657 ops/sec ±3.57% (7988118 runs sampled)
fast-json-stringify [generated code] obj x 7,817,429 ops/sec ±3.84% (7557980 runs sampled)
AJV obj x 7,738,614 ops/sec ±3.39% (7321135 runs sampled)
fast-json-stringify date x 11,297,211 ops/sec ±2.38% (10804747 runs sampled)
json-accelerate date x 10,848,335 ops/sec ±2.55% (10230368 runs sampled)
JSON.stringify date x 1,715,104 ops/sec ±2.87% (1671487 runs sampled)
compile-json-stringify date x 1,710,552 ops/sec ±3.81% (1670042 runs sampled)
JSON.stringify user profile response x 853,418 ops/sec ±2.38% (830450 runs sampled)
fast-json-stringify user profile response x 820,695 ops/sec ±0.07% (817102 runs sampled)
fast-json-stringify [generated code] user profile response x 503,575 ops/sec ±0.10% (500603 runs sampled)
JSON.stringify order response x 119,895 ops/sec ±1.43% (117767 runs sampled)
fast-json-stringify order response x 114,162 ops/sec ±0.17% (113782 runs sampled)
fast-json-stringify [generated code] order response x 85,409 ops/sec ±3.95% (82983 runs sampled)
JSON.stringify paginated products response x 17,081 ops/sec ±0.06% (17065 runs sampled)
fast-json-stringify paginated products response x 16,099 ops/sec ±2.26% (15729 runs sampled)
fast-json-stringify [generated code] paginated products response x 10,659 ops/sec ±0.15% (10624 runs sampled)
```

The three API responses above are plain objects. Two cases where the input is not plain, on a list of 50 objects (same Node.js versions, same machine, fast-json-stringify 8.0.1):

| List of 50 objects | fast-json-stringify against `JSON.stringify` on Node.js 26 | fast-json-stringify against `JSON.stringify` on Node.js 24 |
|---|---|---|
| Each object carries four properties that the schema does not declare, next to the four declared ones | 1.77x faster | 2.11x faster |
| Each object has `Date` values in properties declared as `format: date-time` | 6.61x faster | 5.31x faster |

In the first case `JSON.stringify` also writes the undeclared properties, the schema strips them.

**Node.js 24** (`v24.24.0`, fast-json-stringify 8.0.1), same machine. V8 has no `JSON.stringify` fast path here, and `objectMechanism: 'native'` is used only for the schemas made mostly of strings, such as the three API responses (see [where the projection is used](#objectmechanism)):

```
AJV creation and first stringify x 7,247,581 ops/sec ±1.50% (6966551 runs sampled)
json-accelerator creation and first stringify x 861,656 ops/sec ±7.08% (814087 runs sampled)
compile-json-stringify creation and first stringify x 278,683 ops/sec ±0.14% (277627 runs sampled)
fast-json-stringify creation and first stringify x 75,037 ops/sec ±2.23% (71030 runs sampled)
JSON.stringify array x 14,535 ops/sec ±2.26% (14214 runs sampled)
fast-json-stringify [default] array x 13,637 ops/sec ±0.12% (13606 runs sampled)
AJV array x 9,533 ops/sec ±0.34% (9437 runs sampled)
compile-json-stringify array x 9,308 ops/sec ±3.14% (9028 runs sampled)
fast-json-stringify [json-stringify] array x 9,010 ops/sec ±0.24% (8961 runs sampled)
json-accelerator array x 8,561 ops/sec ±2.56% (8379 runs sampled)
fast-json-stringify [json-stringify] large array x 675 ops/sec ±4.10% (659 runs sampled)
JSON.stringify large array x 671 ops/sec ±4.16% (656 runs sampled)
fast-json-stringify [default] large array x 626 ops/sec ±0.84% (623 runs sampled)
AJV large array x 430 ops/sec ±4.35% (417 runs sampled)
compile-json-stringify large array x 422 ops/sec ±1.57% (414 runs sampled)
fast-json-stringify long string x 51,628 ops/sec ±2.44% (50353 runs sampled)
JSON.stringify long string x 51,618 ops/sec ±0.07% (51506 runs sampled)
compile-json-stringify long string x 51,499 ops/sec ±2.85% (50314 runs sampled)
json-accelerator long string x 51,251 ops/sec ±0.10% (51055 runs sampled)
AJV long string x 25,937 ops/sec ±0.12% (25858 runs sampled)
json-accelerator short string x 23,930,458 ops/sec ±0.19% (24402357 runs sampled)
fast-json-stringify short string x 23,915,621 ops/sec ±0.55% (24251069 runs sampled)
compile-json-stringify short string x 22,985,299 ops/sec ±1.66% (21734826 runs sampled)
JSON.stringify short string x 16,547,610 ops/sec ±0.77% (14678773 runs sampled)
AJV short string x 16,331,959 ops/sec ±2.29% (14317984 runs sampled)
compile-json-stringify obj x 10,229,356 ops/sec ±0.50% (9735434 runs sampled)
AJV obj x 7,590,353 ops/sec ±5.89% (7034109 runs sampled)
json-accelerator obj x 6,999,548 ops/sec ±4.06% (6655972 runs sampled)
JSON.stringify obj x 6,945,499 ops/sec ±0.09% (6764221 runs sampled)
fast-json-stringify [generated code] obj x 6,943,554 ops/sec ±5.01% (6424894 runs sampled)
fast-json-stringify obj x 6,657,393 ops/sec ±3.64% (6373931 runs sampled)
fast-json-stringify date x 10,489,741 ops/sec ±0.64% (9978488 runs sampled)
json-accelerate date x 10,394,566 ops/sec ±0.28% (9926052 runs sampled)
compile-json-stringify date x 1,672,621 ops/sec ±0.10% (1663369 runs sampled)
JSON.stringify date x 1,648,476 ops/sec ±2.17% (1612751 runs sampled)
JSON.stringify user profile response x 701,899 ops/sec ±2.40% (684234 runs sampled)
fast-json-stringify user profile response x 669,158 ops/sec ±0.92% (660404 runs sampled)
fast-json-stringify [generated code] user profile response x 389,877 ops/sec ±3.63% (377963 runs sampled)
JSON.stringify order response x 133,934 ops/sec ±0.11% (133473 runs sampled)
fast-json-stringify order response x 126,255 ops/sec ±0.91% (123731 runs sampled)
fast-json-stringify [generated code] order response x 56,352 ops/sec ±0.15% (56147 runs sampled)
JSON.stringify paginated products response x 17,935 ops/sec ±1.05% (17628 runs sampled)
fast-json-stringify paginated products response x 17,143 ops/sec ±0.09% (17118 runs sampled)
fast-json-stringify [generated code] paginated products response x 6,466 ops/sec ±2.44% (6327 runs sampled)
```

#### Table of contents:
- <a href="#example">`Example`</a>
- <a href="#options">`Options`</a>
- <a href="#api">`API`</a>
 - <a href="#fastJsonStringify">`fastJsonStringify`</a>
 - <a href="#specific">`Specific use cases`</a>
 - <a href="#required">`Required`</a>
 - <a href="#missingFields">`Missing fields`</a>
 - <a href="#patternProperties">`Pattern Properties`</a>
 - <a href="#additionalProperties">`Additional Properties`</a>
 - <a href="#AnyOf-and-OneOf">`AnyOf` and `OneOf`</a>
 - <a href="#ref">`Reuse - $ref`</a>
 - <a href="#long">`Long integers`</a>
 - <a href="#integer">`Integers`</a>
 - <a href="#nonfinite">`Non-finite numbers`</a>
 - <a href="#nullable">`Nullable`</a>
 - <a href="#largearrays">`Large Arrays`</a>
- <a href="#security">`Security Notice`</a>
- <a href="#debug">`Debug Mode`</a>
- <a href="#standalone">`Standalone Mode`</a>
- <a href="#acknowledgments">`Acknowledgments`</a>
- <a href="#license">`License`</a>


<a name="example"></a>
## Example

```js
const fastJson = require('fast-json-stringify')
const stringify = fastJson({
  title: 'Example Schema',
  type: 'object',
  properties: {
    firstName: {
      type: 'string'
    },
    lastName: {
      type: 'string'
    },
    age: {
      description: 'Age in years',
      type: 'integer'
    },
    reg: {
      type: 'string'
    }
  }
})

console.log(stringify({
  firstName: 'Matteo',
  lastName: 'Collina',
  age: 32,
  reg: /"([^"]|\\")*"/
}))
```

<a name="options"></a>
## Options

Optionally, you may provide to `fast-json-stringify` an option object as the second parameter:

```js
const fastJson = require('fast-json-stringify')
const stringify = fastJson(mySchema, {
  schema: { ... },
  ajv: { ... },
  rounding: 'ceil',
  maxDepth: 100
})
```

- `schema`: external schemas references by $ref property. [More details](#ref)
- `ajv`: [ajv v8 instance's settings](https://ajv.js.org/options.html) for those properties that require `ajv`. [More details](#anyof-and-oneof) Schema strictness defaults to `false`; pass `ajv: { strictSchema: true }` to reject unknown schema keywords or `ajv: { strictSchema: 'log' }` to log warnings. This applies only to schema paths compiled by Ajv, not to every schema processed by fast-json-stringify.
- `rounding`: setup how the `integer` types will be rounded when not integers. [More details](#integer)
- `maxDepth`: maximum number of nested schema levels allowed during compilation.
Defaults to `100` and may be set from `0` to `100`. Schemas that exceed this limit
are rejected before compilation.
- `inlineValidators`: when using standalone mode, embed Ajv-generated validator functions in the output instead of compiling schemas at runtime. [More details](#standalone)
- `largeArrayMechanism`: set the mechanism that should be used to handle large
(by default `20000` or more items) arrays. [More details](#largearrays)
- `objectMechanism`: set the mechanism used to serialize objects. `'native'`, the default, projects the input into new schema-shaped objects and delegates to the native `JSON.stringify`, which is much faster on Node.js 25+. `'default'` keeps the generated code that builds the JSON text property by property, which was the default up to v7. [More details](#objectmechanism)
- `compileValidators`: when `true`, the `ajv` validators used by `anyOf`, `oneOf` and `if/then/else` are compiled during `build()` instead of lazily, on the first serialization that reaches them. This makes `build()` slower but removes a potentially large one-off cost
from the first `stringify()` call. Defaults to `false`.


<a name="api"></a>
## API
<a name="fastJsonStringify"></a>
### fastJsonStringify(schema)

Build a `stringify()` function based on [jsonschema draft 7 spec](https://json-schema.org/specification-links#draft-7).

Supported types:

 * `'string'`
 * `'integer'`
 * `'number'`
 * `'array'`
 * `'object'`
 * `'boolean'`
 * `'null'`

And nested ones, too.

<a name="specific"></a>
#### Specific use cases

| Instance | Serialized as                                         |
| -------- | ----------------------------------------------------- |
| `Date`   | `string` in ISO 8601 format (same as `toISOString()`) |
| `RegExp` | `string`                                              |
| `BigInt` | `integer` via `toString`                              |

[JSON Schema built-in formats](https://json-schema.org/draft/2020-12/draft-bhutton-json-schema-validation-00#rfc.section.7.3.1) for dates are supported and will be serialized as:

| Format      | Serialized format example  |
| ----------- | -------------------------- |
| `date-time` | `2020-04-03T09:11:08.615Z` |
| `date`      | `2020-04-03`               |
| `time`      | `09:11:08`                 |

**Note**: for a `Date` object, `date-time` is serialized in UTC, the same string as
`toISOString()`, while `date` and `time` are serialized in the time zone of the running process.
The examples above are the same instant only when that time zone is UTC. For example,
`new Date('2020-04-03T20:30:00Z')` is written as `"2020-04-03"` and `"20:30:00"` in UTC, but as
`"2020-04-04"` and `"02:00:00"` in UTC+05:30.

**Note**: In the case of a string formatted Date and not Date Object, the value is not reformatted nor validated: it should already be properly formatted. It is only escaped, so that the resulting document is always valid JSON.

Example with a Date object:

```javascript
const stringify = fastJson({
  title: 'Example Schema with string date-time field',
  type: 'string',
  format: 'date-time'
})

const date = new Date()
console.log(stringify(date)) // '"YYYY-MM-DDTHH:mm:ss.sssZ"'
```


<a name="required"></a>
#### Required
You can set specific fields of an object as required in your schema by adding the field name inside the `required` array in your schema.
Example:
```javascript
const schema = {
  title: 'Example Schema with required field',
  type: 'object',
  properties: {
    nickname: {
      type: 'string'
    },
    mail: {
      type: 'string'
    }
  },
  required: ['mail']
}
```
If the object to stringify is missing the required field(s), `fast-json-stringify` will throw an error.

<a name="missingFields"></a>
#### Missing fields
If a field *is present* in the schema (and is not required) but it *is not present* in the object to stringify, `fast-json-stringify` will not write it in the final string.
Example:
```javascript
const stringify = fastJson({
  title: 'Example Schema',
  type: 'object',
  properties: {
    nickname: {
      type: 'string'
    },
    mail: {
      type: 'string'
    }
  }
})

const obj = {
  mail: 'mail@example.com'
}

console.log(stringify(obj)) // '{"mail":"mail@example.com"}'
```

A property set to `undefined` is left out as well. Values that JSON cannot represent (functions, symbols, objects whose `toJSON()` returns `undefined`) are written as `null` when they reach a schema without a `type`, such as `{}` or `true`. `JSON.stringify` also writes `null` for them inside arrays, but leaves the key out inside objects. Additional and pattern properties holding a function or a symbol are still left out.

<a name="defaults"></a>
#### Defaults
`fast-json-stringify` supports `default` jsonschema key in order to serialize a value
if it is `undefined` or not present.

Example:
```javascript
const stringify = fastJson({
  title: 'Example Schema',
  type: 'object',
  properties: {
    nickname: {
      type: 'string',
      default: 'the default string'
    }
  }
})

console.log(stringify({})) // '{"nickname":"the default string"}'
console.log(stringify({nickname: 'my-nickname'})) // '{"nickname":"my-nickname"}'
```

<a name="patternProperties"></a>
#### Pattern properties
`fast-json-stringify` supports pattern properties as defined by JSON schema.
*patternProperties* must be an object, where the key is a valid regex and the value is an object, declared in this way: `{ type: 'type' }`.
*patternProperties* will work only for the properties that are not explicitly listed in the properties object.
Example:
```javascript
const stringify = fastJson({
  title: 'Example Schema',
  type: 'object',
  properties: {
    nickname: {
      type: 'string'
    }
  },
  patternProperties: {
    'num': {
      type: 'number'
    },
    '.*foo$': {
      type: 'string'
    }
  }
})

const obj = {
  nickname: 'nick',
  matchfoo: 42,
  otherfoo: 'str',
  matchnum: 3
}

console.log(stringify(obj)) // '{"matchfoo":"42","otherfoo":"str","matchnum":3,"nickname":"nick"}'
```

<a name="additionalProperties"></a>
#### Additional properties
`fast-json-stringify` supports additional properties as defined by JSON schema.
*additionalProperties* must be an object or a boolean, declared in this way: `{ type: 'type' }`.
*additionalProperties* will work only for the properties that are not explicitly listed in the *properties* and *patternProperties* objects.

If *additionalProperties* is not present or is set to `false`, every property that is not explicitly listed in the *properties* and *patternProperties* objects will be ignored, as described in <a href="#missingFields">Missing fields</a>.
Missing fields are ignored to avoid having to rewrite objects before serializing. However, other schema rules would throw in similar situations.
If *additionalProperties* is set to `true`, it will be used by `JSON.stringify` to stringify the additional properties. If you want to achieve maximum performance, we strongly encourage you to use a fixed schema where possible.
The additional properties will always be serialized at the end of the object.
Example:
```javascript
const stringify = fastJson({
  title: 'Example Schema',
  type: 'object',
  properties: {
    nickname: {
      type: 'string'
    }
  },
  patternProperties: {
    'num': {
      type: 'number'
    },
    '.*foo$': {
      type: 'string'
    }
  },
  additionalProperties: {
    type: 'string'
  }
})

const obj = {
  nickname: 'nick',
  matchfoo: 42,
  otherfoo: 'str',
  matchnum: 3,
  nomatchstr: 'valar morghulis',
  nomatchint: 313
}

console.log(stringify(obj)) // '{"nickname":"nick","matchfoo":"42","otherfoo":"str","matchnum":3,"nomatchstr":"valar morghulis",nomatchint:"313"}'
```

#### AnyOf and OneOf

`fast-json-stringify` supports the **anyOf** and **oneOf** keywords as defined by JSON schema. Both must be an array of valid JSON schemas. The different schemas will be tested in the specified order. The more schemas `stringify` has to try before finding a match, the slower it will be.

*anyOf* and *oneOf* use [ajv](https://www.npmjs.com/package/ajv) as a JSON schema validator to find the schema that matches the data. This has an impact on performance—only use it as a last resort.

Example:
```javascript
const stringify = fastJson({
  title: 'Example Schema',
  type: 'object',
  properties: {
    'undecidedType': {
      'anyOf': [{
        type: 'string'
      }, {
        type: 'boolean'
      }]
    }
  }
})
```

When specifying object JSON schemas for *anyOf*, add *required* validation keyword to match only the objects with the properties you want.

Example:
```javascript
const stringify = fastJson({
  title: 'Example Schema',
  type: 'array',
  items: {
    anyOf: [
      {
        type: 'object',
        properties: {
          savedId: { type: 'string' }
        },
        // without "required" validation any object will match
        required: ['savedId']
      },
      {
        type: 'object',
        properties: {
          error: { type: 'string' }
        },
        required: ['error']
      }
    ]
  }
})
```

At an *anyOf* or *oneOf* node, branch selection validates the input before
serializing the selected branch. For object schemas, this includes checking
required properties on nested objects before calling their `toJSON()` methods.
An object whose required properties exist only in its `toJSON()` result can
therefore fail to match any branch, even if it serializes successfully with the
same object schema outside *anyOf* or *oneOf*.

Convert those objects before passing them to `stringify`:

```javascript
const stringify = fastJson({
  oneOf: [{
    type: 'object',
    properties: {
      balance: {
        type: 'object',
        properties: {
          value: { type: 'number' }
        },
        required: ['value']
      }
    },
    required: ['balance']
  }, {
    type: 'null'
  }]
})

const balance = {
  amount: 100,
  toJSON () {
    return { value: this.amount }
  }
}

console.log(stringify({ balance: balance.toJSON() })) // '{"balance":{"value":100}}'
stringify({ balance }) // throws: The value of '#' does not match schema definition.
```

<a name="if-then-else"></a>
#### If/then/else
`fast-json-stringify` supports `if/then/else` jsonschema feature. See [ajv documentation](https://ajv.js.org/keywords.html#ifthenelse).

Example:
```javascript
const stringify = fastJson({
  'type': 'object',
  'properties': {
  },
  'if': {
    'properties': {
      'kind': { 'type': 'string', 'enum': ['foobar'] }
    }
  },
  'then': {
    'properties': {
      'kind': { 'type': 'string', 'enum': ['foobar'] },
      'foo': { 'type': 'string' },
      'bar': { 'type': 'number' }
    }
  },
  'else': {
    'properties': {
      'kind': { 'type': 'string', 'enum': ['greeting'] },
      'hi': { 'type': 'string' },
      'hello': { 'type': 'number' }
    }
  }
})

console.log(stringify({
  kind: 'greeting',
  foo: 'FOO',
  bar: 42,
  hi: 'HI',
  hello: 45
})) // {"kind":"greeting","hi":"HI","hello":45}
console.log(stringify({
  kind: 'foobar',
  foo: 'FOO',
  bar: 42,
  hi: 'HI',
  hello: 45
})) // {"kind":"foobar","foo":"FOO","bar":42}
```

**NB** Do not declare the properties twice or you will print them twice!

<a name="ref"></a>
#### Reuse - $ref
If you want to reuse a definition of a value, you can use the property `$ref`.
The value of `$ref` must be a string in [JSON Pointer](https://datatracker.ietf.org/doc/html/rfc6901) format.
Example:
```javascript
const schema = {
  title: 'Example Schema',
  definitions: {
    num: {
      type: 'object',
      properties: {
        int: {
          type: 'integer'
        }
      }
    },
    str: {
      type: 'string'
    }
  },
  type: 'object',
  properties: {
    nickname: {
      $ref: '#/definitions/str'
    }
  },
  patternProperties: {
    'num': {
      $ref: '#/definitions/num'
    }
  },
  additionalProperties: {
    $ref: '#/definitions/def'
  }
}

const stringify = fastJson(schema)
```
If you need to use an external definition, you can pass it as an option to `fast-json-stringify`.
Example:
```javascript
const schema = {
  title: 'Example Schema',
  type: 'object',
  properties: {
    nickname: {
      $ref: 'strings#/definitions/str'
    }
  },
  patternProperties: {
    'num': {
      $ref: 'numbers#/definitions/num'
    }
  },
  additionalProperties: {
    $ref: 'strings#/definitions/def'
  }
}

const externalSchema = {
  numbers: {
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
  strings: require('./string-def.json')
}

const stringify = fastJson(schema, { schema: externalSchema })
```
External definitions can also reference each other.
Example:
```javascript
const schema = {
  title: 'Example Schema',
  type: 'object',
  properties: {
    foo: {
      $ref: 'strings#/definitions/foo'
    }
  }
}

const externalSchema = {
  strings: {
    definitions: {
      foo: {
        $ref: 'things#/definitions/foo'
      }
    }
  },
  things: {
    definitions: {
      foo: {
        type: 'string'
      }
    }
  }
}

const stringify = fastJson(schema, { schema: externalSchema })
```

<a name="long"></a>
#### Long integers
By default, the library will handle automatically [BigInt](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt).

<a name="integer"></a>
#### Integers
The `type: integer` property will be truncated if a floating point is provided.
You can customize this behavior with the `rounding` option that will accept [`round`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/round), [`ceil`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/ceil), [`floor`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/floor), or [`trunc`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/trunc). Default is `trunc`:

```js
const stringify = fastJson(schema, { rounding: 'ceil' })
```


<a name="nonfinite"></a>
#### Non-finite numbers

JSON has no syntax for `NaN`, `Infinity` or `-Infinity`, and the three are not handled the same way:

| value | `type: 'number'` | `type: 'integer'` |
|---|---|---|
| `NaN` | throws | throws |
| `Infinity` | writes `null` | throws |
| `-Infinity` | writes `null` | throws |

For `integer`, all three throw. For `number`, only `NaN` throws: `Infinity` is a number that JSON cannot write, so it follows `JSON.stringify`, which writes `null`, while `NaN` is a value that is not a number at all and throws the way the string `'abc'` does.

```js
const stringify = fastJson({ type: 'object', properties: { n: { type: 'number' } } })

stringify({ n: Infinity }) // '{"n":null}'
stringify({ n: NaN }) // throws: The value "NaN" cannot be converted to a number.
```

With a `nullable` number, a `null` in the output therefore means either "no value" or "an infinite number", and a client cannot tell them apart. If that distinction matters, check for non-finite values before serializing.

<a name="nullable"></a>
#### Nullable

According to the [Open API 3.0 specification](https://swagger.io/docs/specification/v3_0/data-models/data-types/#null), a value that can be null must be declared `nullable`.

##### Nullable object
```javascript
const stringify = fastJson({
  'title': 'Nullable schema',
  'type': 'object',
  'nullable': true,
  'properties': {
    'product': {
      'nullable': true,
      'type': 'object',
      'properties': {
        'name': {
          'type': 'string'
        }
      }
    }
  }
})

console.log(stringify({product: {name: "hello"}})) // "{"product":{"name":"hello"}}"
console.log(stringify({product: null})) // "{"product":null}"
console.log(stringify(null)) // null
```

Otherwise, instead of raising an error, null values will be coerced as follows:

- `integer` -> `0`
- `number` -> `0`
- `string` -> `""`
- `boolean` -> `false`
- `object` -> `{}`
- `array` -> `[]`

The same applies to `undefined` when it is an item of an array or the value
passed to `stringify()`. A property of an object set to `undefined` is skipped
instead, as described in <a href="#missingFields">Missing fields</a>, and a
`required` one still throws.

<a name="largearrays"></a>
#### Large Arrays

Large arrays are, for the scope of this document, defined as arrays containing,
by default, `20000` elements or more. That value can be adjusted via the option
parameter `largeArraySize`.

At some point the overhead caused by the default mechanism used by
`fast-json-stringify` to handle arrays starts increasing exponentially, leading
to slow overall executions.

##### Settings

In order to improve that the user can set the `largeArrayMechanism` and
`largeArraySize` options.

`largeArrayMechanism`'s default value is `default`. Valid values for it are:

- `default` - This option keeps the full feature set of this lib: every element
is still coerced to the type declared in `items`, and type errors are still
thrown. Arrays of plain primitives (`string`, `number`, `integer`) use a
copy-then-`JSON.stringify` strategy with their own length cutoffs, see
[Primitive arrays](#primitive-arrays) below; `largeArraySize` does not affect
them.
- `json-stringify` - This option will remove support for schema validation
within **large arrays** completely. By doing so the overhead previously
mentioned is nulled, greatly improving execution time. Mind there's no change
in behavior for arrays not considered _large_

`largeArraySize`'s default value is `20000`. Valid values for it are
integer-like values, such as:

- `20000`
- `2e4`
- `'20000'`
- `'2e4'` - _note this will be converted to `2`, not `20000`_
- `1.5` - _note this will be converted to `1`_

<a name="primitive-arrays"></a>
##### Primitive arrays

With `largeArrayMechanism: 'default'`, arrays whose `items` schema is a plain
`{ type: 'string' }`, `{ type: 'number' }` or `{ type: 'integer' }` (no
`format`, `nullable`, `const`, or combinator keyword; a `$ref` to a plain
string schema also qualifies, a `$ref` for `number`/`integer` does not) are
serialized by copying the elements into a fresh array and calling the native
`JSON.stringify` on the copy, which is several times faster than appending one
element at a time. This happens at or above a length cutoff that does not
depend on `largeArraySize`. The cutoffs are the array lengths above which the
copy beats the per-element loop, and they depend on the V8 version:

| Node.js | `string` | `number` | `integer` |
|---|---:|---:|---:|
| 22 and later | 8 elements | 128 elements | 512 elements |
| 20 | 128 elements | 300000 elements | 300000 elements |

Below the cutoff the array is serialized element by element as before. Above
it, the elements are copied until one is found that is not already of the
declared type (not a string, not a `number`, or not an integer for `integer`);
that element and the ones after it go through the regular per-element coercion
and validation (`null` still becomes `""` or `0`, `rounding` still applies,
`NaN` still throws). The output is byte-identical either way. Arrays of
`boolean`, `null`, objects, or any other `items` schema are not affected.

In [standalone mode](#standalone) the cutoffs are baked into the generated
code, so the generated module inherits the cutoffs of the Node.js version that
ran `build()`, not of the one that runs the module.

<a name="objectmechanism"></a>
#### Object mechanism

There are two ways to serialize an object. The first, `objectMechanism:
'default'`, is generated code that appends the JSON text property by property:
it was the only one up to v7.2 and the default up to v7. Since V8 13.8
(Node.js 25+) the native `JSON.stringify` has a side-effect-free fast path that
no JavaScript string building can match, but that fast path bails out as soon
as the input carries a `Date`, a `toJSON`, a class prototype or any property
that is not plain data.

The second, `objectMechanism: 'native'`, is the default since fast-json-stringify v8.
It *projects* the input into new objects whose keys are
exactly the schema properties, in schema order, and hands them to the native
`JSON.stringify`. These objects are plain by construction, so the fast path is
always taken, whatever the input looks like, while the schema is still applied:
undeclared properties are dropped, `required` is enforced, `default` applied,
types coerced and `format: date-time` / `date` / `time` rendered as before.
The output is byte-identical to the one of `objectMechanism: 'default'`.

```js
// the default since fast-json-stringify v8
const stringify = fastJson(schema)

// the mechanism of v7
const stringifyAsBefore = fastJson(schema, { objectMechanism: 'default' })
```

The projection covers schemas made only of:

- `object` with `properties` (no `patternProperties`, `dependencies` or
  combinators; `additionalProperties` absent or `false`), with at least one
  property and at most 127: with more, the `JSON.stringify` fast path of V8
  is not available and the generated code is the faster one;
- `string` (with any `format` except `unsafe`), `number`, `integer`, `boolean`,
  without `const` or combinators;
- the two-element forms `['string', 'null']`, `['number', 'null']` and
  `['boolean', 'null']` (in either order), with the same strict type dispatch
  as the generated code;
- `anyOf` with one `string`, `number`, `integer` or `boolean` branch (without
  `const`, `$ref`, combinators or string format `unsafe`) and one `null` branch.
  Branches are validated with Ajv in schema order. The only supported sibling
  keyword of `anyOf` is `default`, when neither branch has its own default;
- `array` whose `items` is one such schema (no tuples), unless
  `largeArrayMechanism` is set to `'json-stringify'`.

Objects, arrays and primitive schemas can be `nullable: true` and can have an
`enum`.
Objects whose required-property order would conflict with the native ordering
of array-index keys keep the generated code.

Each of them can also be reached through a `$ref`, to a definition of the same
schema or to an external schema. Two kinds of `$ref` keep the default
mechanism: a recursive one, and one with other keywords next to it (a
`nullable` or a `default`, for instance; `title`, `description` and the other
annotations are fine). The same holds for a root schema that is itself a
`$ref` with its `definitions` next to it.

Any other schema silently uses the generated code of `objectMechanism:
'default'`, so the projection is always safe. The same holds for a schema that contains an array when
[`largeArrayMechanism`](#largearrays) is `'json-stringify'`: that mechanism
hands the large arrays to `JSON.stringify` as they are, without applying the
schema, so the projection is not used.
Where the projection is used also depends on the runtime:

- Node.js 25+ (V8 has the `JSON.stringify` fast path): every schema listed above;
- Node.js 24: only the schemas where at least half of the values are
  strings. Without the fast path the projection is still faster on strings,
  which the native `JSON.stringify` escapes faster than the generated code, and
  slower on numbers and booleans.

On Node.js 26 the projection serializes the plain objects of `benchmark/`
within 4-10% of a bare `JSON.stringify` and 1.3-1.9x faster than the generated
code. On Node.js 24 it serializes the three API responses of `benchmark/`
within 4-6% of `JSON.stringify` and 1.7-2.7x faster than the generated code.
(Node.js v26.15.1 and v24.24.0, fast-json-stringify 8.0.1, Apple Silicon: the
numbers are in [Benchmarks](#benchmarks).)

The projected objects are created by each call and dropped when it returns, so
a serializer keeps no data of the last input in memory.

**Where it pays off**

Schemas the projection does not cover keep the generated code, the output is
the same, and on Node.js 24 only string-heavy schemas use the
projection. It pays off most when:

- the serialized objects are ORM entities or class instances, or carry columns
  that the schema does not declare (the usual case for a response schema).
  On such input a bare `JSON.stringify` loses its fast path and emits the
  undeclared columns; the projection stays on the fast path and strips them;
- the response is a list of objects, or a large object: that is where the
  generated code is furthest behind `JSON.stringify` (1.4-1.7x on the
  `benchmark/fixtures/api-responses` schemas on Node.js 26, 1.8-2.8x on
  Node.js 24);
- the objects have `Date` values in properties declared as
  `format: date-time`: on a list of 50 such objects the projection is 6.6x
  faster than `JSON.stringify` on Node.js 26 and 5.3x on Node.js 24.

Set `objectMechanism: 'default'` when a benchmark on your own payloads shows
that the generated code is faster. The two mechanisms are interchangeable at
any time, since they produce the same output.

With Fastify v6, pass the option through `schemaController.serializerOptions`:

```js
const app = fastify({
  schemaController: {
    serializerOptions: { objectMechanism: 'default' }
  }
})
```

<a name="unsafe"></a>
#### Unsafe string
By default, the library escapes all strings. With the 'unsafe' format, the string isn't escaped. This has a potentially dangerous security issue. You can use it only if you are sure that your data doesn't need escaping. The advantage is a significant performance improvement.

Example:
```javascript
const stringify = fastJson({
  title: 'Example Schema',
  type: 'object',
  properties: {
    'code': {
      type: 'string',
      format: 'unsafe'
    }
  }
})
```

##### Benchmarks

For reference, here are some benchmarks for comparison over the three
mechanisms. Benchmarks were conducted on an old machine.

- Machine: `ST1000LM024 HN-M 1TB HDD, Intel Core i7-3610QM @ 2.3GHz, 12GB RAM, 4C/8T`.
- Node.js `v16.13.1`

```
JSON.stringify large array x 157 ops/sec ±0.73% (86 runs sampled)
fast-json-stringify large array default x 48.72 ops/sec ±4.92% (48 runs sampled)
fast-json-stringify large array json-stringify x 157 ops/sec ±0.76% (86 runs sampled)
compile-json-stringify large array x 175 ops/sec ±4.47% (79 runs sampled)
AJV Serialize large array x 58.76 ops/sec ±4.59% (60 runs sampled)
```

<a name="security"></a>
## Security notice

Treat the schema definition as application code, it
is not safe to use user-provided schemas.

To achieve low cost and high performance redaction `fast-json-stringify`
creates and compiles a function (using the `Function` constructor) on initialization.
While the `schema` is currently validated for any developer errors,
there is no guarantee that supplying user-generated schema could not
expose your application to remote attacks.

Users are responsible for sending trusted data. `fast-json-stringify` guarantees that you will get
a valid output only if your input matches the schema or can be coerced to the schema. If your input
doesn't match the schema, you will get undefined behavior.

<a name="debug"></a>
### Debug Mode

The debug mode can be activated during your development to understand what is going on when things do not
work as you expect.

```js
const debugCompiled = fastJson({
  title: 'default string',
  type: 'object',
  properties: {
    firstName: {
      type: 'string'
    }
  }
}, { mode: 'debug' })

console.log(debugCompiled) // it is a object contain code, ajv instance
const rawString = debugCompiled.code // it is the generated code
console.log(rawString)

const stringify = fastJson.restore(debugCompiled) // use the generated string to get back the `stringify` function
console.log(stringify({ firstName: 'Foo', surname: 'bar' })) // '{"firstName":"Foo"}'
```

<a name="standalone"></a>
### Standalone Mode

The standalone mode is used to compile the code that can be directly run by `node`
itself. You need to have `fast-json-stringify` installed for the standalone code to work.

```js
const fs = require('fs')
const code = fastJson({
  title: 'default string',
  type: 'object',
  properties: {
    firstName: {
      type: 'string'
    }
  }
}, { mode: 'standalone', inlineValidators: true })

fs.writeFileSync('stringify.js', code)
const stringify = require('stringify.js')
console.log(stringify({ firstName: 'Foo', surname: 'bar' })) // '{"firstName":"Foo"}'
```

Set `inlineValidators` to `true` to include the Ajv-generated functions used by
`anyOf`, `oneOf`, and `if/then/else` in the same output file. This avoids
rebuilding an Ajv instance and compiling their schemas at runtime. The
generated module still requires `fast-json-stringify` for its serializer and
may require Ajv runtime helpers used by the generated validation code. Custom
Ajv formats used by these schemas must support Ajv's standalone code
generation.

By default the generated code uses CommonJS (`require`/`module.exports`). To emit ES modules
(`import`/`export default`) instead, enable the Ajv `code.esm` option, mirroring
[Ajv's standalone ESM output](https://ajv.js.org/standalone.html):

```js
const code = fastJson({
  title: 'default string',
  type: 'object',
  properties: {
    firstName: {
      type: 'string'
    }
  }
}, { mode: 'standalone', ajv: { code: { esm: true } } })

fs.writeFileSync('stringify.mjs', code)
const { default: stringify } = await import('./stringify.mjs')
console.log(stringify({ firstName: 'Foo', surname: 'bar' })) // '{"firstName":"Foo"}'
```

With `inlineValidators: true`, Ajv may still emit `require()` for runtime helpers
such as `maxLength`, `format`, and object `const`. Those calls are rewritten to
top-level `import`s in the ESM output. The CommonJS output is left unchanged.

The generated code also bakes in which [object mechanism](#objectmechanism)
serializes each schema. That choice is made for the Node.js version that ran
`build()`; a module built on Node.js 24 and run on Node.js 26 keeps the choices
of Node.js 24, and vice versa. The output is the same either way, only the
speed differs.

<a name="acknowledgments"></a>
## Acknowledgments

This project was kindly sponsored by [nearForm](https://nearform.com).

<a name="license"></a>
## License

Licensed under [MIT](./LICENSE).
