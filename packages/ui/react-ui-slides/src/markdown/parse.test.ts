//
// Copyright 2026 DXOS.org
//

import type { Element, Root, RootContent } from 'hast';
import { describe, expect, test } from 'vitest';

import { parseHeadmatterTheme, parseSlide, parseSourceRange, slotAtOffset, stepAtOffset } from './parse.ts';

type HastNode = Root | RootContent;

const textOf = (node: HastNode): string => {
  if (node.type === 'text') {
    return node.value;
  }
  return 'children' in node ? node.children.map(textOf).join('') : '';
};

const elements = (node: HastNode, tagName: string): Element[] => {
  const found: Element[] = node.type === 'element' && node.tagName === tagName ? [node] : [];
  return 'children' in node ? [...found, ...node.children.flatMap((child) => elements(child, tagName))] : found;
};

describe('parseSlide', () => {
  test('plain markdown renders into the default slot', () => {
    const slide = parseSlide('# Title\n\nSome **bold** text.');
    expect(slide.layout).toBe('default');
    expect(slide.clicks).toBe(0);
    expect(slide.issues).toEqual([]);
    expect(elements(slide.slots.default, 'h1')).toHaveLength(1);
    expect(textOf(slide.slots.default)).toContain('Some bold text.');
  });

  test('gfm tables are parsed', () => {
    const slide = parseSlide('| a | b |\n| - | - |\n| 1 | 2 |');
    expect(elements(slide.slots.default, 'table')).toHaveLength(1);
  });

  test('notes are extracted and absent from slots', () => {
    const slide = parseSlide('# Title\n\nBody\n\n<!--\nSpeaker notes here.\n-->');
    expect(slide.notes).toBe('Speaker notes here.');
    expect(textOf(slide.slots.default)).not.toContain('Speaker notes');
    expect(slide.issues).toEqual([]);
  });

  test('a comment that is not trailing is not notes', () => {
    const slide = parseSlide('<!-- hidden -->\n\n# Title');
    expect(slide.notes).toBeUndefined();
    expect(textOf(slide.slots.default)).not.toContain('hidden');
  });

  test('three-cols and two-by-two split into their named slots', () => {
    const three = parseSlide('---\nlayout: three-cols\n---\none\n\n::middle::\n\ntwo\n\n::right::\n\nthree');
    expect(three.layout).toBe('three-cols');
    expect(textOf(three.slots.middle)).toContain('two');
    expect(textOf(three.slots.right)).toContain('three');

    const grid = parseSlide('---\nlayout: two-by-two\n---\na\n\n::bottom-left::\n\nc\n\n::bottom-right::\n\nd');
    expect(textOf(grid.slots['bottom-left'])).toContain('c');
    expect(textOf(grid.slots['bottom-right'])).toContain('d');
    expect(textOf(grid.slots['bottom-right'])).not.toContain('::bottom-right::');
  });

  test('::right:: splits into default and right', () => {
    const slide = parseSlide('---\nlayout: two-cols\n---\n# Left\n\nleft text\n\n::right::\n\nright text');
    expect(slide.layout).toBe('two-cols');
    expect(textOf(slide.slots.default)).toContain('left text');
    expect(textOf(slide.slots.default)).not.toContain('right text');
    expect(textOf(slide.slots.right)).toContain('right text');
    expect(textOf(slide.slots.right)).not.toContain('::right::');
    expect(slide.slots.left.children).toEqual([]);
  });

  test('::left:: and ::default:: route content', () => {
    const slide = parseSlide('# Header\n\n::left::\n\nL\n\n::right::\n\nR\n\n::default::\n\nD');
    expect(textOf(slide.slots.default)).toContain('Header');
    expect(textOf(slide.slots.default)).toContain('D');
    expect(textOf(slide.slots.left)).toBe('L');
    expect(textOf(slide.slots.right)).toBe('R');
  });

  test('<v-clicks> over a 3-item list assigns steps 1..3', () => {
    const slide = parseSlide('<v-clicks>\n\n- a\n- b\n- c\n\n</v-clicks>');
    expect(slide.clicks).toBe(3);
    const [wrapper] = elements(slide.slots.default, 'slide-clicks');
    expect(wrapper).toBeDefined();
    expect(elements(wrapper, 'li').map((item) => item.properties.step)).toEqual(['1', '2', '3']);
    expect(slide.issues).toEqual([]);
  });

  test('<v-clicks every> groups items', () => {
    const slide = parseSlide('<v-clicks every="2">\n\n- a\n- b\n- c\n\n</v-clicks>');
    expect(slide.clicks).toBe(2);
    expect(elements(slide.slots.default, 'li').map((item) => item.properties.step)).toEqual(['1', '1', '2']);
    expect(elements(slide.slots.default, 'slide-clicks')[0].properties.every).toBe(2);
  });

  test('<v-clicks depth> reveals nested items', () => {
    const markdown = '<v-clicks depth="2">\n\n- a\n  - a1\n- b\n\n</v-clicks>';
    const slide = parseSlide(markdown);
    expect(slide.clicks).toBe(3);
    expect(elements(slide.slots.default, 'li').map((item) => item.properties.step)).toEqual(['1', '2', '3']);

    const shallow = parseSlide(markdown.replace(' depth="2"', ''));
    expect(shallow.clicks).toBe(2);
  });

  test('<v-after> shares the previous step', () => {
    const slide = parseSlide('<v-click>First</v-click>\n\n<v-after>Second</v-after>\n\n<v-click>Third</v-click>');
    expect(slide.clicks).toBe(2);
    const steps = [...elements(slide.slots.default, 'slide-click'), ...elements(slide.slots.default, 'slide-after')]
      .map((element) => [textOf(element), element.properties.step])
      .sort();
    expect(steps).toEqual([
      ['First', '1'],
      ['Second', '1'],
      ['Third', '2'],
    ]);
  });

  test('inline <v-click> keeps formatting inside', () => {
    const slide = parseSlide('Before <v-click>a **b**</v-click> after');
    const [click] = elements(slide.slots.default, 'slide-click');
    expect(elements(click, 'strong')).toHaveLength(1);
    expect(textOf(slide.slots.default)).toBe('Before a b after');
  });

  test('<Surface ref /> becomes a slide-surface element', () => {
    const slide = parseSlide('<Surface ref="echo:///A" />');
    const surfaces = elements(slide.slots.default, 'slide-surface');
    expect(surfaces).toHaveLength(1);
    expect(surfaces[0].properties).toMatchObject({ ref: 'echo:///A', role: 'slide' });
    expect(slide.issues).toEqual([]);
  });

  test('an image alone in its paragraph with an object URL becomes a block slide-surface', () => {
    const slide = parseSlide('![Timeline|480](echo:///A)');
    const [surface] = slide.slots.default.children;
    expect(surface).toMatchObject({ type: 'element', tagName: 'slide-surface' });
    expect(elements(slide.slots.default, 'slide-surface')[0].properties).toMatchObject({
      ref: 'echo:///A',
      role: 'slide',
    });
    expect(elements(slide.slots.default, 'p')).toHaveLength(0);
    expect(slide.issues).toEqual([]);
  });

  test('an inline object image becomes a slide-surface; other images stay images', () => {
    const slide = parseSlide('See ![chart](echo:///A) and ![photo](a.png)');
    expect(elements(slide.slots.default, 'slide-surface')).toHaveLength(1);
    expect(elements(slide.slots.default, 'img')[0].properties.src).toBe('a.png');
  });

  test('<Surface> with an invalid role defaults to slide', () => {
    const slide = parseSlide('<Surface ref="echo:///A" role="banner" />');
    expect(elements(slide.slots.default, 'slide-surface')[0].properties.role).toBe('slide');
    expect(slide.issues.map((issue) => issue.kind)).toEqual(['html']);
  });

  test('<br> is allowed', () => {
    const slide = parseSlide('a<br>b<br/>c');
    expect(elements(slide.slots.default, 'br')).toHaveLength(2);
    expect(slide.issues).toEqual([]);
  });

  test('<script> is escaped text and reported', () => {
    const slide = parseSlide('<script>alert(1)</script>');
    expect(elements(slide.slots.default, 'script')).toEqual([]);
    expect(textOf(slide.slots.default)).toContain('<script>alert(1)</script>');
    expect(slide.issues.map((issue) => issue.kind)).toContain('html');
  });

  test('<img onerror> is escaped text and reported', () => {
    const slide = parseSlide('Look <img src=x onerror="alert(1)"> here');
    expect(elements(slide.slots.default, 'img')).toEqual([]);
    expect(textOf(slide.slots.default)).toContain('<img src=x onerror="alert(1)">');
    expect(slide.issues.map((issue) => issue.kind)).toEqual(['html']);
  });

  test('<iframe> block is escaped text', () => {
    const slide = parseSlide('<iframe src="https://example.com"></iframe>');
    expect(elements(slide.slots.default, 'iframe')).toEqual([]);
    expect(textOf(slide.slots.default)).toContain('<iframe');
    expect(slide.issues.map((issue) => issue.kind)).toContain('html');
  });

  test('unmatched <v-click> is escaped text and reported', () => {
    const slide = parseSlide('Hello <v-click>world');
    expect(elements(slide.slots.default, 'slide-click')).toEqual([]);
    expect(textOf(slide.slots.default)).toBe('Hello <v-click>world');
    expect(slide.issues.map((issue) => issue.kind)).toEqual(['html']);
    expect(slide.clicks).toBe(0);
  });

  test('stray closing tag is escaped text and reported', () => {
    const slide = parseSlide('Hello</v-click>');
    expect(textOf(slide.slots.default)).toBe('Hello</v-click>');
    expect(slide.issues.map((issue) => issue.kind)).toEqual(['html']);
  });

  test('inline <v-clicks> gives the counted click a stepped element', () => {
    const slide = parseSlide('x <v-clicks>a b</v-clicks> y');
    expect(slide.clicks).toBe(1);
    const stepped = elements(slide.slots.default, 'span').filter((element) => element.properties.step !== undefined);
    expect(stepped.map((element) => [textOf(element), element.properties.step])).toEqual([['a b', '1']]);
  });

  test('<List variant> styles the list it wraps and adds no element', () => {
    const slide = parseSlide('<List variant="steps">\n\n1. a\n2. b\n\n</List>');
    const [list] = elements(slide.slots.default, 'ol');
    expect(list.properties.variant).toBe('steps');
    expect(elements(slide.slots.default, 'li')).toHaveLength(2);
    expect(slide.issues).toEqual([]);
  });

  test('<List> with an unknown variant falls back and reports it', () => {
    const slide = parseSlide('<List variant="neon">\n\n- a\n\n</List>');
    expect(elements(slide.slots.default, 'ul')[0].properties.variant).toBe('default');
    expect(slide.issues).toEqual([{ kind: 'html', message: expect.stringContaining('Invalid <List> variant') }]);
  });

  test('<List> wrapping no list is reported', () => {
    const slide = parseSlide('<List variant="cards">\n\nJust text\n\n</List>');
    expect(textOf(slide.slots.default)).toContain('Just text');
    expect(slide.issues).toEqual([{ kind: 'html', message: '<List> has no list to style.' }]);
  });

  test('<List active> marks the item the list has reached', () => {
    const slide = parseSlide('<List variant="flow" active="2">\n\n1. a\n2. b\n\n</List>');
    expect(elements(slide.slots.default, 'ol')[0].properties.active).toBe(2);
    expect(slide.issues).toEqual([]);
  });

  test('an active that is not an item number is ignored and reported', () => {
    const slide = parseSlide('<List variant="flow" active="0">\n\n- a\n\n</List>');
    expect(elements(slide.slots.default, 'ul')[0].properties.active).toBeUndefined();
    expect(slide.issues).toEqual([{ kind: 'html', message: expect.stringContaining('Invalid <List> active') }]);
  });

  test('<Table variant> styles the table it wraps', () => {
    const slide = parseSlide('<Table variant="rows">\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n</Table>');
    expect(elements(slide.slots.default, 'table')[0].properties.variant).toBe('rows');
    expect(slide.issues).toEqual([]);
  });

  test('<Box variant> wraps its content in an element of its own', () => {
    const slide = parseSlide('<Box variant="card">\n\nBoxed\n\n</Box>');
    const [box] = elements(slide.slots.default, 'slide-box');
    expect(box.properties.variant).toBe('card');
    expect(textOf(box)).toContain('Boxed');
    expect(slide.issues).toEqual([]);
  });

  test('<Grid> carries the tracks it lays down', () => {
    const slide = parseSlide('<Grid cols="4" rows="2">\n\nCells\n\n</Grid>');
    const [grid] = elements(slide.slots.default, 'slide-grid');
    expect(grid.properties.cols).toBe(4);
    expect(grid.properties.rows).toBe(2);
    expect(slide.issues).toEqual([]);
  });

  test('an indented <Grid> renders as the same grid written flush, and its elements point at the indented source', () => {
    const flush = '<Grid cols="2">\n\n<Cell>\n\n# One\n\n- a\n  - b\n\n</Cell>\n\n<Cell>\n\nTwo\n\n</Cell>\n\n</Grid>';
    const indented =
      '<Grid cols="2">\n\n  <Cell>\n\n    # One\n\n    - a\n      - b\n\n  </Cell>\n\n  <Cell>\n\n    Two\n\n  </Cell>\n\n</Grid>';
    const strip = (node: HastNode): unknown =>
      node.type === 'element'
        ? { tag: node.tagName, children: node.children.map(strip) }
        : 'children' in node
          ? node.children.map(strip)
          : node.type === 'text'
            ? node.value
            : node.type;
    const slide = parseSlide(indented);
    expect(slide.issues).toEqual([]);
    expect(strip(slide.slots.default)).toEqual(strip(parseSlide(flush).slots.default));
    expect(elements(slide.slots.default, 'pre')).toHaveLength(0);
    const [heading] = elements(slide.slots.default, 'h1');
    const range = parseSourceRange(heading.properties.dataSource);
    expect(range && indented.slice(range[0], range[1])).toBe('# One');
  });

  test('<Grid align> says where the grid stands, and the default says nothing', () => {
    for (const align of ['start', 'center', 'end']) {
      const slide = parseSlide(`<Grid cols="3" align="${align}">\n\nCells\n\n</Grid>`);
      expect(elements(slide.slots.default, 'slide-grid')[0].properties.align).toBe(align);
      expect(slide.issues).toEqual([]);
    }
    // `stretch` is the default written out, so it travels as no alignment at all.
    for (const tag of ['<Grid cols="3">', '<Grid cols="3" align="stretch">']) {
      const slide = parseSlide(`${tag}\n\nCells\n\n</Grid>`);
      expect(elements(slide.slots.default, 'slide-grid')[0].properties.align).toBeUndefined();
      expect(slide.issues).toEqual([]);
    }
  });

  test('a <Grid align> the grid does not know falls back to filling, with an issue', () => {
    const slide = parseSlide('<Grid align="middle">\n\nCells\n\n</Grid>');
    expect(elements(slide.slots.default, 'slide-grid')[0].properties.align).toBeUndefined();
    expect(slide.issues).toEqual([{ kind: 'html', message: 'Invalid <Grid> align "middle"; using "stretch".' }]);
  });

  test('<Grid variant> names a style, and a grid that names none is the plain one', () => {
    const flow = parseSlide('<Grid cols="4" variant="flow">\n\nCells\n\n</Grid>');
    expect(elements(flow.slots.default, 'slide-grid')[0].properties.variant).toBe('flow');
    expect(flow.issues).toEqual([]);
    const plain = parseSlide('<Grid cols="4">\n\nCells\n\n</Grid>');
    expect(elements(plain.slots.default, 'slide-grid')[0].properties.variant).toBe('default');
    expect(plain.issues).toEqual([]);
  });

  test('a <Grid variant> the grid does not know falls back to the plain one, with an issue', () => {
    const slide = parseSlide('<Grid variant="arrows">\n\nCells\n\n</Grid>');
    expect(elements(slide.slots.default, 'slide-grid')[0].properties.variant).toBe('default');
    expect(slide.issues).toEqual([{ kind: 'html', message: 'Invalid <Grid> variant "arrows"; using "default".' }]);
  });

  test('<v-clicks> straight inside a <Grid> gives each of the grid\u2019s children a step', () => {
    const card = (title: string) => `<Card>\n\n${title}\n\n</Card>`;
    const slide = parseSlide(
      ['<Grid cols="3">', '<v-clicks>', card('One'), card('Two'), card('Three'), '</v-clicks>', '</Grid>'].join('\n\n'),
    );
    expect(elements(slide.slots.default, 'slide-card').map((element) => element.properties.step)).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(slide.clicks).toBe(3);
    expect(slide.issues).toEqual([]);
  });

  test('<Cell> and <Card> carry the tracks they span', () => {
    const slide = parseSlide(
      '<Grid cols="3">\n\n<Cell colSpan="2">\n\nWide\n\n</Cell>\n\n<Card rowSpan="2">\n\nTall\n\n</Card>\n\n</Grid>',
    );
    expect(elements(slide.slots.default, 'slide-cell')[0].properties.colSpan).toBe(2);
    const [card] = elements(slide.slots.default, 'slide-card');
    expect(card.properties.rowSpan).toBe(2);
    // A card still takes a named style, which a cell has no use for.
    expect(card.properties.variant).toBe('default');
    expect(slide.issues).toEqual([]);
  });

  test('<Cell> carries where its text is set and how its image fits', () => {
    const slide = parseSlide(
      '<Grid cols="3">\n\n<Cell align="end">\n\n7\n\n</Cell>\n\n<Cell fit="cover">\n\n![a](a.png)\n\n</Cell>\n\n' +
        '<Cell align="start">\n\nPlain\n\n</Cell>\n\n</Grid>',
    );
    const [aligned, fitted, plain] = elements(slide.slots.default, 'slide-cell');
    expect(aligned.properties.align).toBe('end');
    expect(fitted.properties.fit).toBe('cover');
    // The default alignment is the absence of one.
    expect(plain.properties.align).toBeUndefined();
    expect(slide.issues).toEqual([]);
  });

  test('<Cell role> says what a cell is for, and a role the dialect has no name for falls away', () => {
    const slide = parseSlide(
      '<Grid>\n\n<Cell role="header">\n\nTitle\n\n</Cell>\n\n<Cell>\n\nText\n\n</Cell>\n\n' +
        '<Cell role="aside">\n\nNote\n\n</Cell>\n\n</Grid>',
    );
    const [header, plain, unknown] = elements(slide.slots.default, 'slide-cell');
    expect(header.properties.cellRole).toBe('header');
    expect(plain.properties.cellRole).toBeUndefined();
    expect(unknown.properties.cellRole).toBeUndefined();
    // Never the ARIA attribute, which would name a role the element does not have.
    expect(header.properties.role).toBeUndefined();
    expect(slide.issues).toEqual([{ kind: 'html', message: expect.stringContaining('Invalid <Cell> role "aside"') }]);
  });

  test('a cell alignment or fit the dialect has no name for falls away with an issue', () => {
    const slide = parseSlide('<Grid>\n\n<Cell align="right" fit="fill">\n\nText\n\n</Cell>\n\n</Grid>');
    const [cell] = elements(slide.slots.default, 'slide-cell');
    expect(cell.properties.align).toBeUndefined();
    expect(cell.properties.fit).toBeUndefined();
    expect(slide.issues).toEqual([
      { kind: 'html', message: expect.stringContaining('Invalid <Cell> align "right"') },
      { kind: 'html', message: expect.stringContaining('Invalid <Cell> fit "fill"') },
    ]);
  });

  test('a track count outside the grid falls away with an issue', () => {
    const slide = parseSlide('<Grid cols="40">\n\nToo wide\n\n</Grid>');
    expect(elements(slide.slots.default, 'slide-grid')[0].properties.cols).toBeUndefined();
    expect(slide.issues).toEqual([{ kind: 'html', message: expect.stringContaining('Invalid <Grid> cols') }]);
  });

  test('<Grid> sizes its tracks one by one, as a template does, and a list it cannot read falls away', () => {
    const slide = parseSlide('<Grid cols="2fr 1fr" rows="8rem auto 240px">\n\nCells\n\n</Grid>');
    const [grid] = elements(slide.slots.default, 'slide-grid');
    expect(grid.properties.colTracks).toBe('2fr 1fr');
    expect(grid.properties.rowTracks).toBe('8rem auto 240px');
    expect(grid.properties.cols).toBeUndefined();
    expect(slide.issues).toEqual([]);
    // Even shares are a count, which is what the theme lays down.
    const even = parseSlide('<Grid cols="1fr 1fr 1fr">\n\nCells\n\n</Grid>');
    expect(elements(even.slots.default, 'slide-grid')[0].properties.cols).toBe(3);
    const broken = parseSlide('<Grid cols="2fr wide">\n\nCells\n\n</Grid>');
    expect(elements(broken.slots.default, 'slide-grid')[0].properties.colTracks).toBeUndefined();
    expect(broken.issues).toEqual([
      { kind: 'html', message: expect.stringContaining('Invalid <Grid> cols "2fr wide"') },
    ]);
  });

  test('<Card variant> names a style of its own', () => {
    const slide = parseSlide('<Card variant="outline">\n\n### Title\n\nText\n\n</Card>');
    const [card] = elements(slide.slots.default, 'slide-card');
    expect(card.properties.variant).toBe('outline');
    expect(textOf(card)).toContain('Title');
    expect(slide.issues).toEqual([]);
  });

  test('<Card icon> names a glyph, bare or as a whole symbol', () => {
    const slide = parseSlide(
      '<Card icon="shield-check" tone="info">\n\n### Title\n\n- a\n\n</Card>\n\n' +
        '<Card icon="ph--brain--duotone">\n\n### Title\n\n</Card>',
    );
    const [bare, symbol] = elements(slide.slots.default, 'slide-card');
    // A bare name is the regular Phosphor glyph; a whole symbol is taken as written.
    expect(bare.properties.icon).toBe('ph--shield-check--regular');
    expect(bare.properties.tone).toBe('info');
    expect(symbol.properties.icon).toBe('ph--brain--duotone');
    expect(slide.issues).toEqual([]);
  });

  test('a <Card> with no icon carries none', () => {
    const slide = parseSlide('<Card>\n\n### Title\n\nText\n\n</Card>');
    const [card] = elements(slide.slots.default, 'slide-card');
    expect(card.properties.icon).toBeUndefined();
    expect(card.properties.variant).toBe('default');
    expect(slide.issues).toEqual([]);
  });

  test('a <Card icon> that is not a glyph name falls away with an issue', () => {
    const slide = parseSlide('<Card icon="Shield Check">\n\n### Title\n\n</Card>');
    const [card] = elements(slide.slots.default, 'slide-card');
    expect(card.properties.icon).toBeUndefined();
    expect(textOf(card)).toContain('Title');
    expect(slide.issues).toEqual([{ kind: 'html', message: 'Invalid <Card> icon "Shield Check"; ignored.' }]);
  });

  test('only a <Card> takes an icon', () => {
    const slide = parseSlide('<Box icon="brain">\n\nBoxed\n\n</Box>');
    expect(elements(slide.slots.default, 'slide-box')[0].properties.icon).toBeUndefined();
    expect(slide.issues).toEqual([]);
  });

  test('<List tone> travels with the variant', () => {
    const slide = parseSlide('<List variant="outline" tone="warning">\n\n- a\n\n</List>');
    expect(elements(slide.slots.default, 'ul')[0].properties.tone).toBe('warning');
    expect(slide.issues).toEqual([]);
  });

  test('a block with no tone carries none, so it inherits the one around it', () => {
    const slide = parseSlide('<List variant="outline">\n\n- a\n\n</List>');
    expect(elements(slide.slots.default, 'ul')[0].properties.tone).toBeUndefined();
  });

  test('tone="accent" is kept, so a nested block can return to the slide accent', () => {
    const slide = parseSlide(
      '<Box tone="warning">\n\n<List variant="outline" tone="accent">\n\n- a\n\n</List>\n\n</Box>',
    );
    expect(elements(slide.slots.default, 'slide-box')[0].properties.tone).toBe('warning');
    expect(elements(slide.slots.default, 'ul')[0].properties.tone).toBe('accent');
    expect(slide.issues).toEqual([]);
  });

  test('an unknown tone falls back to the accent and is reported', () => {
    const slide = parseSlide('<Box tone="neon">\n\nBoxed\n\n</Box>');
    expect(elements(slide.slots.default, 'slide-box')[0].properties.tone).toBe('accent');
    expect(slide.issues).toEqual([{ kind: 'html', message: expect.stringContaining('Invalid <Box> tone') }]);
  });

  test('`footer:` switches the deck\u2019s footer on or off for the slide, and anything but a boolean is an issue', () => {
    expect(parseSlide('---\nfooter: false\n---\n\n# One').frontmatter.footer).toBe(false);
    expect(parseSlide('---\nlayout: cover\nfooter: true\n---\n\n# One').frontmatter.footer).toBe(true);
    expect(parseSlide('# One').frontmatter.footer).toBeUndefined();
    const invalid = parseSlide('---\nfooter: sometimes\n---\n\n# One');
    expect(invalid.frontmatter.footer).toBeUndefined();
    expect(invalid.issues).toEqual([{ kind: 'frontmatter', message: expect.stringContaining('footer') }]);
  });

  test('the deck\u2019s counters are tags of the dialect, under Slidev\u2019s names', () => {
    const slide = parseSlide('Slide <SlideCurrentNo /> of <SlidesTotal />');
    expect(elements(slide.slots.default, 'slide-current-no')).toHaveLength(1);
    expect(elements(slide.slots.default, 'slide-total')).toHaveLength(1);
    expect(textOf(slide.slots.default)).toBe('Slide  of ');
    expect(slide.issues).toEqual([]);
    // Written without the closing slash, as a browser reads a tag, and whatever its case.
    const loose = parseSlide('<slidecurrentno> / <SLIDESTOTAL>');
    expect(elements(loose.slots.default, 'slide-current-no')).toHaveLength(1);
    expect(elements(loose.slots.default, 'slide-total')).toHaveLength(1);
    // A counter holds nothing, so it has no closing tag: one written is shown as text.
    const closed = parseSlide('<SlideCurrentNo></SlideCurrentNo>');
    expect(elements(closed.slots.default, 'slide-current-no')).toHaveLength(1);
    expect(textOf(closed.slots.default)).toContain('</SlideCurrentNo>');
  });

  test('a slide overrides theme colors in its own frontmatter', () => {
    const slide = parseSlide('---\naccent: "#ff7a1a"\nseparator: "oklch(0.5 0 0)"\n---\n\n# Title');
    expect(slide.frontmatter.accent).toBe('#ff7a1a');
    expect(slide.frontmatter.separator).toBe('oklch(0.5 0 0)');
    expect(slide.issues).toEqual([]);
  });

  test('a color that is not a plain color is rejected', () => {
    const slide = parseSlide('---\naccent: "url(https://example.com/x.png)"\n---\n\n# Title');
    expect(slide.frontmatter.accent).toBeUndefined();
    expect(slide.issues).toEqual([{ kind: 'frontmatter', message: expect.stringContaining('accent') }]);
  });

  test('a word CSS does not know, or an empty color function, is rejected', () => {
    const named = parseSlide('---\naccent: "notacolor"\n---\n\n# Title');
    expect(named.frontmatter.accent).toBeUndefined();
    expect(named.issues).toEqual([{ kind: 'frontmatter', message: expect.stringContaining('accent') }]);

    const empty = parseSlide('---\ncode: "rgb()"\n---\n\n# Title');
    expect(empty.frontmatter.code).toBeUndefined();
    expect(empty.issues).toEqual([{ kind: 'frontmatter', message: expect.stringContaining('code') }]);

    const short = parseSlide('---\ncode: "rgb(1)"\n---\n\n# Title');
    expect(short.frontmatter.code).toBeUndefined();
    expect(short.issues).toEqual([{ kind: 'frontmatter', message: expect.stringContaining('code') }]);

    // Separators cannot be mixed, and only the sRGB and HSL functions take commas at all.
    const mixed = parseSlide('---\naccent: "rgb(1, 2 3)"\n---\n\n# Title');
    expect(mixed.frontmatter.accent).toBeUndefined();
    expect(mixed.issues).toEqual([{ kind: 'frontmatter', message: expect.stringContaining('accent') }]);

    const commas = parseSlide('---\naccent: "oklch(0.5, 0.1, 240)"\n---\n\n# Title');
    expect(commas.frontmatter.accent).toBeUndefined();
    expect(commas.issues).toEqual([{ kind: 'frontmatter', message: expect.stringContaining('accent') }]);

    // The legacy syntax fixes its component types: no mixing in `rgb()`, percentages in `hsl()`.
    const mixedTypes = parseSlide('---\naccent: "rgb(1, 2%, 3)"\ncode: "hsl(210, 10, 20)"\n---\n\n# Title');
    expect(mixedTypes.frontmatter.accent).toBeUndefined();
    expect(mixedTypes.frontmatter.code).toBeUndefined();
    expect(mixedTypes.issues).toHaveLength(2);

    // A hue is a number, so a percentage in its place is not a color.
    const hue = parseSlide('---\naccent: "hsl(10% 20% 30%)"\n---\n\n# Title');
    expect(hue.frontmatter.accent).toBeUndefined();
    expect(hue.issues).toEqual([{ kind: 'frontmatter', message: expect.stringContaining('accent') }]);

    // The colors CSS does know still pass.
    const valid = parseSlide('---\naccent: "rebeccapurple"\nseparator: "rgb(1 2 3)"\n---\n\n# Title');
    expect(valid.frontmatter.accent).toBe('rebeccapurple');
    expect(valid.issues).toEqual([]);
  });

  test('<Surface> with an invalid ref keeps the element and reports it', () => {
    const slide = parseSlide('<Surface ref="javascript:alert(1)" />');
    expect(elements(slide.slots.default, 'slide-surface')).toHaveLength(1);
    expect(slide.issues).toEqual([{ kind: 'html', message: expect.stringContaining('invalid object reference') }]);
  });

  test('<Surface /> without a ref keeps an empty-ref element and reports it', () => {
    const slide = parseSlide('<Surface />');
    const [surface] = elements(slide.slots.default, 'slide-surface');
    expect(surface.properties.ref).toBe('');
    expect(slide.issues).toEqual([{ kind: 'html', message: expect.stringContaining('requires a ref') }]);
  });

  test('a non-trailing comment is dropped without an issue', () => {
    const slide = parseSlide('# Title\n\n<!-- hidden -->\n\nBody');
    expect(textOf(slide.slots.default)).not.toContain('hidden');
    expect(slide.notes).toBeUndefined();
    expect(slide.issues).toEqual([]);
  });

  test('<svg/onload> stays text', () => {
    const slide = parseSlide('Hi <svg/onload=alert(1)> there');
    expect(elements(slide.slots.default, 'svg')).toEqual([]);
    expect(textOf(slide.slots.default)).toContain('<svg/onload=alert(1)>');
    // CommonMark needs whitespace before attributes, so this is plain text and never reaches the HTML rewrite.
    expect(slide.issues).toEqual([]);
  });

  test.each([
    ['link', '[x](javascript:alert(1))'],
    ['autolink', '<javascript:alert(1)>'],
    ['reference link', '[x][d]\n\n[d]: javascript:alert(1)'],
    ['data:text/html link', '[x](data:text/html,<script>alert(1)</script>)'],
    ['obfuscated scheme', '[x](JaVa&#x09;Script:alert(1))'],
  ])('unsafe %s href is removed', (_, markdown) => {
    const slide = parseSlide(markdown);
    const links = elements(slide.slots.default, 'a');
    expect(links).toHaveLength(1);
    expect(links[0].properties.href).toBe('');
    expect(slide.issues.map((issue) => issue.kind)).toEqual(['html']);
  });

  test.each([
    ['javascript:', '![x](javascript:alert(1))'],
    ['data:text/html', '![x](data:text/html;base64,PHNjcmlwdD4=)'],
  ])('unsafe %s image src is removed', (_, markdown) => {
    const slide = parseSlide(markdown);
    expect(elements(slide.slots.default, 'img')[0].properties.src).toBe('');
    expect(slide.issues.map((issue) => issue.kind)).toEqual(['html']);
  });

  test('safe URLs are kept', () => {
    const svg = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
    const slide = parseSlide(
      `[a](https://dxos.org) [b](mailto:a@b.c) [c](#top) [d](./doc) [e](echo:///A)\n\n![i](${svg})`,
    );
    expect(elements(slide.slots.default, 'a').map((link) => link.properties.href)).toEqual([
      'https://dxos.org',
      'mailto:a@b.c',
      '#top',
      './doc',
      'echo:///A',
    ]);
    expect(elements(slide.slots.default, 'img')[0].properties.src).toBe(svg);
    expect(slide.issues).toEqual([]);
  });

  test('data:image is not allowed as a link href', () => {
    const slide = parseSlide('[x](data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)');
    expect(elements(slide.slots.default, 'a')[0].properties.href).toBe('');
  });

  test('malformed frontmatter keeps the body intact', () => {
    const slide = parseSlide('---\nlayout: [unclosed\n---\n# Body');
    expect(slide.frontmatter).toEqual({});
    expect(slide.layout).toBe('default');
    expect(textOf(slide.slots.default)).toBe('Body');
    expect(slide.issues.map((issue) => issue.kind)).toEqual(['frontmatter']);
  });

  test('frontmatter is parsed and not rendered', () => {
    const slide = parseSlide('---\nlayout: cover\ntitle: Hello\n---\n# Body');
    expect(slide.frontmatter).toEqual({ layout: 'cover', title: 'Hello' });
    expect(slide.layout).toBe('cover');
    expect(textOf(slide.slots.default)).toBe('Body');
  });

  test('unknown layout falls back to default with an issue', () => {
    const slide = parseSlide('---\nlayout: nope\n---\n# Body');
    expect(slide.layout).toBe('default');
    expect(slide.issues).toEqual([{ kind: 'layout', message: expect.stringContaining('nope') }]);
  });

  test('slot markers are line-based, with or without blank lines', () => {
    const slide = parseSlide('# A\n::right::\nB');
    expect(textOf(slide.slots.default)).toBe('A');
    expect(textOf(slide.slots.right)).toBe('B');
    expect(textOf(slide.slots.default)).not.toContain('::');
  });

  test('a slot marker inside a fenced code block is code', () => {
    const slide = parseSlide('```\n::right::\n```');
    expect(textOf(slide.slots.default)).toContain('::right::');
    expect(textOf(slide.slots.right)).toBe('');
  });

  test('only known slot names are markers', () => {
    const slide = parseSlide('# A\n::note::\nB');
    expect(textOf(slide.slots.default)).toContain('::note::');
    expect(textOf(slide.slots.right)).toBe('');
  });

  test('a marker inside a list item does not end the list', () => {
    const slide = parseSlide('- one\n  ::right::\n  two\n- three');
    expect(elements(slide.slots.default, 'ul')).toHaveLength(1);
    expect(elements(slide.slots.default, 'li')).toHaveLength(2);
    expect(textOf(slide.slots.right)).toBe('');
  });

  test('a marker indented four spaces is code, not a marker', () => {
    const slide = parseSlide('# A\n\n    ::right::\n\nB');
    expect(textOf(slide.slots.right)).toBe('');
    expect(textOf(slide.slots.default)).toContain('::right::');
  });
});

