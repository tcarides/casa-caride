import { NextRequest, NextResponse } from 'next/server'
import { requireListOwner } from '@/lib/guard'
import { deleteListRefusal } from '@/lib/delete-list'
import {
  ensureSchema,
  renameList,
  getListById,
  deleteOwnedList,
  getOrCreateMyList,
  accessibleLists,
} from '@/lib/db'
import { currentUser } from '@/lib/identity'

export const dynamic = 'force-dynamic'

// PATCH /api/list  { listId, name }  → renombra la lista propia (solo el dueño).
export async function PATCH(request: NextRequest) {
  await ensureSchema()
  const body = (await request.json().catch(() => ({}))) as { listId?: number; name?: string }
  const gate = await requireListOwner(body.listId)
  if ('res' in gate) return gate.res

  const name = (body.name || '').trim().slice(0, 60)
  if (!name) return NextResponse.json({ error: 'El nombre está vacío' }, { status: 400 })
  await renameList(gate.listId, name)
  const row = await getListById(gate.listId)
  return NextResponse.json(row ? { ...row, mine: true } : {})
}

// DELETE /api/list?list=<id>
// El dueño tira su lista (productos, secciones y con quién la compartía) y
// queda con una lista vacía nueva. Quien colabora no puede: es la lista del otro.
export async function DELETE(request: NextRequest) {
  await ensureSchema()
  const user = await currentUser()
  const raw = Number(request.nextUrl.searchParams.get('list'))
  const listId = Number.isInteger(raw) && raw > 0 ? raw : null
  const ownerEmail = listId != null ? ((await getListById(listId))?.ownerEmail ?? null) : null
  const refusal = deleteListRefusal(user, listId, ownerEmail)
  if (refusal || !user || listId == null) {
    const status = refusal?.status ?? 401
    return NextResponse.json({ error: refusal?.error ?? 'no autenticado' }, { status })
  }

  await deleteOwnedList(listId)
  const fresh = await getOrCreateMyList(user.email, user.name)
  const lists = await accessibleLists(user.email)
  const list = lists.find((l) => l.id === fresh.id) ?? { ...fresh, mine: true }
  return NextResponse.json({ ok: true, list, lists })
}
