'use client'

import {
  toast,
  UploadInput,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useLocale,
} from '@payloadcms/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminText } from './useAdminText'

type Media = {
  id: number
  url?: string | null
  thumbnailURL?: string | null
  filename?: string | null
}
type Row = {
  id: number
  title?: string | null
  _status?: 'draft' | 'published' | null
  image?: Media | number | null
  imageMobile?: Media | number | null
}
type Field = 'image' | 'imageMobile'

const TEXT = {
  en: {
    thisProduct: 'This product',
    help: 'The other products of this category and their images, as its cards show them. Changes are saved at once as drafts of those products.',
    none: 'No other product in this category yet.',
    image: 'Image',
    imageMobile: 'Image (mobile)',
    draft: 'Draft',
    published: 'Published',
    needsImage: 'Needs an image before it can be published.',
    publish: 'Publish',
    saved: 'Saved as a draft',
    published_: 'Published',
    failed: 'Could not save',
  },
  id: {
    thisProduct: 'Produk ini',
    help: 'Produk lain di kategori ini beserta gambarnya, seperti yang tampil di kartunya. Perubahan langsung tersimpan sebagai draf produk itu.',
    none: 'Belum ada produk lain di kategori ini.',
    image: 'Gambar',
    imageMobile: 'Gambar (HP)',
    draft: 'Draf',
    published: 'Terbit',
    needsImage: 'Perlu gambar sebelum bisa diterbitkan.',
    publish: 'Terbitkan',
    saved: 'Tersimpan sebagai draf',
    published_: 'Terbit',
    failed: 'Gagal menyimpan',
  },
}

const mediaId = (value: Row['image']): number | undefined =>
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
 * Product form, "Products in this category" card. `part="self"`: the heading of
 * this product (its image fields, the form's own, follow it). Otherwise, once a
 * category is chosen, the other products of that category with their images, as
 * the Visual editor's tab list shows them. An image
 * picked here is saved at once to that product as a draft (like the form's own
 * autosave); a complete draft can be published from its row.
 */
export function CategoryProductsField({ part = 'others' }: { part?: 'self' | 'others' }) {
  const t = useAdminText(TEXT)
  const title = useFormFields(([fields]) => fields?.title?.value) as string | null | undefined
  const { config } = useConfig()
  const locale = useLocale()
  const { id: selfId } = useDocumentInfo()
  const category = useFormFields(([fields]) => fields?.category?.value) as
    number | string | { id: number | string } | null | undefined
  const categoryId = typeof category === 'object' && category ? category.id : category

  const api = `${config.serverURL}${config.routes.api}`
  const [loaded, setLoaded] = useState<{ for: string; rows: Row[] } | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const key = categoryId ? `${categoryId}:${selfId ?? ''}:${locale.code}` : null
  const rows = key && loaded?.for === key ? loaded.rows : null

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
    if (selfId) query.set('where[id][not_equals]', String(selfId))
    fetch(`${api}/products?${query}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => active && setLoaded({ for: key, rows: (res?.docs ?? []) as Row[] }))
      .catch(() => active && setLoaded({ for: key, rows: [] }))
    return () => {
      active = false
    }
  }, [api, categoryId, key, locale.code, selfId])

  /** Saves one change to a product (a draft, or published) and updates its row. */
  const save = useCallback(
    async (id: number, data: Record<string, unknown>, publish = false) => {
      setBusy(id)
      try {
        const query = new URLSearchParams({ depth: '1', locale: locale.code })
        if (!publish) query.set('draft', 'true')
        const res = await fetch(`${api}/products/${id}?${query}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(publish ? { ...data, _status: 'published' } : data),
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
                  row.id === id ? { ...row, ...(json.doc as Row) } : row,
                ),
              }
            : prev,
        )
        toast.success(publish ? t.published_ : t.saved)
      } catch {
        toast.error(t.failed)
      } finally {
        setBusy(null)
      }
    },
    [api, locale.code, t],
  )

  // Stable identity: the picker reloads its list whenever this changes.
  const filterOptions = useMemo(() => ({ media: { mimeType: { contains: 'image/' } } }), [])

  // The product's own heading, above its image fields (the form's own, below).
  if (part === 'self') {
    return (
      <div className="falah-cat-products__head falah-cat-products__head--self">
        <span className="falah-cat-products__name">{title || '…'}</span>
        <span className="falah-cat-products__status is-self">{t.thisProduct}</span>
      </div>
    )
  }

  if (!categoryId) return null

  // The form's own image field (the file card, "Create New", "Choose from existing").
  const picture = (row: Row, field: Field) => (
    <UploadInput
      path={`categoryProducts.${row.id}.${field}`}
      relationTo="media"
      allowCreate
      api={config.routes.api}
      serverURL={config.serverURL}
      label={field === 'image' ? t.image : t.imageMobile}
      required={field === 'image'}
      filterOptions={filterOptions}
      value={mediaId(row[field])}
      readOnly={busy === row.id}
      onChange={(value) => void save(row.id, { [field]: picked(value) })}
    />
  )

  return (
    <div className="falah-cat-products field-type">
      <p className="falah-cat-products__help">{t.help}</p>
      {rows && rows.length === 0 && <p className="falah-cat-products__none">{t.none}</p>}
      {rows?.map((row) => {
        const complete = mediaId(row.image) !== undefined
        const draft = row._status !== 'published'
        return (
          <div className="falah-cat-products__row" key={row.id}>
            <div className="falah-cat-products__head">
              <a
                className="falah-cat-products__name"
                href={`${config.routes.admin}/collections/products/${row.id}/form`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {row.title || `#${row.id}`}
              </a>
              <span className={`falah-cat-products__status${draft ? ' is-draft' : ''}`}>
                {draft ? t.draft : t.published}
              </span>
              {draft && complete && (
                <button
                  type="button"
                  className="falah-cat-products__publish"
                  disabled={busy === row.id}
                  onClick={() => save(row.id, {}, true)}
                >
                  {t.publish}
                </button>
              )}
              {draft && !complete && (
                <span className="falah-cat-products__hint">{t.needsImage}</span>
              )}
            </div>
            <div className="falah-cat-products__images">
              {picture(row, 'image')}
              {picture(row, 'imageMobile')}
            </div>
          </div>
        )
      })}
    </div>
  )
}
