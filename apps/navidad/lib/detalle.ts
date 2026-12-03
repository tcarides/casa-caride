// Arma lo que muestra el detalle de un deseo a partir de los datos que la
// pantalla ya tiene. No hay reserva en el modelo: no se inventa quién lo
// compró ni un estado que la lista no esté mostrando.

export type DetalleMoneda = 'ARS' | 'USD'

export interface DetalleOpcionInput {
  id: number
  titulo: string | null
  link: string | null
  imagenUrl: string | null
  precio: number | null
  moneda: DetalleMoneda
  nota: string | null
}

export interface DetalleOpcion extends DetalleOpcionInput {
  principal: boolean
  letra: string
}

export interface DetallePersona {
  nombre: string
  emoji: string | null
}

export interface DetalleDeseo {
  id: number
  titulo: string
  prioridad: string
  nota: string | null
  opciones: DetalleOpcion[]
  para: DetallePersona | null
}

export function opcionPrincipalId(opcionElegidaId: number | null, ids: number[]): number | null {
  if (opcionElegidaId != null && ids.includes(opcionElegidaId)) return opcionElegidaId
  return ids[0] ?? null
}

export function armarDetalle(
  deseo: {
    id: number
    titulo: string
    prioridad: string
    nota: string | null
    opcionElegidaId: number | null
    opciones: DetalleOpcionInput[]
  },
  para?: DetallePersona | null,
): DetalleDeseo {
  const principalId = opcionPrincipalId(
    deseo.opcionElegidaId,
    deseo.opciones.map((o) => o.id),
  )
  return {
    id: deseo.id,
    titulo: deseo.titulo,
    prioridad: deseo.prioridad,
    nota: deseo.nota,
    para: para ?? null,
    opciones: deseo.opciones.map((o, i) => ({
      id: o.id,
      titulo: o.titulo,
      link: o.link,
      imagenUrl: o.imagenUrl,
      precio: o.precio,
      moneda: o.moneda,
      nota: o.nota,
      principal: o.id === principalId,
      letra: String.fromCharCode(65 + (i % 26)),
    })),
  }
}

/** Foto grande: la pedida, si no la de la opción principal, si no la primera que haya. Sin foto → null (no hay placeholder). */
export function fotoDelDeseo(
  opciones: Pick<DetalleOpcion, 'id' | 'imagenUrl' | 'principal'>[],
  preferidaId?: number | null,
): string | null {
  if (preferidaId != null) {
    const preferida = opciones.find((o) => o.id === preferidaId && o.imagenUrl)
    if (preferida?.imagenUrl) return preferida.imagenUrl
  }
  return (
    opciones.find((o) => o.principal && o.imagenUrl)?.imagenUrl ??
    opciones.find((o) => o.imagenUrl)?.imagenUrl ??
    null
  )
}

export function fotosDistintas(opciones: Pick<DetalleOpcion, 'imagenUrl'>[]): string[] {
  const out: string[] = []
  for (const o of opciones) {
    if (o.imagenUrl && !out.includes(o.imagenUrl)) out.push(o.imagenUrl)
  }
  return out
}
