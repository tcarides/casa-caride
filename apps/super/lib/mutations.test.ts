import assert from 'node:assert/strict'
import test from 'node:test'
import {
  WriteFailed,
  ensureOk,
  itemsAfterReset,
  mutationErrorMessage,
  runMutation,
} from './mutations.ts'

function compra() {
  const items = []
  for (let i = 0; i < 26; i++) {
    items.push({ id: i + 1, name: `p${i}`, needed: true, checked: i < 20 })
  }
  items.push({ id: 100, name: 'solo catálogo', needed: false, checked: false })
  return items
}

test('terminar compra vacía los 26, no solo los 20 tildados, y deja el catálogo', () => {
  const before = compra()
  const after = itemsAfterReset(before, 'trip')
  assert.equal(after.length, before.length)
  assert.equal(after.filter((i) => i.needed).length, 0)
  assert.equal(after.filter((i) => i.checked).length, 0)
  assert.equal(after.find((i) => i.id === 100)?.needed, false)
  assert.equal(before.filter((i) => i.needed).length, 26)
})

test('destildar comprados deja los 26 en la lista y les saca el tilde', () => {
  const after = itemsAfterReset(compra(), 'checked')
  assert.equal(after.filter((i) => i.needed).length, 26)
  assert.equal(after.filter((i) => i.checked).length, 0)
})

test('el toast dice el status y el código, no solo el texto genérico', () => {
  const viendo = new WriteFailed(
    403,
    'view_as_readonly',
    'Estás viendo como Flori. No podés crear, editar ni borrar nada.',
  )
  assert.match(mutationErrorMessage(viendo), /viendo como Flori/)
  assert.match(mutationErrorMessage(viendo), /\(403 view_as_readonly\)/)

  const lista = new WriteFailed(400, 'bad_list', 'falta la lista')
  assert.equal(mutationErrorMessage(lista), 'falta la lista (400 bad_list)')

  const db = new WriteFailed(500, 'db', 'No se pudo guardar la compra')
  assert.match(mutationErrorMessage(db), /\(500 db\)/)

  assert.match(mutationErrorMessage(new WriteFailed(401, 'auth', undefined)), /sesión/)
  assert.match(mutationErrorMessage(new WriteFailed(401, 'auth', undefined)), /\(401 auth\)/)
  assert.match(mutationErrorMessage(new Error('reset')), /volvió a como estaba/)
})

test('si la escritura falla, avisa y refresca con el contador en cero', async () => {
  const pending = { current: 0 }
  const seen: number[] = []
  let toasted = ''
  await runMutation({
    pending,
    onError: (message) => {
      toasted = message
    },
    refetch: async () => {
      seen.push(pending.current)
    },
    perform: async () => {
      throw new WriteFailed(403, 'view_as_readonly', 'Estás viendo como Flori. No podés crear, editar ni borrar nada.')
    },
  })
  assert.equal(pending.current, 0)
  assert.deepEqual(seen, [0])
  assert.match(toasted, /Flori/)
})

test('si la escritura sale bien, no refresca ni avisa', async () => {
  const pending = { current: 0 }
  let refetched = false
  let toasted = false
  await runMutation({
    pending,
    onError: () => {
      toasted = true
    },
    refetch: async () => {
      refetched = true
    },
    perform: async () => {},
  })
  assert.equal(pending.current, 0)
  assert.equal(refetched, false)
  assert.equal(toasted, false)
})

test('ensureOk lee el 403 de ver como', async () => {
  const res = new Response(
    JSON.stringify({
      error: 'Estás viendo como Flori. No podés crear, editar ni borrar nada.',
      code: 'view_as_readonly',
    }),
    { status: 403, headers: { 'content-type': 'application/json' } },
  )
  await assert.rejects(ensureOk(res), (err: unknown) => {
    assert.ok(err instanceof WriteFailed)
    assert.equal(err.code, 'view_as_readonly')
    return true
  })
  await ensureOk(new Response('{}', { status: 200 }))
})
