'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fmtMoney, linkHost } from '@/lib/format'
import { fotoDelDeseo, type DetalleDeseo, type DetalleOpcion } from '@/lib/detalle'
import { IconExternal, IconPencil, IconPlus, IconRefresh, IconTrash } from './icons'
import './deseo-detalle.css'

const PRIO_LABEL: Record<string, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' }

export interface DetalleAcciones {
  onEdit?: () => void
  onDelete?: () => void
  onAddOpcion?: () => void
  onEditOpcion?: (opcionId: number) => void
  onDeleteOpcion?: (opcionId: number) => void
  onRefreshOpcion?: (opcionId: number) => void
  onChooseOpcion?: (opcionId: number) => void
  /** Abre la lista de la persona (la tab Deseos del grupo navega ahí). */
  onOpenLista?: () => void
}

function inicial(nombre: string): string {
  return nombre.trim().charAt(0).toUpperCase() || '🎁'
}

function nombreOpcion(o: DetalleOpcion): string {
  return o.titulo || (o.link ? linkHost(o.link) : 'Opción')
}

export function DeseoDetalle({
  deseo,
  acciones,
  fotoOpcionId,
  onClose,
}: {
  deseo: DetalleDeseo
  acciones?: DetalleAcciones
  /** Si se abrió tocando la foto de una opción, esa es la grande. */
  fotoOpcionId?: number | null
  onClose: () => void
}) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const tokenRef = useRef(0)
  const [zoomIn, setZoomIn] = useState(false)
  const [zoomSrc, setZoomSrc] = useState<string | null>(null)
  const zoomRef = useRef<string | null>(null)
  const navLock = useRef(false)

  const hero = fotoDelDeseo(deseo.opciones, fotoOpcionId)
  const principal = deseo.opciones.find((o) => o.principal) ?? deseo.opciones[0] ?? null
  const varias = deseo.opciones.length > 1

  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const id = Date.now() + Math.random()
    tokenRef.current = id
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (history.state?.nvDetalle != null) history.replaceState({ nvDetalle: id }, '')
    else history.pushState({ nvDetalle: id }, '')
    dialogRef.current?.focus()

    function onPop() {
      if (tokenRef.current !== id) return
      navLock.current = false
      // Atrás con la foto abierta: el estado que queda es el del sheet.
      if (history.state?.nvDetalle === id) {
        zoomRef.current = null
        setZoomSrc(null)
        setZoomIn(false)
        return
      }
      tokenRef.current = 0
      onCloseRef.current()
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || tokenRef.current !== id) return
      e.preventDefault()
      if (zoomRef.current) {
        if (history.state?.nvZoom) history.back()
        else {
          zoomRef.current = null
          setZoomSrc(null)
          setZoomIn(false)
        }
        return
      }
      if (history.state?.nvDetalle === id) history.back()
      else onCloseRef.current()
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
      const token = id
      window.setTimeout(() => {
        const st = history.state
        if (st?.nvDetalle !== token) return
        history.go(st.nvZoom ? -2 : -1)
      }, 0)
    }
  }, [])

  // Cuántos pasos de historial ocupa el detalle (sheet + foto grande).
  function pasosAbiertos(): number {
    const st = history.state
    if (st?.nvDetalle !== tokenRef.current) return 0
    return st.nvZoom ? 2 : 1
  }

  // Cierra el sheet (botón atrás incluido) y después corre la acción, para que
  // editar/agregar no quede tapado por el detalle.
  function alCerrar(fn?: () => void) {
    if (!fn) return
    const pasos = pasosAbiertos()
    if (pasos > 0) {
      const onPop = () => {
        window.removeEventListener('popstate', onPop)
        fn()
      }
      window.addEventListener('popstate', onPop)
      history.go(-pasos)
      return
    }
    onCloseRef.current()
    fn()
  }

  function cerrar() {
    const pasos = pasosAbiertos()
    if (pasos > 0) history.go(-pasos)
    else onCloseRef.current()
  }

  function abrirZoom(src: string) {
    const already = zoomRef.current != null
    zoomRef.current = src
    setZoomSrc(src)
    setZoomIn(false)
    if (!already && tokenRef.current && !history.state?.nvZoom) {
      history.pushState({ nvDetalle: tokenRef.current, nvZoom: true }, '')
    }
  }
  function cerrarZoom() {
    // La X está adentro del fondo que también cierra: un segundo back en el
    // mismo click se llevaría el sheet junto con la foto.
    if (navLock.current) return
    if (history.state?.nvZoom) {
      navLock.current = true
      history.back()
      return
    }
    zoomRef.current = null
    setZoomSrc(null)
    setZoomIn(false)
  }

  const prio = PRIO_LABEL[deseo.prioridad] ?? deseo.prioridad
  const acc = acciones ?? {}

  const ui = (
    <div onClick={(e) => e.stopPropagation()}>
      <div className="nv-det-bg" onClick={cerrar}>
        <div
          ref={dialogRef}
          className="nv-det"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="nv-det-bar">
            <span className="nv-det-grab" aria-hidden />
            <button type="button" className="nv-det-x" onClick={cerrar} aria-label="Cerrar">
              ✕
            </button>
          </div>
          <div className="nv-det-scroll">
            {hero && (
              <>
                <button type="button" className="nv-det-foto" onClick={() => abrirZoom(hero)} aria-label="Ver la foto grande">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={hero} alt={deseo.titulo} />
                </button>
                <p className="nv-det-foto-hint">Tocá la foto para verla grande</p>
              </>
            )}

            <h2 id={titleId} className="nv-det-title">{deseo.titulo}</h2>
            <div className="nv-det-meta">
              <span className={`nv-prio nv-prio--${deseo.prioridad}`}>{prio}</span>
              {deseo.para && (
                <span className="nv-para">
                  <span className="nv-para-av" aria-hidden>{deseo.para.emoji || inicial(deseo.para.nombre)}</span>
                  Para {deseo.para.nombre}
                </span>
              )}
            </div>
            {deseo.nota && <p className="nv-det-nota">{deseo.nota}</p>}
            {principal?.precio != null && (
              <p className="nv-det-precio">{fmtMoney(principal.precio, principal.moneda)}</p>
            )}

            {!varias && principal?.link && (
              <div className="nv-det-links">
                <a className="nv-btn nv-btn--sm" href={principal.link} target="_blank" rel="noopener noreferrer">
                  <IconExternal size={15} /> {linkHost(principal.link)}
                </a>
              </div>
            )}
            {!varias && principal?.nota && principal.nota !== deseo.nota && (
              <p className="nv-det-nota">{principal.nota}</p>
            )}
            {!varias && principal?.titulo && principal.titulo !== deseo.titulo && (
              <p className="nv-det-nota">{principal.titulo}</p>
            )}

            {deseo.opciones.length === 0 && (
              <p className="nv-dg-empty">Sin opciones todavía.</p>
            )}

            {varias && (
              <>
                <h3 className="nv-det-sec">Opciones</h3>
                {deseo.opciones.map((o) => (
                  <OpcionDetalle
                    key={o.id}
                    opcion={o}
                    onZoom={o.imagenUrl ? () => abrirZoom(o.imagenUrl!) : undefined}
                    onElegir={acc.onChooseOpcion && !o.principal ? () => acc.onChooseOpcion!(o.id) : undefined}
                    onEditar={acc.onEditOpcion ? () => alCerrar(() => acc.onEditOpcion!(o.id)) : undefined}
                    onBorrar={acc.onDeleteOpcion ? () => acc.onDeleteOpcion!(o.id) : undefined}
                    onActualizar={acc.onRefreshOpcion && o.link ? () => acc.onRefreshOpcion!(o.id) : undefined}
                  />
                ))}
              </>
            )}

            {(acc.onEdit || acc.onDelete || acc.onAddOpcion || acc.onOpenLista) && (
              <div className="nv-det-actions">
                {acc.onEdit && (
                  <button type="button" className="nv-btn nv-btn--block" onClick={() => alCerrar(acc.onEdit)}>
                    <IconPencil size={16} /> Editar deseo
                  </button>
                )}
                {acc.onAddOpcion && (
                  <button type="button" className="nv-btn nv-btn--block" onClick={() => alCerrar(acc.onAddOpcion)}>
                    <IconPlus size={16} /> Agregar opción
                  </button>
                )}
                {acc.onOpenLista && deseo.para && (
                  <button type="button" className="nv-btn nv-btn--ghost nv-btn--block" onClick={() => alCerrar(acc.onOpenLista)}>
                    Ver la lista de {deseo.para.nombre}
                  </button>
                )}
                {acc.onDelete && (
                  <button type="button" className="nv-btn nv-btn--danger nv-btn--block" onClick={acc.onDelete}>
                    <IconTrash size={16} /> Borrar deseo
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {zoomSrc && (
        <div className="nv-zoom" role="dialog" aria-modal="true" aria-label="Foto" onClick={cerrarZoom}>
          <button
            type="button"
            className="nv-zoom-x"
            aria-label="Cerrar foto"
            onClick={(e) => { e.stopPropagation(); cerrarZoom() }}
          >
            ✕
          </button>
          <div className={`nv-zoom-frame${zoomIn ? ' is-in' : ''}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={zoomSrc}
              alt={deseo.titulo}
              onClick={(e) => { e.stopPropagation(); setZoomIn((z) => !z) }}
            />
          </div>
          <p className="nv-zoom-hint">{zoomIn ? 'Tocá de nuevo para achicar' : 'Tocá la foto para agrandar'}</p>
        </div>
      )}
    </div>
  )

  return createPortal(ui, document.body)
}

function OpcionDetalle({
  opcion: o,
  onZoom,
  onElegir,
  onEditar,
  onBorrar,
  onActualizar,
}: {
  opcion: DetalleOpcion
  onZoom?: () => void
  onElegir?: () => void
  onEditar?: () => void
  onBorrar?: () => void
  onActualizar?: () => void
}) {
  return (
    <div className="nv-det-op">
      <div className="nv-det-op-top">
        {o.imagenUrl && onZoom && (
          <button type="button" className="nv-det-op-thumb" onClick={onZoom} aria-label={`Ver foto de ${nombreOpcion(o)}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={o.imagenUrl} alt="" />
          </button>
        )}
        <div className="nv-det-op-body">
          <div className="nv-det-op-title">
            {o.letra}. {nombreOpcion(o)}
          </div>
          {o.precio != null && <div className="nv-det-op-precio">{fmtMoney(o.precio, o.moneda)}</div>}
          <div className="nv-deseo-sub">
            {o.principal && <span className="nv-opcion-badge">Principal</span>}
          </div>
          {o.nota && <div className="nv-det-op-nota">{o.nota}</div>}
        </div>
      </div>
      <div className="nv-det-op-actions">
        {o.link && (
          <a className="nv-btn nv-btn--sm" href={o.link} target="_blank" rel="noopener noreferrer">
            <IconExternal size={14} /> {linkHost(o.link)}
          </a>
        )}
        {onElegir && (
          <button type="button" className="nv-btn nv-btn--sm" onClick={onElegir}>Elegir como principal</button>
        )}
        {onActualizar && (
          <button type="button" className="nv-btn nv-btn--sm" onClick={onActualizar} title="Actualizar precio e imagen del link">
            <IconRefresh size={14} /> Actualizar
          </button>
        )}
        {onEditar && (
          <button type="button" className="nv-btn nv-btn--sm" onClick={onEditar}>
            <IconPencil size={14} /> Editar
          </button>
        )}
        {onBorrar && (
          <button type="button" className="nv-btn nv-btn--sm nv-btn--danger" onClick={onBorrar}>
            <IconTrash size={14} /> Borrar
          </button>
        )}
      </div>
    </div>
  )
}
