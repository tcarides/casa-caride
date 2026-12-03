import assert from 'node:assert/strict'
import test from 'node:test'
import { armarDetalle, fotoDelDeseo, fotosDistintas, opcionPrincipalId } from './detalle.ts'

test('la opción elegida es la principal y, si no hay, la primera', () => {
  assert.equal(opcionPrincipalId(2, [1, 2, 3]), 2)
  assert.equal(opcionPrincipalId(9, [1, 2]), 1)
  assert.equal(opcionPrincipalId(null, [4]), 4)
  assert.equal(opcionPrincipalId(null, []), null)
})

test('sin fotos no hay url: el detalle no inventa un placeholder', () => {
  const d = armarDetalle({
    id: 1,
    titulo: 'Lona',
    prioridad: 'alta',
    nota: null,
    opcionElegidaId: null,
    opciones: [{ id: 1, titulo: null, link: null, imagenUrl: null, precio: null, moneda: 'ARS', nota: null }],
  })
  assert.equal(fotoDelDeseo(d.opciones), null)
  assert.deepEqual(fotosDistintas(d.opciones), [])
})

test('la foto es la de la opción principal, o la primera que tenga', () => {
  assert.equal(
    fotoDelDeseo([
      { id: 1, imagenUrl: null, principal: true },
      { id: 2, imagenUrl: 'https://img/b.jpg', principal: false },
    ]),
    'https://img/b.jpg',
  )
  assert.equal(
    fotoDelDeseo([{ id: 1, imagenUrl: 'https://img/a.jpg', principal: true }]),
    'https://img/a.jpg',
  )
})

test('se puede preferir la foto de una opción puntual', () => {
  const ops = [
    { id: 1, imagenUrl: 'https://img/a.jpg', principal: true },
    { id: 2, imagenUrl: 'https://img/b.jpg', principal: false },
  ]
  assert.equal(fotoDelDeseo(ops, 2), 'https://img/b.jpg')
  assert.equal(fotoDelDeseo(ops, 3), 'https://img/a.jpg')
  assert.deepEqual(fotosDistintas(ops), ['https://img/a.jpg', 'https://img/b.jpg'])
})

test('el detalle solo copia lo que la lista ya muestra, sin datos de reserva', () => {
  const d = armarDetalle(
    {
      id: 1,
      titulo: 'Libro',
      prioridad: 'media',
      nota: 'tapa dura',
      opcionElegidaId: 1,
      opciones: [{
        id: 1,
        titulo: 'Yenny',
        link: 'https://yenny.example/x',
        imagenUrl: null,
        precio: 1000,
        moneda: 'ARS',
        nota: null,
      }],
    },
    { nombre: 'Clari', emoji: null },
  )
  assert.equal(d.para?.nombre, 'Clari')
  assert.equal(d.nota, 'tapa dura')
  assert.equal(d.opciones[0].principal, true)
  assert.equal(d.opciones[0].letra, 'A')
  assert.equal(Object.hasOwn(d, 'reservadoPor'), false)
  assert.equal(Object.hasOwn(d.opciones[0], 'reservadoPor'), false)
})
