import assert from 'node:assert/strict'
import test from 'node:test'
import { confirmDeleteList, deleteListRefusal } from './delete-list.ts'

const tomas = { email: 'tomascaride@gmail.com' }
const flori = { email: 'florencia.pastorini@gmail.com' }

test('el dueño puede borrar su lista, aunque el mail venga con mayúsculas', () => {
  assert.equal(deleteListRefusal({ email: 'TomasCaride@gmail.com' }, 7, tomas.email), null)
})

test('un colaborador no puede borrar la lista del dueño', () => {
  assert.deepEqual(deleteListRefusal(flori, 7, tomas.email), {
    status: 403,
    error: 'solo el dueño puede borrar la lista',
  })
})

test('sin sesión, sin id o con una lista que no existe, no borra', () => {
  assert.equal(deleteListRefusal(null, 7, tomas.email)?.status, 401)
  assert.equal(deleteListRefusal(tomas, null, tomas.email)?.status, 400)
  assert.equal(deleteListRefusal(tomas, Number.NaN, tomas.email)?.status, 400)
  assert.equal(deleteListRefusal(tomas, 0, tomas.email)?.status, 400)
  assert.equal(deleteListRefusal(tomas, -3, tomas.email)?.status, 400)
  assert.equal(deleteListRefusal(tomas, 7, null)?.status, 403)
})

test('el confirm avisa qué se pierde y nombra a quien la ve', () => {
  const sola = confirmDeleteList('Lista de Tomás', [])
  assert.match(sola, /empezás de cero/)
  assert.match(sola, /productos/)
  assert.doesNotMatch(sola, /deja de verla/)

  const conFlori = confirmDeleteList('Lista de Tomás', ['Flori'])
  assert.match(conFlori, /Flori deja de verla/)

  const varias = confirmDeleteList('Lista de Tomás', ['Flori', 'Annie'])
  assert.match(varias, /Flori, Annie dejan de verla/)
})
