// Escrituras de la lista: qué cambia en pantalla y qué decir si el server
// las rechaza. Puro, para testear el bug de "Terminar compra" sin UI.

export type ResetScope = 'trip' | 'checked'

export class WriteFailed extends Error {
  status: number
  code?: string
  serverMessage?: string

  constructor(status: number, code: string | undefined, serverMessage: string | undefined) {
    super(serverMessage || 'no se pudo guardar')
    this.name = 'WriteFailed'
    this.status = status
    this.code = code
    this.serverMessage = serverMessage
  }
}

/**
 * Terminar compra (trip) vacía TODA la lista de esta compra: los que ya
 * estaban tildados y los que no. El catálogo queda (mismo array, needed en
 * false). Destildar (checked) solo les saca el tilde a los comprados.
 */
export function itemsAfterReset<T extends { needed: boolean; checked: boolean }>(
  items: T[],
  scope: ResetScope,
): T[] {
  if (scope === 'checked') {
    return items.map((item) => (item.checked ? { ...item, checked: false } : item))
  }
  return items.map((item) =>
    item.needed || item.checked ? { ...item, needed: false, checked: false } : item,
  )
}

function statusTag(err: WriteFailed): string {
  return [String(err.status), err.code].filter(Boolean).join(' ')
}

export function mutationErrorMessage(
  err: unknown,
  fallback = 'No se pudo guardar. La lista volvió a como estaba.',
): string {
  if (!(err instanceof WriteFailed)) return fallback
  const tag = statusTag(err)
  if (err.code === 'view_as_readonly') {
    const msg =
      err.serverMessage?.trim() ||
      'Estás viendo como otra persona. No podés crear, editar ni borrar nada.'
    return `${msg} (${tag})`
  }
  if (err.status === 401) {
    return `Se venció la sesión. Volvé a entrar y probá de nuevo. (${tag})`
  }
  if (err.serverMessage?.trim()) return `${err.serverMessage.trim()} (${tag})`
  return `No se pudo guardar (${tag}). La lista volvió a como estaba.`
}

export async function ensureOk(res: Response): Promise<void> {
  if (res.ok) return
  let body: { error?: string; code?: string } = {}
  try {
    body = (await res.json()) as { error?: string; code?: string }
  } catch {
    /* cuerpo vacío o que no es JSON */
  }
  throw new WriteFailed(res.status, body.code, body.error)
}

/**
 * Corre una escritura. Si falla, primero baja el contador de cambios en
 * vuelo y recién ahí refresca: el poll ignora el refetch mientras ese
 * contador es > 0, y por eso "Terminar compra" se veía vacía y a los
 * pocos segundos volvían los productos, sin ningún aviso.
 */
export async function runMutation(opts: {
  pending: { current: number }
  perform: () => Promise<void>
  refetch: () => Promise<void>
  onError: (message: string) => void
  fallback?: string
}): Promise<void> {
  opts.pending.current += 1
  try {
    await opts.perform()
  } catch (err) {
    opts.pending.current -= 1
    opts.onError(mutationErrorMessage(err, opts.fallback))
    await opts.refetch()
    return
  }
  opts.pending.current -= 1
}
