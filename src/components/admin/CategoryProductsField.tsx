'use client'

import {
  toast,
  UploadInput,
  useAllFormFields,
  useConfig,
  useDocumentInfo,
  useField,
  useForm,
  useFormFields,
  useFormModified,
  useLocale,
} from '@payloadcms/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAdminText } from './useAdminText'

type Media = { id: number }
type Value = Media | number | null | undefined
type Row = {
  id?: number
  title?: string | null
  _status?: 'draft' | 'published' | null
  image?: Value
  imageMobile?: Value
}
type Field = 'image' | 'imageMobile'

const TEXT = {
  en: {
    image: 'Image',
    imageMobile: 'Image (mobile)',
    thisProduct: 'This product',
    thisProductHint: 'Saved with this form (Save draft / Publish).',
    draft: 'Draft',
    published: 'Published',
    otherHint: 'Saved at once as a draft of this product.',
    needsImage: 'Needs an image before it can be published.',
    publish: 'Publish',
    saved: 'Saved as a draft',
    publishedToast: 'Published',
    failed: 'Could not save',
    add: 'Add product',
    addName: 'Product name',
    addConfirm: 'Add',
    cancel: 'Cancel',
    added: 'Product added as a draft',
  },
  id: {
    image: 'Gambar',
    imageMobile: 'Gambar (HP)',
    thisProduct: 'Produk ini',
    thisProductHint: 'Tersimpan bersama form ini (Simpan draf / Terbitkan).',
    draft: 'Draf',
    published: 'Terbit',
    otherHint: 'Langsung tersimpan sebagai draf produk ini.',
    needsImage: 'Perlu gambar sebelum bisa diterbitkan.',
    publish: 'Terbitkan',
    saved: 'Tersimpan sebagai draf',
    publishedToast: 'Terbit',
    failed: 'Gagal menyimpan',
    add: 'Tambah produk',
    addName: 'Nama produk',
    addConfirm: 'Tambah',
    cancel: 'Batal',
    added: 'Produk ditambahkan sebagai draf',
  },
}

const mediaId = (value: Value): number | undefined =>
  value && typeof value === 'object' ? value.id : (value ?? undefined)

/** What UploadInput reports: the new file's id, or null once removed. */
const picked = (value: unknown): number | null => {
  if (value && typeof value === 'object') {
    const v = value as { id?: number; value?: { id?: number } | number }
    return v.id ?? (typeof v.value === 'object' ? (v.value?.id ?? null) : (v.value ?? null))
  }
  return typeof value === 'number' ? value : null
}

/**
 * Product form, "Products in this category": one list of the products of the
 * chosen category, in the order of their cards, each with its Image and Image
 * (mobile) in the form's own upload fields — as the Visual editor's tab list.
 *
 * This product's own image fields are hidden in the form (their values still
 * save with it) and shown here, in its place in the list; they save with the
 * form. The other products save at once as drafts of themselves, and a
 * complete draft can be published from its row.
 */
