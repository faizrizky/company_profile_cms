import type { Block } from 'payload'

import { hrefField } from '@/fields/link'
import { backgroundFields, imageField, sectionHeaderField } from '@/fields/section'

export const SolutionHighlightsBlock: Block = {
  slug: 'solutionHighlights',
  interfaceName: 'SolutionHighlightsBlock',
  labels: { singular: 'Solution Highlights', plural: 'Solution Highlights' },
  fields: [
    sectionHeaderField(),
    ...backgroundFields(),
    { name: 'tagsLabel', type: 'text', defaultValue: 'Recommended For', maxLength: 60 },
    { name: 'buttonLabel', type: 'text', maxLength: 60 },
    {
      name: 'items',
      type: 'array',
      // Figma: the first card is the big one (two columns), then up to 7 more (3 rows of 3).
      maxRows: 8,
      fields: [
        imageField('image', { required: true }),
        { name: 'title', type: 'text', required: true, maxLength: 120 },
        {
          name: 'description',
          type: 'textarea',
          maxLength: 300,
          admin: {
            description: {
              en: 'Shown when the card is hovered.',
              id: 'Tampil saat kartu di-hover.',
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
              en: 'Shown on hover under the tags label.',
              id: 'Tampil saat hover, di bawah label tag.',
            },
          },
        },
        hrefField(),
      ],
    },
  ],
}
