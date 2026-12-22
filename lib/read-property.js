'use strict'

// The code that reads the property `key` of `objVar`. Every object inherits
// the members of Object.prototype ("constructor", "toString", ...), so for
// those names only an own property counts. The other names are read directly:
// no cost for them, and a getter defined by a class is still serialized.
function readProperty (objVar, key) {
  const name = JSON.stringify(key)
  const read = `${objVar}[${name}]`
  return Object.hasOwn(Object.prototype, key)
    ? `(Object.hasOwn(${objVar}, ${name}) ? ${read} : undefined)`
    : read
}

module.exports = readProperty
