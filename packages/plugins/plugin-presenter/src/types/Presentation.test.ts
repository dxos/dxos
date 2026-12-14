//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Annotation, Collection, Filter, Obj, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { frontmatterLayout, gridTemplate, normalizeTemplate } from '@dxos/react-ui-slides/dialect';
import { Text } from '@dxos/schema';

import * as Presentation from './Presentation.ts';

describe('Presentation', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  const setup = async () => {
    const { db } = await builder.createDatabase({
      types: [
        Presentation.Presentation,
        Presentation.Slide,
        Presentation.Template,
        Text.Text,
        Markdown.Document,
        Collection.Collection,
      ],
    });
    return { db };
  };

  const slidesOf = async (presentation: Presentation.Presentation) =>
    Promise.all(presentation.slides.map((ref) => ref.load()));

  const contents = async (presentation: Presentation.Presentation) =>
    Promise.all(
      (await slidesOf(presentation)).map(async (slide) => {
        const content = await slide.content.load();
        return Obj.instanceOf(Text.Text, content) ? content.content : undefined;
      }),
    );

  test('make creates one slide per string, each owning its Text', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make({ slides: ['a', 'b'], description: 'Deck' }));
    await db.flush({ indexes: true });
    expect(presentation.description).toBe('Deck');
    for (const slide of await slidesOf(presentation)) {
      expect(Obj.getParent(slide)?.id).toBe(presentation.id);
      expect(Presentation.isOwnedContent(slide, await slide.content.load())).toBe(true);
    }
    expect(await contents(presentation)).toEqual(['a', 'b']);
  });

  test('make gives the presentation each page its slides are laid out on, once', async ({ expect }) => {
    const { db } = await setup();
    const template = Presentation.makeTemplate(gridTemplate({ name: 'cards', cols: [1, 1], rows: [1], title: 8 }));
    const presentation = db.add(
      Presentation.make({ slides: ['a', { content: 'b', template }, { content: 'c', template }] }),
    );
    await db.flush({ indexes: true });
    expect(presentation.templates?.map((ref) => ref.target?.id)).toEqual([template.id]);
    expect(Obj.getParent(template)?.id).toBe(presentation.id);
    // Each slide laid out on the page names it in its frontmatter, as a slide names a layout.
    expect((await contents(presentation)).map((content) => content && frontmatterLayout(content))).toEqual([
      undefined,
      'cards',
      'cards',
    ]);
    // The stored page reads back as the page that was made.
    const { name, width, height, cols, rows, cells } = await Ref.make(template).load();
    expect(normalizeTemplate({ name, width, height, cols, rows, cells })).toEqual(
      gridTemplate({ name: 'cards', cols: [1, 1], rows: [1], title: 8 }),
    );
  });

  test('keepLayouts keeps each slide on its page as pages are renamed, and only then', async ({ expect }) => {
    const { db } = await setup();
    const first = Presentation.makeTemplate(gridTemplate({ name: 'Cards', cols: [1], rows: [1] }));
    const second = Presentation.makeTemplate(gridTemplate({ name: 'Cards', cols: [1, 1], rows: [1] }));
    const presentation = db.add(
      Presentation.make({
        slides: [
          { content: '# A', template: first },
          { content: '# B', template: second },
        ],
      }),
    );
    await db.flush({ indexes: true });
    const pages = () => [first, second].map(({ id, name }) => ({ id, name }));
    const layouts = async () => (await contents(presentation)).map((content) => content && frontmatterLayout(content));
    const secondKey = Presentation.layoutName(second, pages());
    expect(await layouts()).toEqual(['cards', secondKey]);

    // 1. The first page renamed: its slide follows it, and the second's slide still finds the second by its id.
    let before = pages();
    Obj.update(first, (first) => {
      first.name = 'Other';
    });
    await Presentation.keepLayouts(presentation, before, pages());
    expect(await layouts()).toEqual(['other', secondKey]);

    // 2. A page renamed that no other page shares a name with: its slide follows the new name.
    before = pages();
    Obj.update(second, (second) => {
      second.name = 'Deck';
    });
    await Presentation.keepLayouts(presentation, before, pages());
    expect(await layouts()).toEqual(['other', secondKey]);
    Obj.update(first, (first) => {
      first.name = 'Cover page';
    });
    await Presentation.keepLayouts(presentation, [{ id: first.id, name: 'Other' }, pages()[1]], pages());
    expect(await layouts()).toEqual(['cover-page', secondKey]);

    // 3. Pages that differ, as while one loads, rewrite nothing.
    await Presentation.keepLayouts(presentation, [pages()[1]], pages());
    await Presentation.keepLayouts(
      presentation,
      [{ id: first.id, name: 'Cards' }],
      [{ id: first.id, name: 'Cards' }, pages()[1]],
    );
    expect(await layouts()).toEqual(['cover-page', secondKey]);
  });

  test('make refuses a page for a slide whose frontmatter cannot name it', ({ expect }) => {
    const template = Presentation.makeTemplate(gridTemplate({ name: 'cards', cols: [1], rows: [1] }));
    expect(() => Presentation.make({ slides: [{ content: '---\n- a list\n---\n# Title', template }] })).toThrow(
      /frontmatter/,
    );
  });

  test('addTemplate gives a presentation a page of its own, after those it has', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make({ slides: ['a'] }));
    await db.flush({ indexes: true });
    expect(presentation.templates).toBeUndefined();

    const page = gridTemplate({ name: 'cards', cols: [1, 1], rows: [1], title: 8 });
    const first = Presentation.addTemplate(presentation, page);
    const second = Presentation.addTemplate(presentation, { ...page, name: 'more' });
    await db.flush({ indexes: true });
    expect(presentation.templates?.map((ref) => ref.target?.id)).toEqual([first.id, second.id]);
    expect(Obj.getDatabase(first)).toBe(db);
    expect(Obj.getParent(second)?.id).toBe(presentation.id);
    expect(Presentation.getPage(first)).toEqual(page);

    // The presentation owns its pages, so they go when it does.
    db.remove(presentation);
    await db.flush({ indexes: true });
    expect(Obj.isDeleted(first)).toBe(true);
    expect(Obj.isDeleted(second)).toBe(true);
  });

  test('a stored page keeps a grid in a cell, and the unit its guides are put on', async ({ expect }) => {
    const { db } = await setup();
    const flat = gridTemplate({ name: 'cards', cols: [1], rows: [1], title: 8 });
    const page = {
      ...flat,
      unit: 0.5,
      cells: flat.cells.map((cell) =>
        cell.id === 'a1'
          ? {
              ...cell,
              id: 'cards',
              grid: {
                cols: [
                  { unit: 'fr' as const, value: 1 },
                  { unit: 'rem' as const, value: 2, role: 'gutter' },
                  { unit: 'fr' as const, value: 1 },
                ],
                rows: [{ unit: 'fr' as const, value: 1 }],
                cells: [
                  { id: 'a1', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
                  {
                    id: 'b1',
                    col: 2,
                    row: 0,
                    colSpan: 1,
                    rowSpan: 1,
                    // A grid two deep.
                    grid: {
                      cols: [{ unit: 'fr' as const, value: 1 }],
                      rows: [
                        { unit: 'fr' as const, value: 1 },
                        { unit: 'fr' as const, value: 1 },
                      ],
                      cells: [{ id: 'b1-top', col: 0, row: 0, colSpan: 1, rowSpan: 1 }],
                    },
                  },
                ],
              },
            }
          : cell,
      ),
    };
    expect(normalizeTemplate(page)).toEqual(page);
    const template = Presentation.makeTemplate(page);
    db.add(Presentation.make({ slides: [{ content: 'a', template }] }));
    await db.flush({ indexes: true });
    const { name, width, height, unit, cols, rows, cells } = await Ref.make(template).load();
    expect(normalizeTemplate({ name, width, height, unit, cols, rows, cells })).toEqual(page);
    // An edit inside the nested grid is an edit of the stored object.
    Obj.update(template, (template) => {
      const holder = template.cells.find((cell) => cell.id === 'cards');
      if (holder?.grid) {
        holder.grid.cols[1].value = 4;
      }
    });
    expect(template.cells.find((cell) => cell.id === 'cards')?.grid?.cols[1]).toEqual({
      unit: 'rem',
      value: 4,
      role: 'gutter',
    });

    // The page editor reads the stored page and writes back what it made of it, the grid in the cell included.
    const read = Presentation.getPage(template);
    expect(read?.unit).toBe(0.5);
    expect(read?.cells.find((cell) => cell.id === 'cards')?.grid?.cols[1].value).toBe(4);
    if (!read) {
      throw new Error('The stored page is not one that can be drawn.');
    }
    const { unit: _, ...edited } = {
      ...read,
      width: 1920,
      cells: read.cells.map((cell) =>
        cell.grid ? { ...cell, grid: { ...cell.grid, cells: cell.grid.cells.filter(({ id }) => id !== 'b1') } } : cell,
      ),
    };
    Presentation.setPage(template, edited);
    expect(Presentation.getPage(template)).toEqual(edited);
    expect(template.unit).toBeUndefined();
    expect(template.cells.find((cell) => cell.id === 'cards')?.grid?.cells.map(({ id }) => id)).toEqual(['a1']);
  });

  test('make takes the deck\u2019s footer, and a presentation made without one has none', async ({ expect }) => {
    const { db } = await setup();
    const footer = { left: 'DXOS', right: '<SlideCurrentNo /> / <SlidesTotal />' };
    const presentation = db.add(Presentation.make({ slides: ['a'], footer }));
    const plain = db.add(Presentation.make({ slides: ['a'] }));
    await db.flush({ indexes: true });
    expect(presentation.footer).toEqual(footer);
    expect(plain.footer).toBeUndefined();
    // A part can be dropped again, and the whole footer with it.
    Obj.update(presentation, (presentation) => {
      presentation.footer = { left: 'DXOS' };
    });
    expect(presentation.footer).toEqual({ left: 'DXOS' });
    Obj.update(presentation, (presentation) => {
      presentation.footer = undefined;
    });
    expect(presentation.footer).toBeUndefined();
  });

  test('link adds a slide showing the object without owning it, once', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make());
    const doc = db.add(Markdown.make({ content: 'x' }));
    db.add(Collection.make({ objects: [Ref.make(doc)] }));
    Presentation.link(presentation, doc);
    Presentation.link(presentation, doc);
    await db.flush({ indexes: true });
    const [slide] = await slidesOf(presentation);
    expect(presentation.slides.length).toBe(1);
    expect(Presentation.isOwnedContent(slide, doc)).toBe(false);
    expect(Presentation.findSlide(presentation, doc)?.id).toBe(slide.id);
  });

  test('remove deletes the slide and its owned Text but keeps a linked object', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make({ slides: ['a'] }));
    const doc = db.add(Markdown.make({ content: 'x' }));
    Presentation.link(presentation, doc);
    await db.flush({ indexes: true });
    const [owned, linked] = await slidesOf(presentation);
    const text = await owned.content.load();
    Presentation.remove(presentation, owned);
    Presentation.remove(presentation, doc);
    await db.flush({ indexes: true });
    expect(presentation.slides.length).toBe(0);
    expect(await db.query(Filter.id(text.id)).run()).toHaveLength(0);
    expect(await db.query(Filter.id(linked.id)).run()).toHaveLength(0);
    expect(await db.query(Filter.id(doc.id)).run()).toHaveLength(1);
  });

  test('deleting a presentation deletes its slides and spares linked objects', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make({ slides: ['a'] }));
    const doc = db.add(Markdown.make({ content: 'linked' }));
    Presentation.link(presentation, doc);
    await db.flush({ indexes: true });
    const [owned] = await slidesOf(presentation);
    const text = await owned.content.load();

    db.remove(presentation);
    await db.flush({ indexes: true });
    expect(Obj.isDeleted(owned)).toBe(true);
    expect(Obj.isDeleted(text)).toBe(true);
    expect(Obj.isDeleted(doc)).toBe(false);
  });

  test('getPresentation reaches the presentation from a slide or its Text', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make({ slides: ['a'] }));
    await db.flush({ indexes: true });
    const [slide] = await slidesOf(presentation);
    const text = await slide.content.load();
    expect(Presentation.getPresentation(slide)?.id).toBe(presentation.id);
    expect(Presentation.getPresentation(text)?.id).toBe(presentation.id);
    expect(Presentation.getSlide(text)?.id).toBe(slide.id);
  });

  test('presentations are filed into collections', ({ expect }) => {
    expect(
      Annotation.UserType.get(Type.getSchema(Presentation.Presentation)).pipe(Option.getOrUndefined)?.tags,
    ).toContain(Collection.ItemTag);
  });

  test('remove of an object no slide shows is a no-op', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make({ slides: ['a'] }));
    const other = db.add(Text.make({ content: 'x' }));
    Presentation.remove(presentation, other);
    await db.flush({ indexes: true });
    expect(presentation.slides.length).toBe(1);
    expect(await db.query(Filter.id(other.id)).run()).toHaveLength(1);
  });

  test('addSlide at index inserts in order', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make({ slides: ['a', 'c'] }));
    const added = Presentation.addSlide(presentation, 'b', 1);
    await db.flush({ indexes: true });
    expect(Obj.getParent(added)?.id).toBe(presentation.id);
    expect(await contents(presentation)).toEqual(['a', 'b', 'c']);
  });

  test('move reorders slides', async ({ expect }) => {
    const { db } = await setup();
    const presentation = db.add(Presentation.make({ slides: ['a', 'b', 'c'] }));
    Presentation.move(presentation, 0, 2);
    await db.flush({ indexes: true });
    expect(await contents(presentation)).toEqual(['b', 'c', 'a']);
  });
});
