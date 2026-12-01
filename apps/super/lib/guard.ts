import { NextResponse } from 'next/server'
import { currentUser } from './identity'
import { canAccessList, isListOwner } from './db'
import { parseListId } from './ids'

// Blindaje real de las APIs de la zona: decodifica el JWT del shell (runtime
// Node, vía currentUser) y corta con 401 si no hay sesión válida. Complementa
// al middleware de presencia de cookie (que una cookie falsa podría pasar).
export async function requireSession(): Promise<NextResponse | null> {
  return (await currentUser()) ? null : NextResponse.json({ error: 'no autenticado' }, { status: 401 })
}

export type User = { email: string; name: string }

// Devuelve el usuario logueado o una respuesta 401 lista para retornar.
export async function requireUser(): Promise<{ user: User } | { res: NextResponse }> {
  const user = await currentUser()
  if (!user) return { res: NextResponse.json({ error: 'no autenticado' }, { status: 401 }) }
  return { user }
}

// Usuario + acceso a la lista. 401 si no hay sesión, 400 si falta/mal el id,
// 403 si no tiene acceso a esa lista.
export async function requireListAccess(
  listId: unknown
): Promise<{ user: User; listId: number } | { res: NextResponse }> {
  const user = await currentUser()
  if (!user) return { res: NextResponse.json({ error: 'no autenticado', code: 'auth' }, { status: 401 }) }
  const id = parseListId(listId)
  if (id == null) {
    console.error('[super] id de lista rechazado', { type: typeof listId })
    return { res: NextResponse.json({ error: 'falta la lista', code: 'bad_list' }, { status: 400 }) }
  }
  if (!(await canAccessList(id, user.email))) {
    return { res: NextResponse.json({ error: 'sin acceso a esta lista', code: 'forbidden' }, { status: 403 }) }
  }
  return { user, listId: id }
}

// Igual que el anterior pero exige ser el dueño (para compartir / renombrar).
export async function requireListOwner(
  listId: unknown
): Promise<{ user: User; listId: number } | { res: NextResponse }> {
  const user = await currentUser()
  if (!user) return { res: NextResponse.json({ error: 'no autenticado', code: 'auth' }, { status: 401 }) }
  const id = parseListId(listId)
  if (id == null) {
    console.error('[super] id de lista rechazado', { type: typeof listId })
    return { res: NextResponse.json({ error: 'falta la lista', code: 'bad_list' }, { status: 400 }) }
  }
  if (!(await isListOwner(id, user.email))) {
    return { res: NextResponse.json({ error: 'solo el dueño', code: 'forbidden' }, { status: 403 }) }
  }
  return { user, listId: id }
}
