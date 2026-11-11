import type { CollectionConfig } from 'payload'

import { publishedOrAuthenticated } from '@/access'
import { contentAccess, contentHooks } from '@/collections/content'
import { fieldCard } from '@/fields/card'
import { imageField } from '@/fields/section'
import { slugField } from '@/fields/slug'
import { linkProductToTab, oneProductPerTab, syncTabFromProduct } from '@/hooks/showcaseSync'
import { SOLUTION_PRODUCT_SWITCH, visualEditorViews } from '@/lib/visualViews'

export const Products: CollectionConfig = {
  slug: 'products',
  // Plural = breadcrumb and list title (see SolutionCategories).
  labels: { singular: 'Product', plural: 'Solution & Product' },
  orderable: true,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'category', '_status', 'updatedAt'],
    group: 'Solutions',
    description:
      'Kartu produk di Solution Overview dan mega menu (produk pertama tiap kategori jadi kartu besar). Geser untuk mengatur urutan.',
    // Opens on the visual editor (the card among its neighbours); the form is one tab away.
    // Solution | Product: categories and products are edited as one "Solution & Product".
    components: {
      views: visualEditorViews(),
      edit: { beforeDocumentControls: [SOLUTION_PRODUCT_SWITCH] },
    },
  },
  access: contentAccess(publishedOrAuthenticated),
  versions: {
    drafts: { autosave: { interval: 2000, showSaveDraftButton: true }, schedulePublish: true },
    maxPerDoc: 50,
  },
  hooks: (() => {
    const hooks = contentHooks('products')
    // Each product is one Showcase tab of its category (see hooks/showcaseSync).
    return {
      ...hooks,
      beforeChange: [linkProductToTab],
      afterChange: [syncTabFromProduct, ...(hooks.afterChange ?? [])],
    }
  })(),
  fields: [
    fieldCard({ en: 'Content', id: 'Konten' }, [
      { name: 'title', type: 'text', required: true, maxLength: 120 },
      {
        name: 'summary',
        type: 'textarea',
        maxLength: 300,
        admin: {
          description: {
            en: 'Short description: "Our Solutions" mega menu and the card on hover.',
            id: 'Deskripsi singkat: mega menu "Our Solutions" dan kartu saat di-hover.',
          },
        },
      },
      {
        name: 'tags',
        type: 'text',
        hasMany: true,
        maxRows: 6,
        admin: {
          description: {
            en: '"Recommended For" chips, shown on the card on hover.',
            id: 'Chip "Recommended For", tampil di kartu saat di-hover.',
          },
        },
      },
      {
        name: 'category',
        type: 'relationship',
        relationTo: 'solution-categories',
        required: true,
        index: true,
      },
      {
        name: 'showcaseTab',
        type: 'text',
        // Tab row ids are the same in every language.
        localized: false,
        label: { en: 'Card opens tab', id: 'Kartu membuka tab' },
        admin: {
          description: {
            en: 'Clicking the card opens the category page at this Showcase tab.',
            id: 'Klik kartu membuka halaman kategori di tab Showcase ini.',
          },
          components: { Field: '/components/admin/ShowcaseTabField#ShowcaseTabField' },
        },
        validate: oneProductPerTab as never,
      },
    ]),
    slugField(),
    // This product's own images first, then the category's other products (see CategoryProductsField).
    fieldCard({ en: 'Products in this category', id: 'Produk di kategori ini' }, [
      {
        name: 'thisProduct',
        type: 'ui',
        admin: {
          components: {
            Field: {
              path: '/components/admin/CategoryProductsField#CategoryProductsField',
              clientProps: { part: 'self' },
            },
          },
        },
      },
      {
        type: 'row',
        fields: [
          imageField('image', { required: true, admin: { width: '50%' } }),
          imageField('imageMobile', { label: 'Image (mobile)', admin: { width: '50%' } }),
        ],
      },
      {
        // The other products of the chosen category and their images (as the Visual editor's tab list).
        name: 'categoryProducts',
        type: 'ui',
        admin: {
          components: { Field: '/components/admin/CategoryProductsField#CategoryProductsField' },
        },
      },
    ]),
    {
      name: 'layout',
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'wide',
              type: 'checkbox',
              label: 'Lebar 2 kolom (desktop)',
              admin: {
                description:
                  'Produk pertama di tiap kategori selalu tampil lebar dengan judul besar, apa pun pilihan ini.',
              },
            },
            { name: 'largeTitle', type: 'checkbox', label: 'Judul besar' },
          ],
        },
      ],
    },
  ],
}