describe('parseHeadmatterTheme', () => {
  test('returns a built-in theme name', () => {
    expect(parseHeadmatterTheme('---\ntheme: serif\n---\n\n# Title')).toBe('serif');
  });

  test('an unknown theme is reported and ignored', () => {
    const content = '---\ntheme: seriph\n---\n\n# Title';
    expect(parseHeadmatterTheme(content)).toBeUndefined();
    expect(parseSlide(content).issues.map((issue) => issue.kind)).toEqual(['theme']);
  });

  test('a slide without headmatter has no theme', () => {
    expect(parseHeadmatterTheme('# Title')).toBeUndefined();
  });
});

describe('source ranges', () => {
  const sourceOf = (content: string, element: Element) => {
    const range = parseSourceRange(element.properties.dataSource);
    return range && content.slice(range[0], range[1]);
  };

  test('elements carry their offsets in the slide markdown, frontmatter included', () => {
    const content = '---\nlayout: center\n---\n\n# Title\n\nSome **bold** text.';
    const slide = parseSlide(content);
    expect(sourceOf(content, elements(slide.slots.default, 'h1')[0])).toBe('# Title');
    expect(sourceOf(content, elements(slide.slots.default, 'strong')[0])).toBe('**bold**');
  });

  test('offsets after a slot marker written without blank lines map back to the original text', () => {
    const content = '---\nlayout: two-cols\n---\n# Left\n::right::\n# Right';
    const slide = parseSlide(content);
    expect(sourceOf(content, elements(slide.slots.default, 'h1')[0])).toBe('# Left');
    expect(sourceOf(content, elements(slide.slots.right, 'h1')[0])).toBe('# Right');
  });

  test('a click group spans its children', () => {
    const content = '<v-click>\n\nLater\n\n</v-click>';
    const slide = parseSlide(content);
    const [group] = elements(slide.slots.default, 'slide-click');
    expect(sourceOf(content, group)).toBe('Later');
  });
});

describe('cursor lookups', () => {
  const content = ['# Title', '', '<v-clicks>', '', '- one', '- two', '', '</v-clicks>'].join('\n');
  const slide = parseSlide(content);

  test('stepAtOffset is the step that reveals the text at the offset', () => {
    expect(stepAtOffset(slide, content.indexOf('Title'))).toBe(0);
    expect(stepAtOffset(slide, content.indexOf('one'))).toBe(1);
    expect(stepAtOffset(slide, content.indexOf('two'))).toBe(2);
  });

  test('slotAtOffset names the slot holding the offset', () => {
    const cols = '---\nlayout: two-cols\n---\n# Left\n\n::right::\n\n# Right';
    const parsed = parseSlide(cols);
    expect(slotAtOffset(parsed, cols.indexOf('Left'))).toBe('default');
    expect(slotAtOffset(parsed, cols.indexOf('Right'))).toBe('right');
    expect(slotAtOffset(parsed, 0)).toBeUndefined();
  });
});