export function CategoryProductsField() {
  const t = useAdminText(TEXT)
  const { config } = useConfig()
  const locale = useLocale()
  const { id: selfId, lastUpdateTime } = useDocumentInfo()
  const title = useFormFields(([fields]) => fields?.title?.value) as string | null | undefined
  const category = useFormFields(([fields]) => fields?.category?.value) as
    number | string | { id: number | string } | null | undefined
  const categoryId = typeof category === 'object' && category ? category.id : category

  // This product's own fields (hidden in the form), shown in its row.
  const own = {
    image: useField<Value>({ path: 'image' }),
    imageMobile: useField<Value>({ path: 'imageMobile' }),
  }

  const api = `${config.serverURL}${config.routes.api}`
  const [loaded, setLoaded] = useState<{ for: string; rows: Row[] } | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const key = categoryId ? `${categoryId}:${locale.code}` : null
  const fetched = key && loaded?.for === key ? loaded.rows : null

  useEffect(() => {
    if (!categoryId || !key) return
    let active = true
    const query = new URLSearchParams({
      'where[category][equals]': String(categoryId),
      sort: '_order',
      limit: '100',
      depth: '1',
      draft: 'true',
      locale: locale.code,
    })
    fetch(`${api}/products?${query}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => active && setLoaded({ for: key, rows: (res?.docs ?? []) as Row[] }))
      .catch(() => active && setLoaded({ for: key, rows: [] }))
    return () => {
      active = false
    }
  }, [api, categoryId, key, locale.code, lastUpdateTime])

  /** Saves one change to another product (a draft, or published) and updates its row. */
  const save = useCallback(
    async (id: number, data: Record<string, unknown>, publish = false) => {
      setBusy(id)
      try {
        const query = new URLSearchParams({ depth: '1', locale: locale.code })
        let body: Record<string, unknown> = data
        if (publish) {
          // Goes live as its latest draft, both languages: the draft is read whole first.
          const read = await fetch(`${api}/products/${id}?draft=true&depth=0&locale=all`, {
            credentials: 'include',
          })
          if (!read.ok) {
            toast.error(t.failed)
            return
          }
          const { id: _id, createdAt, updatedAt, _order, ...latest } = await read.json()
          void [_id, createdAt, updatedAt, _order]
          body = { ...latest, ...data, _status: 'published' }
          query.set('locale', 'all')
          // Only this one: "Publish changes" of the form publishes the others, a row's Publish doesn't.
          query.set('only', 'true')
        } else {
          query.set('draft', 'true')
        }
        const res = await fetch(`${api}/products/${id}?${query}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        const json = await res.json()
        if (!res.ok) {
          toast.error(json?.errors?.[0]?.message ?? t.failed)
          return
        }
        setLoaded((prev) =>
          prev
            ? {
                ...prev,
                rows: prev.rows.map((row) =>
                  row.id === id
                    ? // locale 'all' answers texts per language: only the status is taken then.
                      publish
                      ? { ...row, _status: (json.doc as Row)._status }
                      : { ...row, ...(json.doc as Row) }
                    : row,
                ),
              }
            : prev,
        )
        toast.success(publish ? t.publishedToast : t.saved)
      } catch {
        toast.error(t.failed)
      } finally {
        setBusy(null)
      }
    },
    [api, locale.code, t],
  )

  /** A new product of this category, a draft: it needs an image before it can be published. */
  const add = async () => {
    const name = adding?.trim()
    if (!name || !categoryId) return
    setCreating(true)
    try {
      const query = new URLSearchParams({ depth: '1', locale: locale.code, draft: 'true' })
      const res = await fetch(`${api}/products?${query}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: name, category: categoryId, _status: 'draft' }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json?.errors?.[0]?.message ?? t.failed)
        return
      }
      setLoaded((prev) => (prev ? { ...prev, rows: [...prev.rows, json.doc as Row] } : prev))
      setAdding(null)
      toast.success(t.added)
    } catch {
      toast.error(t.failed)
    } finally {
      setCreating(false)
    }
  }

  // Stable identity: the picker reloads its list whenever this changes.
  const filterOptions = useMemo(() => ({ media: { mimeType: { contains: 'image/' } } }), [])

  // The category's products in card order, this one among them. A product not
  // saved yet (or before the list is loaded) is the only row.
  const selfRow: Row = { id: selfId as number | undefined }
  const rows: Row[] =
    fetched && fetched.some((row) => row.id === selfId) ? fetched : [selfRow, ...(fetched ?? [])]

  // "Publish changes" stays on while another product of the category waits as a
  // complete draft (it publishes them), and goes off again once none does.
  const pending = (fetched ?? []).some(
    (row) => row.id !== selfId && row._status !== 'published' && mediaId(row.image) !== undefined,
  )
  const { setModified } = useForm()
  const modified = useFormModified()
  const [fields] = useAllFormFields()
  const values = JSON.stringify(Object.entries(fields).map(([name, field]) => [name, field.value]))
  const forced = useRef<string | null>(null)
  useEffect(() => {
    if (pending && !modified) {
      forced.current = values
      setModified(true)
    } else if (!pending && forced.current !== null && modified) {
      // Only what we switched on: nothing in the form was edited since.
      if (forced.current === values) setModified(false)
      forced.current = null
    }
  }, [pending, modified, values, setModified])

  const picture = (row: Row, field: Field, self: boolean) => (
    <UploadInput
      path={self ? field : `categoryProducts.${row.id}.${field}`}
      relationTo="media"
      allowCreate
      api={config.routes.api}
      serverURL={config.serverURL}
      label={field === 'image' ? t.image : t.imageMobile}
      required={field === 'image'}
      filterOptions={filterOptions}
      value={mediaId(self ? own[field].value : row[field])}
      showError={self ? own[field].showError : false}
      readOnly={!self && busy === row.id}
      onChange={(value) =>
        self
          ? own[field].setValue(picked(value))
          : void save(row.id as number, { [field]: picked(value) })
      }
    />
  )

  return (
    <div className="falah-cat-products field-type">
      {rows.map((row) => {
        const self = row.id === selfId
        const complete = mediaId(row.image) !== undefined
        const draft = row._status !== 'published'
        return (
          <div className={`falah-cat-products__row${self ? ' is-self' : ''}`} key={row.id ?? 'new'}>
            <div className="falah-cat-products__head">
              {self ? (
                <span className="falah-cat-products__name">{title || row.title || '…'}</span>
              ) : (
                <a
                  className="falah-cat-products__name"
                  href={`${config.routes.admin}/collections/products/${row.id}/form`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {row.title || `#${row.id}`}
                </a>
              )}
              {self ? (
                <span className="falah-cat-products__status is-self" title={t.thisProductHint}>
                  {t.thisProduct}
                </span>
              ) : (
                <span
                  className={`falah-cat-products__status${draft ? ' is-draft' : ''}`}
                  title={t.otherHint}
                >
                  {draft ? t.draft : t.published}
                </span>
              )}
              {!self && draft && complete && (
                <button
                  type="button"
                  className="falah-cat-products__publish"
                  disabled={busy === row.id}
                  onClick={() => save(row.id as number, {}, true)}
                >
                  {t.publish}
                </button>
              )}
              {!self && draft && !complete && (
                <span className="falah-cat-products__hint">{t.needsImage}</span>
              )}
            </div>
            <div className="falah-cat-products__images">
              {picture(row, 'image', self)}
              {picture(row, 'imageMobile', self)}
            </div>
          </div>
        )
      })}
      {categoryId && selfId && (
        <div className="falah-cat-products__add">
          {adding === null ? (
            <button
              type="button"
              className="falah-cat-products__publish"
              onClick={() => setAdding('')}
            >
              + {t.add}
            </button>
          ) : (
            <>
              <input
                className="falah-cat-products__add-input"
                autoFocus
                value={adding}
                placeholder={t.addName}
                maxLength={80}
                disabled={creating}
                onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void add()
                  }
                  if (e.key === 'Escape') setAdding(null)
                }}
              />
              <button
                type="button"
                className="falah-cat-products__publish"
                disabled={creating || !adding.trim()}
                onClick={() => void add()}
              >
                {t.addConfirm}
              </button>
              <button
                type="button"
                className="falah-cat-products__cancel"
                onClick={() => setAdding(null)}
              >
                {t.cancel}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
