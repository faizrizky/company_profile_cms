import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Solution highlights: the featured card (its own group) becomes the first of
 * `items`; its tags label and button label are now fields of the block.
 *
 * Tags of array rows live in `*_texts` under index paths (layout.N.items.M.tags),
 * so the old items' paths shift by one and the featured tags take index 0.
 * The same for the published/draft tables and the versions tables.
 * down() restores the columns only: the featured card's data stays an item.
 */
const SETS = [
  { block: 'pages_blocks_solution_highlights', texts: 'pages_texts', path: 'layout', varchar: true },
  {
    block: '_pages_v_blocks_solution_highlights',
    texts: '_pages_v_texts',
    path: 'version.layout',
    varchar: false,
  },
] as const

async function featuredToFirstItem(db: MigrateUpArgs['db']) {
  for (const { block, texts, path, varchar } of SETS) {
    const items = `${block}_items`
    const tmp = `tmp_${block}_move`
    await db.execute(sql.raw(`
      CREATE TEMP TABLE "${tmp}" AS
        SELECT b.id, b._parent_id AS page_id, b._order - 1 AS idx
        FROM "${block}" b
        WHERE b._path = '${path}' AND (b.featured_image_id IS NOT NULL OR EXISTS (
          SELECT 1 FROM "${block}_locales" l WHERE l._parent_id = b.id AND coalesce(l.featured_title, '') <> ''));

      UPDATE "${items}" i SET _order = _order + 1 WHERE i._parent_id IN (SELECT id FROM "${tmp}");

      UPDATE "${texts}" t
        SET path = regexp_replace(t.path, '\\.items\\.[0-9]+\\.tags$', '') || '.items.' ||
          ((regexp_match(t.path, '\\.items\\.([0-9]+)\\.tags$'))[1]::int + 1) || '.tags'
        FROM "${tmp}" m
        WHERE m.page_id = t.parent_id AND t.path ~ ('^${path}\\.' || m.idx || '\\.items\\.[0-9]+\\.tags$');

      UPDATE "${texts}" t SET path = '${path}.' || m.idx || '.items.0.tags'
        FROM "${tmp}" m
        WHERE m.page_id = t.parent_id AND t.path = '${path}.' || m.idx || '.featured.tags';

      INSERT INTO "${items}" (_order, _parent_id, ${varchar ? 'id, ' : ''}image_id, href)
        SELECT 1, b.id, ${varchar ? "substr(md5(random()::text || b.id::text), 1, 24), " : ''}b.featured_image_id, b.featured_button_href
        FROM "${block}" b WHERE b.id IN (SELECT id FROM "${tmp}");

      INSERT INTO "${items}_locales" (title, description, _locale, _parent_id)
        SELECT l.featured_title, l.featured_description, l._locale, i.id
        FROM "${block}_locales" l JOIN "${items}" i ON i._parent_id = l._parent_id AND i._order = 1
        WHERE l._parent_id IN (SELECT id FROM "${tmp}");

      DROP TABLE "${tmp}";
    `))
  }
}

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await featuredToFirstItem(db)
  await db.execute(sql`
   ALTER TABLE "pages_blocks_solution_highlights_locales" RENAME COLUMN "featured_tags_label" TO "tags_label";
  ALTER TABLE "pages_blocks_solution_highlights_locales" RENAME COLUMN "featured_button_label" TO "button_label";
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" RENAME COLUMN "featured_tags_label" TO "tags_label";
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" RENAME COLUMN "featured_button_label" TO "button_label";
  ALTER TABLE "pages_blocks_solution_highlights" DROP CONSTRAINT "pages_blocks_solution_highlights_featured_image_id_media_id_fk";
  
  ALTER TABLE "_pages_v_blocks_solution_highlights" DROP CONSTRAINT "_pages_v_blocks_solution_highlights_featured_image_id_media_id_fk";
  
  DROP INDEX "pages_blocks_solution_highlights_featured_featured_image_idx";
  DROP INDEX "_pages_v_blocks_solution_highlights_featured_featured_im_idx";
  ALTER TABLE "pages_blocks_solution_highlights" DROP COLUMN "featured_image_id";
  ALTER TABLE "pages_blocks_solution_highlights" DROP COLUMN "featured_button_href";
  ALTER TABLE "pages_blocks_solution_highlights_locales" DROP COLUMN "featured_title";
  ALTER TABLE "pages_blocks_solution_highlights_locales" DROP COLUMN "featured_description";
  ALTER TABLE "_pages_v_blocks_solution_highlights" DROP COLUMN "featured_image_id";
  ALTER TABLE "_pages_v_blocks_solution_highlights" DROP COLUMN "featured_button_href";
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" DROP COLUMN "featured_title";
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" DROP COLUMN "featured_description";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages_blocks_solution_highlights" ADD COLUMN "featured_image_id" integer;
  ALTER TABLE "pages_blocks_solution_highlights" ADD COLUMN "featured_button_href" varchar;
  ALTER TABLE "pages_blocks_solution_highlights_locales" ADD COLUMN "featured_title" varchar;
  ALTER TABLE "pages_blocks_solution_highlights_locales" ADD COLUMN "featured_description" varchar;
  ALTER TABLE "pages_blocks_solution_highlights_locales" ADD COLUMN "featured_tags_label" varchar DEFAULT 'Recommended For';
  ALTER TABLE "pages_blocks_solution_highlights_locales" ADD COLUMN "featured_button_label" varchar;
  ALTER TABLE "_pages_v_blocks_solution_highlights" ADD COLUMN "featured_image_id" integer;
  ALTER TABLE "_pages_v_blocks_solution_highlights" ADD COLUMN "featured_button_href" varchar;
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" ADD COLUMN "featured_title" varchar;
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" ADD COLUMN "featured_description" varchar;
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" ADD COLUMN "featured_tags_label" varchar DEFAULT 'Recommended For';
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" ADD COLUMN "featured_button_label" varchar;
  ALTER TABLE "pages_blocks_solution_highlights" ADD CONSTRAINT "pages_blocks_solution_highlights_featured_image_id_media_id_fk" FOREIGN KEY ("featured_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_solution_highlights" ADD CONSTRAINT "_pages_v_blocks_solution_highlights_featured_image_id_media_id_fk" FOREIGN KEY ("featured_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "pages_blocks_solution_highlights_featured_featured_image_idx" ON "pages_blocks_solution_highlights" USING btree ("featured_image_id");
  CREATE INDEX "_pages_v_blocks_solution_highlights_featured_featured_im_idx" ON "_pages_v_blocks_solution_highlights" USING btree ("featured_image_id");
  ALTER TABLE "pages_blocks_solution_highlights_locales" DROP COLUMN "tags_label";
  ALTER TABLE "pages_blocks_solution_highlights_locales" DROP COLUMN "button_label";
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" DROP COLUMN "tags_label";
  ALTER TABLE "_pages_v_blocks_solution_highlights_locales" DROP COLUMN "button_label";`)
}
