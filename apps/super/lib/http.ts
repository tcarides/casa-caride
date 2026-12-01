import { NextResponse } from 'next/server'

// Errores de SQL / runtime: JSON con código, no un HTML 500 mudo.
export function loggedError(scope: string, err: unknown, error = 'No se pudo guardar'): NextResponse {
  const detail = err instanceof Error ? err.message : String(err)
  console.error(`[super] ${scope}: ${detail}`)
  return NextResponse.json({ error, code: 'db' }, { status: 500 })
}
