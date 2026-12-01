// Neon devuelve BIGSERIAL / BIGINT como texto (el parser de int8 no lo
// convierte a número). Number.isFinite("12") es false, y el guard rechazaba
// el id: Terminar compra respondía 400 y el toast genérico lo escondía.
// Tildar busca el mismo id en la base y caía en el mismo rechazo.

export function parseListId(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null
  }
  if (typeof value === 'string' && /^[0-9]+$/.test(value)) {
    const n = Number(value)
    return Number.isSafeInteger(n) && n > 0 ? n : null
  }
  return null
}
