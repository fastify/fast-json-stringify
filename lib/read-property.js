'use strict'

// The code that reads the property `key` of `objVar`. `sanitizedKey` is the key
// as a string literal, which the callers already have. Every object inherits
// the members of Object.prototype ("constructor", "toString", ...), so for
// those names only an own property counts. The other names are read directly:
// no cost for them, and a getter defined by a class is still serialized.
function readProperty (objVar, key, sanitizedKey) {
  const read = `${objVar}[${sanitizedKey}]`
  return key in Object.prototype
    ? `(Object.hasOwn(${objVar}, ${sanitizedKey}) ? ${read} : undefined)`
    : read
}

module.exports = readProperty
