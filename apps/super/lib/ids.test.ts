import assert from 'node:assert/strict'
import test from 'node:test'
import { parseListId } from './ids.ts'

test('acepta el id numérico y el texto que manda Neon', () => {
  assert.equal(parseListId(12), 12)
  assert.equal(parseListId('12'), 12)
})

test('rechaza vacío, cero, decimal y basura', () => {
  assert.equal(parseListId(null), null)
  assert.equal(parseListId(undefined), null)
  assert.equal(parseListId(0), null)
  assert.equal(parseListId(-3), null)
  assert.equal(parseListId(1.5), null)
  assert.equal(parseListId(''), null)
  assert.equal(parseListId('12abc'), null)
  assert.equal(parseListId(' 12'), null)
})
