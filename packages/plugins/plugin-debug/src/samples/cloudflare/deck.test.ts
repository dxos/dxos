//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { DSL, GridEngine } from '@dxos/diagram';
import { normalizeTemplate, placeRegions, splitRegions } from '@dxos/react-ui-slides/dialect';

import { DIAGRAMS, SLIDES, diagramCommands, diagramPage, diagramTitle, slideTitle } from './deck.ts';
import { TEMPLATES } from './templates.ts';

describe('the studio deck', () => {
  test('names each diagram once, and each slide once', ({ expect }) => {
    const diagrams = DIAGRAMS.map(({ id }) => id);
    expect(diagrams.length).toBeGreaterThan(0);
    expect(new Set(diagrams).size).toBe(diagrams.length);

    const slides = SLIDES.map(({ id }) => id);
    expect(slides.at(0)).toBe('cover');
    expect(new Set(slides).size).toBe(slides.length);
  });

  test('embeds every diagram on one slide, and no diagram it does not have', ({ expect }) => {
    const embedded = SLIDES.flatMap(({ markdown }) =>
      [...markdown.matchAll(/\{\{([a-z-]+)\}\}/g)].map(([, diagram]) => diagram),
    );
    expect([...embedded].sort()).toEqual(DIAGRAMS.map(({ id }) => id).sort());
  });

  test('gives every slide a title, and a drawing the title of the slide that shows it', ({ expect }) => {
    for (const slide of SLIDES) {
      expect(slideTitle(slide).length).toBeGreaterThan(0);
      expect(slideTitle(slide)).not.toBe(slide.id);
    }
    for (const { id } of DIAGRAMS) {
      const slide = SLIDES.find(({ markdown }) => markdown.includes(`{{${id}}}`));
      expect(diagramTitle(id)).toBe(slide && slideTitle(slide));
    }
  });

  test('lays every slide out on a page, and fills only cells the page has', ({ expect }) => {
    for (const { id, markdown, template } of SLIDES) {
      // A grid of cells is a page of the deck, so no slide lays one out in its own text.
      expect(markdown, id).not.toMatch(/<(Grid|Cell)\b/);
      if (!template) {
        continue;
      }
      const page = TEMPLATES[template];
      expect(normalizeTemplate(page), template).toBe(page);
      const { unplaced, issues } = placeRegions(page, splitRegions(markdown).regions);
      expect(issues, id).toEqual([]);
      expect(unplaced, id).toEqual([]);
    }
    // No page is kept that no slide is laid out on.
    expect([...new Set(SLIDES.flatMap(({ template }) => (template ? [template] : [])))].sort()).toEqual(
      Object.keys(TEMPLATES).sort(),
    );
  });

  describe.each(DIAGRAMS)('$id', (diagram) => {
    const scene = () => DSL.toScene(diagramCommands(diagram));

    test('draws one object whose connectors all end on something drawn', ({ expect }) => {
      const { objects } = scene();
      expect(objects).toHaveLength(1);
      const drawn = GridEngine.drawn(objects[0]);
      expect(drawn.leaves.length).toBeGreaterThan(0);
      for (const { fromFrame, toFrame } of drawn.arrows) {
        expect(fromFrame).toBeDefined();
        expect(toFrame).toBeDefined();
      }
    });

    test('reads back as text that draws the same', ({ expect }) => {
      // Not the same text: a diagram is edited by hand, and the print orders attributes its own way. What must
      // hold is that one read back out of its drawing, as the DSL companion shows it, is still that drawing.
      const [object] = scene().objects;
      const { text, reasons } = DSL.printIntent({ objects: [object] });
      expect(reasons).toBeUndefined();
      const { commands, problems } = DSL.parse(text ?? '');
      expect(problems.filter(({ severity }) => severity === 'error')).toEqual([]);
      expect(GridEngine.drawn(DSL.toScene(commands).objects[0])).toEqual(GridEngine.drawn(object));
    });

    test('states no geometry but its page', ({ expect }) => {
      const page = diagramPage(diagram);
      expect(diagram.source.match(/\d+,\d+/g) ?? []).toEqual([]);
      expect(diagram.source.match(/\b\d+x\d+\b/g)).toEqual([`${page.width}x${page.height}`]);
    });
  });
});
