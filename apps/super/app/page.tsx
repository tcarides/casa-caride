'use client'
import { apiFetch } from '@/lib/api'
import { confirmDeleteList } from '@/lib/delete-list'

import {
  useCallback, useEffect, useRef, useState,
  type Dispatch, type SetStateAction, type FormEvent, type ReactNode,
} from 'react'
import type {
  AppState, Category, DirectoryUser, EditForm, Group, Item, ListSummary, Share,
} from '@/lib/types'

const POLL_MS = 4000
const NO_CAT = '__none__'

const norm = (s: string): string =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')

export default function Home() {
  const [categories, setCategories] = useState<Category[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loaded, setLoaded] = useState(false)
  const [view, setView] = useState<'lista' | 'catalogo'>('lista')
  const [draft, setDraft] = useState('')
  const [draftCat, setDraftCat] = useState('')
  const [catQuery, setCatQuery] = useState('')
  const [listQuery, setListQuery] = useState('')
  const [hideChecked, setHideChecked] = useState(false)
  const [reordering, setReordering] = useState(false)
  const [editing, setEditing] = useState<Item | null>(null) // item en edición
  // ---------- listas ----------
  const [lists, setLists] = useState<ListSummary[]>([])
  const [current, setCurrent] = useState<ListSummary | null>(null)
  const [shares, setShares] = useState<Share[]>([])
  const [sharingOpen, setSharingOpen] = useState(false)
  const listIdRef = useRef<number | null>(null) // lista activa (para el poll)
  const pending = useRef(0)

  // ---------- carga + sincronización ----------
  const fetchState = useCallback(async () => {
    if (pending.current > 0) return
    try {
      const q = listIdRef.current ? `?list=${listIdRef.current}` : ''
      const res = await apiFetch(`/api/state${q}`, { cache: 'no-store' })
      if (!res.ok) return
      const data = (await res.json()) as AppState
      if (pending.current === 0) {
        setCategories(data.categories || [])
        setItems(data.items || [])
        setLists(data.lists || [])
        setShares(data.shares || [])
        if (data.list) {
          setCurrent(data.list)
          listIdRef.current = data.list.id
          try {
            localStorage.setItem('super:list', String(data.list.id))
          } catch {
            /* modo privado / sin storage */
          }
        }
      }
    } catch {
      /* sin conexión: reintenta en el próximo poll */
    } finally {
      setLoaded(true)
    }
  }, [])

  // Cambia de lista (propia ↔ compartidas) y recarga al instante.
  const selectList = useCallback(
    (id: number) => {
      if (id === listIdRef.current) return
      listIdRef.current = id
      try {
        localStorage.setItem('super:list', String(id))
      } catch {
        /* sin storage */
      }
      setCurrent(lists.find((l) => l.id === id) ?? null)
      setCategories([])
      setItems([])
      setShares([])
      setView('lista')
      setLoaded(false)
      fetchState()
    },
    [lists, fetchState]
  )

  useEffect(() => {
    // Arranca en la última lista elegida (si el server no la autoriza, cae en la propia).
    try {
      const saved = Number(localStorage.getItem('super:list'))
      if (Number.isFinite(saved) && saved > 0) listIdRef.current = saved
    } catch {
      /* sin storage */
    }
    fetchState()
    const id = setInterval(fetchState, POLL_MS)
    const onFocus = () => fetchState()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [fetchState])

  async function mutate(fn: () => Promise<void>) {
    pending.current += 1
    try {
      await fn()
    } catch {
      await fetchState()
    } finally {
      pending.current -= 1
    }
  }

  // ---------- items ----------
  function patchLocal(id: Item['id'], changes: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...changes } : i)))
  }

  async function patchItem(item: Item, payload: Partial<Item>, optimistic?: Partial<Item>) {
    patchLocal(item.id, optimistic ?? payload)
    await mutate(async () => {
      const res = await apiFetch(`/api/items/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('patch')
    })
  }

  const setNeeded = (item: Item, needed: boolean) =>
    patchItem(item, { needed }, needed ? { needed } : { needed, checked: false })
  const setChecked = (item: Item, checked: boolean) => patchItem(item, { checked }, { checked })
  const setQuantity = (item: Item, quantity: number) => {
    const q = Math.max(1, Math.min(99, quantity))
    return patchItem(item, { quantity: q }, { quantity: q })
  }

  async function saveEdit(item: Item, form: EditForm) {
    const name = form.name.trim()
    if (!name) return
    const categoryId = form.categoryId ? Number(form.categoryId) : null
    const quantity = Math.max(1, Math.min(99, Number(form.quantity) || 1))
    const note = form.note.trim()
    setEditing(null)
    await patchItem(
      item,
      { name, categoryId, quantity, note },
      { name, categoryId, quantity, note: note || null }
    )
  }

  async function addItem(e: FormEvent) {
    e.preventDefault()
    const name = draft.trim()
    if (!name) return
    setDraft('')
    const categoryId = draftCat ? Number(draftCat) : null
    const tempId = 'tmp-' + Date.now()
    setItems((prev) => [
      ...prev,
      { id: tempId, name, categoryId, needed: true, checked: false, quantity: 1, note: null },
    ])
    await mutate(async () => {
      const res = await apiFetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, categoryId, needed: true, listId: listIdRef.current }),
      })
      if (!res.ok) throw new Error('add')
      const saved = (await res.json()) as Item
      setItems((prev) => prev.map((i) => (i.id === tempId ? saved : i)))
    })
  }

  async function deleteItem(item: Item) {
    if (!confirm(`¿Eliminar "${item.name}" del catálogo?`)) return
    setEditing(null)
    setItems((prev) => prev.filter((i) => i.id !== item.id))
    if (typeof item.id === 'string' && item.id.startsWith('tmp-')) return
    await mutate(async () => {
      const res = await apiFetch(`/api/items/${item.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('delete')
    })
  }

  // ---------- categorías ----------
  async function addCategory() {
    const name = prompt('Nombre de la nueva sección:')
    if (name == null) return
    const clean = name.trim()
    if (!clean) return
    await mutate(async () => {
      const res = await apiFetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean, listId: listIdRef.current }),
      })
      if (!res.ok) throw new Error('cat')
      const cat = (await res.json()) as Category
      setCategories((prev) => [...prev, cat])
    })
  }

  async function renameCategory(cat: { id: number; name: string }) {
    const next = prompt('Renombrar sección:', cat.name)
    if (next == null) return
    const name = next.trim()
    if (!name || name === cat.name) return
    setCategories((prev) => prev.map((c) => (c.id === cat.id ? { ...c, name } : c)))
    await mutate(async () => {
      const res = await apiFetch(`/api/categories/${cat.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      if (!res.ok) throw new Error('rename-cat')
    })
  }

  async function moveCategory(catId: number, dir: 'up' | 'down') {
    const idx = categories.findIndex((c) => c.id === catId)
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1
    if (idx < 0 || swapIdx < 0 || swapIdx >= categories.length) return
    const a = categories[idx]
    const b = categories[swapIdx]
    const next = [...categories]
    next[idx] = { ...b, position: a.position }
    next[swapIdx] = { ...a, position: b.position }
    setCategories(next)
    await mutate(async () => {
      await Promise.all([
        apiFetch(`/api/categories/${a.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ position: b.position }),
        }),
        apiFetch(`/api/categories/${b.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ position: a.position }),
        }),
      ])
    })
  }

  // ---------- compartir / renombrar ----------
  async function renameMyList(name: string) {
    const clean = name.trim()
    if (!clean || !current?.mine || clean === current.name) return
    setCurrent((c) => (c ? { ...c, name: clean } : c))
    setLists((prev) => prev.map((l) => (l.id === current.id ? { ...l, name: clean } : l)))
    await mutate(async () => {
      const res = await apiFetch('/api/list', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listId: current.id, name: clean }),
      })
      if (!res.ok) throw new Error('rename-list')
    })
  }

  async function addShare(user: DirectoryUser) {
    if (!current?.mine) return
    setShares((prev) =>
      prev.some((s) => s.email === user.email) ? prev : [...prev, user]
    )
    await mutate(async () => {
      const res = await apiFetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listId: current.id, email: user.email, name: user.name }),
      })
      if (!res.ok) throw new Error('share')
      const data = (await res.json()) as { shares: Share[] }
      setShares(data.shares || [])
    })
  }

  async function removeShare(email: string) {
    if (!current?.mine) return
    setShares((prev) => prev.filter((s) => s.email !== email))
    await mutate(async () => {
      const res = await apiFetch(
        `/api/share?list=${current.id}&email=${encodeURIComponent(email)}`,
        { method: 'DELETE' }
      )
      if (!res.ok) throw new Error('unshare')
      const data = (await res.json()) as { shares: Share[] }
      setShares(data.shares || [])
    })
  }

  // ---------- borrar la lista y empezar de cero (solo el dueño) ----------
  async function deleteMyList() {
    if (!current?.mine || listIdRef.current == null) return
    const pregunta = confirmDeleteList(
      current.name,
      shares.map((s) => s.name),
    )
    if (!confirm(pregunta)) return
    const id = current.id
    pending.current += 1
    let failed = false
    try {
      const res = await apiFetch(`/api/list?list=${id}`, { method: 'DELETE' })
      if (!res.ok) {
        failed = true
        let code: string | undefined
        try {
          code = ((await res.json()) as { code?: string }).code
        } catch {
          /* cuerpo vacío */
        }
        if (code !== 'view_as_readonly') {
          alert(
            res.status === 403
              ? 'Solo quien creó la lista puede borrarla.'
              : 'No se pudo borrar la lista. Probá de nuevo.',
          )
        }
      } else {
        const data = (await res.json()) as { list?: ListSummary; lists?: ListSummary[] }
        if (!data.list) throw new Error('delete-list')
        listIdRef.current = data.list.id
        try {
          localStorage.setItem('super:list', String(data.list.id))
        } catch {
          /* sin storage */
        }
        setCurrent({ ...data.list, mine: true })
        setLists(data.lists ?? [{ ...data.list, mine: true }])
        setShares([])
        setItems([])
        setCategories([])
        setEditing(null)
        setSharingOpen(false)
        setView('lista')
      }
    } catch {
      failed = true
      alert('No se pudo borrar la lista. Probá de nuevo.')
    } finally {
      pending.current -= 1
    }
    if (failed) fetchState()
  }

  // ---------- reset ----------
  async function resetTrip() {
    if (!confirm('¿Terminar la compra? Se va a vaciar la lista (el catálogo queda).')) return
    setItems((prev) => prev.map((i) => ({ ...i, needed: false, checked: false })))
    await mutate(async () => {
      const res = await apiFetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'trip', listId: listIdRef.current }),
      })
      if (!res.ok) throw new Error('reset')
    })
  }

  async function uncheckAll() {
    setItems((prev) => prev.map((i) => ({ ...i, checked: false })))
    await mutate(async () => {
      const res = await apiFetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'checked', listId: listIdRef.current }),
      })
      if (!res.ok) throw new Error('uncheck')
    })
  }

  // ---------- agrupado ----------
  function groupItems(list: Item[]): Group[] {
    const byCat = new Map<string, Item[]>()
    for (const it of list) {
      const key = it.categoryId == null ? NO_CAT : String(it.categoryId)
      if (!byCat.has(key)) byCat.set(key, [])
      byCat.get(key)!.push(it)
    }
    const groups: Group[] = []
    for (const cat of categories) {
      const arr = byCat.get(String(cat.id))
      if (arr && arr.length) groups.push({ id: cat.id, name: cat.name, items: arr })
    }
    const none = byCat.get(NO_CAT)
    if (none && none.length) groups.push({ id: null, name: 'Sin categoría', items: none })
    return groups
  }

  const neededItems = items.filter((i) => i.needed)
  const boughtCount = neededItems.filter((i) => i.checked).length

  let listSource = hideChecked ? neededItems.filter((i) => !i.checked) : neededItems
  if (listQuery) listSource = listSource.filter((i) => norm(i.name).includes(norm(listQuery)))
  const listaGroups = groupItems(listSource)

  const catFiltered = catQuery
    ? items.filter((i) => norm(i.name).includes(norm(catQuery)))
    : items
  const catalogGroups = groupItems(catFiltered)

  // ---------- resumen ----------
  let summary = 'Cargando…'
  if (loaded) {
    if (view === 'lista') {
      if (neededItems.length === 0)
        summary = 'Lista vacía — marcá productos en el Catálogo'
      else if (boughtCount === neededItems.length) summary = '¡Compra completa! 🎉'
      else summary = `${boughtCount} de ${neededItems.length} comprados`
    } else {
      summary = `${items.length} productos · ${neededItems.length} en la lista`
    }
  }

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <div className="casa-headrow">
            <div className="casa-title">
              <h1>Lista del súper</h1>
              <p className="summary">{summary}</p>
            </div>
          </div>

          {current && (
            <>
              <div className="list-bar">
                <ListSwitcher lists={lists} current={current} onSelect={selectList} />
                {current.mine ? (
                  <button
                    type="button"
                    className="share-btn"
                    onClick={() => setSharingOpen(true)}
                  >
                    <span aria-hidden>👥</span>
                    Compartir{shares.length ? ` · ${shares.length}` : ''}
                  </button>
                ) : (
                  <span className="shared-badge" title={`Lista de ${current.ownerName}`}>
                    Compartida por {current.ownerName}
                  </span>
                )}
              </div>
              {current.mine && (
                <button type="button" className="list-reset" onClick={deleteMyList}>
                  Borrar lista y empezar de nuevo
                </button>
              )}
            </>
          )}

          <div className="tabs" role="tablist">
            <button
              className={'tab' + (view === 'lista' ? ' active' : '')}
              onClick={() => setView('lista')}
            >
              Lista{neededItems.length ? ` · ${neededItems.length}` : ''}
            </button>
            <button
              className={'tab' + (view === 'catalogo' ? ' active' : '')}
              onClick={() => setView('catalogo')}
            >
              Catálogo
            </button>
          </div>
        </div>
      </header>

      <main>
        {view === 'lista' ? (
          <ListaView
            groups={listaGroups}
            loaded={loaded}
            query={listQuery}
            setQuery={setListQuery}
            hasItems={neededItems.length > 0}
            hideChecked={hideChecked}
            setHideChecked={setHideChecked}
            boughtCount={boughtCount}
            onToggle={(it) => setChecked(it, !it.checked)}
            onRemove={(it) => setNeeded(it, false)}
            onQty={setQuantity}
            onEdit={setEditing}
          />
        ) : (
          <CatalogoView
            groups={catalogGroups}
            categories={categories}
            loaded={loaded}
            draft={draft}
            setDraft={setDraft}
            draftCat={draftCat}
            setDraftCat={setDraftCat}
            query={catQuery}
            setQuery={setCatQuery}
            reordering={reordering}
            setReordering={setReordering}
            onAdd={addItem}
            onAddCategory={addCategory}
            onRenameCategory={renameCategory}
            onMoveCategory={moveCategory}
            onToggleNeeded={(it) => setNeeded(it, !it.needed)}
            onEdit={setEditing}
            onQty={setQuantity}
          />
        )}
      </main>

      {view === 'lista' && neededItems.length > 0 && (
        <footer className="app-footer">
          <button className="footer-btn" onClick={uncheckAll} disabled={boughtCount === 0}>
            Destildar comprados
          </button>
          <button className="footer-btn danger" onClick={resetTrip}>
            Terminar compra
          </button>
        </footer>
      )}

      {editing && (
        <EditModal
          item={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSave={saveEdit}
          onDelete={deleteItem}
        />
      )}

      {sharingOpen && current?.mine && (
        <ShareModal
          list={current}
          shares={shares}
          onClose={() => setSharingOpen(false)}
          onAdd={addShare}
          onRemove={removeShare}
          onRename={renameMyList}
        />
      )}
    </>
  )
}

// ===================== Selector de listas =====================
function ListSwitcher({
  lists, current, onSelect,
}: {
  lists: ListSummary[]
  current: ListSummary
  onSelect: (id: number) => void
}) {
  if (lists.length <= 1) {
    return <span className="list-name" title={current.name}>{current.name}</span>
  }
  return (
    <div className="list-switch">
      <select
        className="list-select"
        value={current.id}
        onChange={(e) => onSelect(Number(e.target.value))}
        aria-label="Elegir lista"
      >
        {lists.map((l) => (
          <option key={l.id} value={l.id}>
            {l.mine ? l.name : `${l.name} · ${l.ownerName}`}
          </option>
        ))}
      </select>
    </div>
  )
}

// ===================== Cantidad =====================
function QtyStepper({ item, onQty }: { item: Item; onQty: (item: Item, quantity: number) => void }) {
  return (
    <div className="qty" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="qty-btn"
        aria-label="Restar"
        disabled={item.quantity <= 1}
        onClick={() => onQty(item, item.quantity - 1)}
      >
        −
      </button>
      <span className="qty-num">{item.quantity}</span>
      <button
        type="button"
        className="qty-btn"
        aria-label="Sumar"
        onClick={() => onQty(item, item.quantity + 1)}
      >
        +
      </button>
    </div>
  )
}

// ===================== Buscador =====================
function SearchBox({
  query, setQuery, placeholder,
}: {
  query: string
  setQuery: Dispatch<SetStateAction<string>>
  placeholder: string
}) {
  return (
    <div className="search-wrap">
      <span className="search-icon" aria-hidden>🔍</span>
      <input
        className="search-input"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        aria-label="Buscar producto"
      />
      {query && (
        <button className="search-clear" aria-label="Limpiar" onClick={() => setQuery('')}>
          ✕
        </button>
      )}
    </div>
  )
}

// ===================== Vista LISTA =====================
interface ListaViewProps {
  groups: Group[]
  loaded: boolean
  query: string
  setQuery: Dispatch<SetStateAction<string>>
  hasItems: boolean
  hideChecked: boolean
  setHideChecked: Dispatch<SetStateAction<boolean>>
  boughtCount: number
  onToggle: (it: Item) => void
  onRemove: (it: Item) => void
  onQty: (item: Item, quantity: number) => void
  onEdit: (it: Item) => void
}

function ListaView({
  groups,
  loaded,
  query,
  setQuery,
  hasItems,
  hideChecked,
  setHideChecked,
  boughtCount,
  onToggle,
  onRemove,
  onQty,
  onEdit,
}: ListaViewProps) {
  let emptyMsg: ReactNode = null
  if (loaded && groups.length === 0) {
    if (query) emptyMsg = 'No hay productos que coincidan.'
    else if (hideChecked && hasItems)
      emptyMsg = '¡Todo lo que falta ya está comprado! 🎉'
    else
      emptyMsg = (
        <>
          Todavía no marcaste nada para comprar.
          <br />
          Andá a <strong>Catálogo</strong> y tocá lo que necesitás.
        </>
      )
  }

  return (
    <>
      {hasItems && (
        <>
          <SearchBox query={query} setQuery={setQuery} placeholder="Buscar en la lista…" />
          <button
            type="button"
            className={'toggle-chip' + (hideChecked ? ' active' : '')}
            onClick={() => setHideChecked((v) => !v)}
          >
            <span className="toggle-dot" />
            {hideChecked ? 'Mostrando solo lo que falta' : 'Ocultar comprados'}
            {boughtCount > 0 && <span className="toggle-badge">{boughtCount}</span>}
          </button>
        </>
      )}

      {emptyMsg && <p className="empty-state">{emptyMsg}</p>}

      {groups.map((g) => {
        const ordered = [
          ...g.items.filter((i) => !i.checked),
          ...g.items.filter((i) => i.checked),
        ]
        return (
          <section key={g.id ?? 'none'} className="cat-section">
            <h2 className="cat-title">{g.name}</h2>
            <ul className="list">
              {ordered.map((it) => (
                <li key={it.id} className={'list-item' + (it.checked ? ' done' : '')}>
                  <button
                    type="button"
                    className="check"
                    aria-label={it.checked ? 'Desmarcar' : 'Marcar comprado'}
                    onClick={() => onToggle(it)}
                  >
                    {it.checked ? '✓' : ''}
                  </button>
                  <div className="item-main" onClick={() => onToggle(it)}>
                    <span className="name">{it.name}</span>
                    {it.note && <span className="note">{it.note}</span>}
                  </div>
                  <QtyStepper item={it} onQty={onQty} />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Editar"
                    onClick={() => onEdit(it)}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Sacar de la lista"
                    onClick={() => onRemove(it)}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}

// ===================== Vista CATÁLOGO =====================
interface CatalogoViewProps {
  groups: Group[]
  categories: Category[]
  loaded: boolean
  draft: string
  setDraft: Dispatch<SetStateAction<string>>
  draftCat: string
  setDraftCat: Dispatch<SetStateAction<string>>
  query: string
  setQuery: Dispatch<SetStateAction<string>>
  reordering: boolean
  setReordering: Dispatch<SetStateAction<boolean>>
  onAdd: (e: FormEvent) => void
  onAddCategory: () => void
  onRenameCategory: (cat: { id: number; name: string }) => void
  onMoveCategory: (catId: number, dir: 'up' | 'down') => void
  onToggleNeeded: (it: Item) => void
  onEdit: (it: Item) => void
  onQty: (item: Item, quantity: number) => void
}

function CatalogoView({
  groups,
  categories,
  loaded,
  draft,
  setDraft,
  draftCat,
  setDraftCat,
  query,
  setQuery,
  reordering,
  setReordering,
  onAdd,
  onAddCategory,
  onRenameCategory,
  onMoveCategory,
  onToggleNeeded,
  onEdit,
  onQty,
}: CatalogoViewProps) {
  return (
    <>
      <SearchBox query={query} setQuery={setQuery} placeholder="Buscar producto…" />

      <form className="add-form" onSubmit={onAdd} autoComplete="off">
        <input
          className="item-input"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Nuevo producto…"
          aria-label="Nombre del producto"
          enterKeyHint="done"
          maxLength={80}
        />
        <button type="submit" className="add-btn" aria-label="Agregar" disabled={!draft.trim()}>
          +
        </button>
      </form>

      <div className="add-row">
        <select
          className="cat-select"
          value={draftCat}
          onChange={(e) => setDraftCat(e.target.value)}
          aria-label="Categoría del nuevo producto"
        >
          <option value="">Sin categoría</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="button" className="ghost-btn" onClick={onAddCategory}>
          + Sección
        </button>
        <button
          type="button"
          className={'ghost-btn' + (reordering ? ' active' : '')}
          onClick={() => setReordering((v) => !v)}
        >
          {reordering ? 'Listo' : '⇅ Ordenar'}
        </button>
      </div>

      {loaded && groups.length === 0 && (
        <p className="empty-state">
          {query ? 'No hay productos que coincidan.' : 'El catálogo está vacío.'}
        </p>
      )}

      {groups.map((g, gi) => (
        <section key={g.id ?? 'none'} className="cat-section">
          <div className="cat-head">
            <h2 className="cat-title">{g.name}</h2>
            {reordering && g.id != null ? (
              <div className="cat-order">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Subir sección"
                  disabled={gi === 0}
                  onClick={() => onMoveCategory(g.id!, 'up')}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Bajar sección"
                  onClick={() => onMoveCategory(g.id!, 'down')}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Renombrar sección"
                  onClick={() => onRenameCategory({ id: g.id!, name: g.name })}
                >
                  ✎
                </button>
              </div>
            ) : null}
          </div>
          <ul className="list">
            {g.items.map((it) => (
              <li key={it.id} className={'list-item catalog' + (it.needed ? ' needed' : '')}>
                <button
                  type="button"
                  className="check"
                  aria-label={it.needed ? 'Sacar de la lista' : 'Agregar a la lista'}
                  onClick={() => onToggleNeeded(it)}
                >
                  {it.needed ? '✓' : ''}
                </button>
                <div className="item-main" onClick={() => onToggleNeeded(it)}>
                  <span className="name">{it.name}</span>
                  {it.note && <span className="note">{it.note}</span>}
                </div>
                {it.needed && <QtyStepper item={it} onQty={onQty} />}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Editar"
                  onClick={() => onEdit(it)}
                >
                  ✎
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

// ===================== Modal de compartir =====================
interface ShareModalProps {
  list: ListSummary
  shares: Share[]
  onClose: () => void
  onAdd: (user: DirectoryUser) => void
  onRemove: (email: string) => void
  onRename: (name: string) => void
}

function ShareModal({ list, shares, onClose, onAdd, onRemove, onRename }: ShareModalProps) {
  const [dir, setDir] = useState<DirectoryUser[]>([])
  const [dirLoaded, setDirLoaded] = useState(false)
  const [name, setName] = useState(list.name)
  const [email, setEmail] = useState('')

  // Directorio de Casa Caride (endpoint del shell, en la raíz del dominio).
  useEffect(() => {
    let alive = true
    fetch('/api/directory', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((d: DirectoryUser[]) => {
        if (alive) setDir(Array.isArray(d) ? d : [])
      })
      .catch(() => {})
      .finally(() => alive && setDirLoaded(true))
    return () => {
      alive = false
    }
  }, [])

  const sharedEmails = new Set(shares.map((s) => s.email.toLowerCase()))
  // Candidatos: usuarios del directorio que no son el dueño ni ya están compartidos.
  const candidates = dir.filter(
    (u) =>
      u.email.toLowerCase() !== list.ownerEmail.toLowerCase() &&
      !sharedEmails.has(u.email.toLowerCase())
  )

  function addManual(e: FormEvent) {
    e.preventDefault()
    const mail = email.trim().toLowerCase()
    if (!mail || !mail.includes('@')) return
    const match = dir.find((u) => u.email.toLowerCase() === mail)
    onAdd({ email: mail, name: match?.name || mail })
    setEmail('')
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-handle" />
        <h3 className="modal-title">Compartir mi lista</h3>

        <label className="field">
          <span className="field-label">Nombre de la lista</span>
          <input
            className="field-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => onRename(name)}
            maxLength={60}
          />
        </label>

        <div className="field">
          <span className="field-label">Compartida con</span>
          {shares.length === 0 ? (
            <p className="share-empty">Todavía no la compartiste con nadie.</p>
          ) : (
            <ul className="share-list">
              {shares.map((s) => (
                <li key={s.email} className="share-row">
                  <div className="share-who">
                    <span className="share-name">{s.name}</span>
                    <span className="share-mail">{s.email}</span>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost danger small"
                    onClick={() => onRemove(s.email)}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="field">
          <span className="field-label">Agregar a alguien de Casa Caride</span>
          {candidates.length > 0 ? (
            <div className="share-chips">
              {candidates.map((u) => (
                <button
                  key={u.email}
                  type="button"
                  className="share-chip"
                  onClick={() => onAdd(u)}
                >
                  + {u.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="share-empty">
              {dirLoaded ? 'No hay más personas para agregar.' : 'Cargando…'}
            </p>
          )}
          <form className="share-manual" onSubmit={addManual}>
            <input
              className="field-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="…o pegá un email"
              aria-label="Email a invitar"
            />
            <button type="submit" className="btn-ghost small" disabled={!email.trim()}>
              Agregar
            </button>
          </form>
        </div>

        <div className="modal-actions">
          <span className="share-hint">Pueden ver y editar esta lista.</span>
          <button type="button" className="btn-primary" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </div>
  )
}

// ===================== Modal de edición =====================
interface EditModalProps {
  item: Item
  categories: Category[]
  onClose: () => void
  onSave: (item: Item, form: EditForm) => void
  onDelete: (item: Item) => void
}

function EditModal({ item, categories, onClose, onSave, onDelete }: EditModalProps) {
  const [name, setName] = useState(item.name)
  const [categoryId, setCategoryId] = useState(item.categoryId ? String(item.categoryId) : '')
  const [quantity, setQuantity] = useState(item.quantity || 1)
  const [note, setNote] = useState(item.note || '')

  function submit(e: FormEvent) {
    e.preventDefault()
    onSave(item, { name, categoryId, quantity, note })
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-handle" />
        <h3 className="modal-title">Editar producto</h3>
        <form onSubmit={submit}>
          <label className="field">
            <span className="field-label">Nombre</span>
            <input
              className="field-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">Sección</span>
            <select
              className="field-input"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Sin categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <div className="field">
            <span className="field-label">Cantidad</span>
            <div className="qty big">
              <button
                type="button"
                className="qty-btn"
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              >
                −
              </button>
              <span className="qty-num">{quantity}</span>
              <button
                type="button"
                className="qty-btn"
                onClick={() => setQuantity((q) => Math.min(99, q + 1))}
              >
                +
              </button>
            </div>
          </div>

          <label className="field">
            <span className="field-label">Comentario</span>
            <textarea
              className="field-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej: tamaño grande, marca La Serenísima, sin sal…"
              rows={2}
              maxLength={200}
            />
          </label>

          <div className="modal-actions">
            <button type="button" className="btn-ghost danger" onClick={() => onDelete(item)}>
              Eliminar
            </button>
            <div className="modal-actions-right">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn-primary" disabled={!name.trim()}>
                Guardar
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
