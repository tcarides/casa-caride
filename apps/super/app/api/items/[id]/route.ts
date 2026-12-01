import { NextRequest, NextResponse } from 'next/server'
import { requireListAccess } from '@/lib/guard'
import { getSql, ensureSchema, listIdOfItem } from '@/lib/db'
import { loggedError } from '@/lib/http'

export const dynamic = 'force-dynamic'

interface ItemPatch {
  needed?: boolean
  checked?: boolean
  name?: string
  categoryId?: number | null
  quantity?: number
  note?: string
}

type Params = { params: Promise<{ id: string }> }

// PATCH /api/items/:id  { needed?, checked?, name?, categoryId? }
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    await ensureSchema()
    const { id } = await params
    const gate = await requireListAccess(await listIdOfItem(id))
    if ('res' in gate) return gate.res

    const sql = getSql()
    const body = (await request.json().catch(() => ({}))) as ItemPatch

    if (typeof body.needed === 'boolean') {
      // Al sacar de la lista, también destildamos "comprado".
      if (body.needed === false) {
        await sql`UPDATE items SET needed = FALSE, checked = FALSE WHERE id = ${id}`
      } else {
        await sql`UPDATE items SET needed = TRUE WHERE id = ${id}`
      }
    }
    if (typeof body.checked === 'boolean') {
      await sql`UPDATE items SET checked = ${body.checked} WHERE id = ${id}`
    }
    if (typeof body.name === 'string') {
      const name = body.name.trim().slice(0, 80)
      if (name) await sql`UPDATE items SET name = ${name} WHERE id = ${id}`
    }
    if ('categoryId' in body) {
      await sql`UPDATE items SET category_id = ${body.categoryId ?? null} WHERE id = ${id}`
    }
    if (body.quantity != null) {
      const q = Math.max(1, Math.min(99, Number(body.quantity) || 1))
      await sql`UPDATE items SET quantity = ${q} WHERE id = ${id}`
    }
    if ('note' in body) {
      const note = (body.note || '').trim().slice(0, 200) || null
      await sql`UPDATE items SET note = ${note} WHERE id = ${id}`
    }

    const [row] = await sql`
      SELECT id, name, category_id AS "categoryId", needed, checked, quantity, note
      FROM items WHERE id = ${id}
    `
    return NextResponse.json(row || {})
  } catch (err) {
    return loggedError('patch-item', err)
  }
}

// DELETE /api/items/:id  → elimina del catálogo
export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    await ensureSchema()
    const { id } = await params
    const gate = await requireListAccess(await listIdOfItem(id))
    if ('res' in gate) return gate.res

    const sql = getSql()
    await sql`DELETE FROM items WHERE id = ${id}`
    return NextResponse.json({ ok: true })
  } catch (err) {
    return loggedError('delete-item', err)
  }
}
