// Quién puede borrar una lista y el texto del confirm.
// Puro: lo usa la API y la UI, y se testea sin base.

export type DeleteListRefusal = { status: 401 | 400 | 403; error: string }

/**
 * Solo el dueño borra su lista. Un colaborador (tiene acceso, no es el
 * owner) recibe 403: compartir es editar juntos, no tirar la lista del otro.
 * Si la lista no existe, también 403: no avisamos si el id es de alguien.
 */
export function deleteListRefusal(
  user: { email: string } | null,
  listId: number | null,
  ownerEmail: string | null,
): DeleteListRefusal | null {
  if (!user?.email) return { status: 401, error: 'no autenticado' }
  if (listId == null || !Number.isInteger(listId) || listId <= 0) {
    return { status: 400, error: 'falta la lista' }
  }
  const owner = ownerEmail?.toLowerCase() ?? ''
  if (!owner || owner !== user.email.toLowerCase()) {
    return { status: 403, error: 'solo el dueño puede borrar la lista' }
  }
  return null
}

/** Confirm rioplatense. `sharedWith` son los nombres de quienes la ven. */
export function confirmDeleteList(name: string, sharedWith: string[]): string {
  const title = name.trim() || 'esta lista'
  const quienes = sharedWith.map((n) => n.trim()).filter(Boolean)
  const cola =
    quienes.length === 0
      ? ''
      : quienes.length === 1
        ? ` ${quienes[0]} deja de verla.`
        : ` ${quienes.join(', ')} dejan de verla.`
  return `¿Borrás «${title}» y empezás de cero? Se van los productos, las secciones y lo que tengas para comprar.${cola} Después arrancás con una lista vacía.`
}
