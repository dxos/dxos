//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { MarkdownSlide, type MarkdownSlideProps } from '../components/MarkdownSlide/index.ts';
import { SlidePositionProvider } from '../components/SlideDeck/index.ts';
import { SlideThemeProvider } from '../components/SlideTheme/index.ts';
import { query, slide } from '../testing/slideStory.tsx';
import { SUITE } from '../testing/suiteArt.ts';
import { TestContainer } from '../testing/TestContainer.tsx';

/**
 * The tags the slide DSL adds to markdown, and what each one is for: `<Grid>`, `<Cell>` and `<Card>` lay a slide out
 * in tracks, while `<List>`, `<Table>` and `<Box>` name a variant for the block they wrap. Every story shows the
 * slide over a live editor holding the markdown that renders it, so a span, a variant or a tone can be changed and
 * seen without leaving the story.
 */
const meta = {
  title: 'ui/react-ui-slides/tags/Tags',
  component: MarkdownSlide,
  render: TestContainer,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof MarkdownSlide>;

export default meta;

type Story = StoryObj<typeof meta>;

/** One suite card: the topic's art, its name and its sentence. ECHO leads the grid and takes two columns. */
const card = (index: number) => {
  const topic = SUITE[index];
  return [
    `<Card${topic.colSpan > 1 ? ` colSpan="${topic.colSpan}"` : ''}>`,
    '',
    `![${topic.label}](${topic.image})`,
    '',
    `### ${topic.label}`,
    '',
    topic.description,
    '',
    '</Card>',
  ].join('\n');
};

/**
 * The suite as the docs home lays it out: four columns over two rows, with ECHO two wide, so seven cards fill
 * eight cells.
 */
export const SuiteGrid: Story = {
  args: {
    content: slide(
      { layout: 'default' },
      '<Grid cols="4" rows="2">',
      '',
      ...SUITE.map((_, index) => card(index)),
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    const grid = await query(canvasElement, '[data-variant] > article');
    const cards = canvasElement.querySelectorAll('article');
    // 1. Every topic gets a card, each with its art, its title and its sentence.
    await expect(cards).toHaveLength(SUITE.length);
    await expect(cards[0].querySelector('h3')?.textContent).toBe('ECHO');
    await expect(cards[0].querySelector('img')?.getAttribute('src')).toBe(SUITE[0].image);
    await expect(cards[0].textContent).toContain('context memory');
    // 2. ECHO spans two of the four columns; the rest take one.
    await expect(grid.getAttribute('style')).toContain('--slide-col-span: 2');
    await expect(cards[1].getAttribute('style') ?? '').not.toContain('--slide-col-span');
  },
};

/** The grid alone, holding cells rather than cards: the spans, with nothing drawn in them but their own numbers. */
export const CellSpans: Story = {
  args: {
    content: slide(
      { layout: 'default' },
      '<Grid cols="3" rows="2">',
      '',
      '<Cell colSpan="2">',
      '',
      '<Box variant="card">',
      '',
      'Two columns',
      '',
      '</Box>',
      '',
      '</Cell>',
      '',
      '<Cell rowSpan="2">',
      '',
      '<Box variant="outline">',
      '',
      'Two rows',
      '',
      '</Box>',
      '',
      '</Cell>',
      '',
      '<Cell>',
      '',
      '<Box variant="card">',
      '',
      'One cell',
      '',
      '</Box>',
      '',
      '</Cell>',
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    const grid = await query(canvasElement, '[data-variant="default"]');
    // 1. The grid lays down the three columns and two rows it was asked for.
    await expect(grid.getAttribute('style')).toContain('--slide-grid-cols: 3');
    await expect(grid.getAttribute('style')).toContain('--slide-grid-rows: 2');
    // 2. Each cell spans what it asked for, and a bare cell asks for nothing.
    const cells = grid.querySelectorAll(':scope > div');
    await expect(cells[0].getAttribute('style')).toContain('--slide-col-span: 2');
    await expect(cells[1].getAttribute('style')).toContain('--slide-row-span: 2');
    await expect(cells[2].getAttribute('style') ?? '').not.toContain('-span');
  },
};

/**
 * What a cell says about its own content: `fit` gives an image the whole cell, cropped to it (`cover`) or shown whole
 * inside it (`contain`), `align` sets the cell's text across its width, and `role` sizes it as a title or a footer.
 */
export const CellPlacement: Story = {
  args: {
    content: slide(
      { layout: 'default' },
      '<Grid cols="2" rows="2">',
      '',
      '<Cell fit="cover">',
      '',
      `![${SUITE[0].label}](${SUITE[0].image})`,
      '',
      '</Cell>',
      '',
      '<Cell fit="contain">',
      '',
      `![${SUITE[1].label}](${SUITE[1].image})`,
      '',
      '</Cell>',
      '',
      '<Cell align="center" role="header">',
      '',
      'Centred',
      '',
      '</Cell>',
      '',
      '<Cell align="end" role="footer">',
      '',
      'At the end',
      '',
      '</Cell>',
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    const grid = await query(canvasElement, '[data-variant="default"]');
    const [cover, contain, centred, end] = grid.querySelectorAll<HTMLElement>(':scope > div');
    // 1. Either fit gives the image the cell's own box; only how the picture sits in it differs.
    for (const [cell, fit] of [
      [cover, 'cover'],
      [contain, 'contain'],
    ] as const) {
      const image = await query(cell, 'img');
      const box = cell.getBoundingClientRect();
      const drawn = image.getBoundingClientRect();
      await expect(getComputedStyle(image).objectFit).toBe(fit);
      await expect(drawn.width).toBeCloseTo(box.width, 0);
      await expect(drawn.height).toBeCloseTo(box.height, 0);
    }
    // 2. The rows stay even: an image out of flow does not give its row the image's own height.
    await expect(cover.getBoundingClientRect().height).toBeCloseTo(centred.getBoundingClientRect().height, 0);
    // 3. Each cell's text is set where the cell asked.
    await expect(getComputedStyle(centred).textAlign).toBe('center');
    await expect(getComputedStyle(end).textAlign).toBe('end');
    // 4. A cell that states its role sets its text at the theme's size for it.
    await expect(getComputedStyle(await query(centred, 'p')).fontSize).toBe('100px');
    await expect(getComputedStyle(await query(end, 'p')).fontSize).toBe('36px');
  },
};

/** The three card styles side by side. */
export const CardVariants: Story = {
  args: {
    content: slide(
      { layout: 'default' },
      '<Grid cols="3">',
      '',
      ...['default', 'outline', 'plain'].map((variant) =>
        [
          `<Card variant="${variant}">`,
          '',
          `![${variant}](${SUITE[0].image})`,
          '',
          `### ${variant}`,
          '',
          'A card holds art, a title and a line or two.',
          '',
          '</Card>',
        ].join('\n'),
      ),
      '',
      '</Grid>',
    ),
  },
};

/** One icon card: a Phosphor glyph named by `icon`, a title, and the bullets under it. */
const iconCard = (attributes: string, title: string, ...bullets: string[]) =>
  [`<Card ${attributes}>`, '', `### ${title}`, '', ...bullets.map((bullet) => `- ${bullet}`), '', '</Card>'].join('\n');

/** Three icon cards whose titles wrap differently: one line, then two, then two with a bullet more. */
const ICON_CARDS = [
  iconCard('icon="brain" tone="warning"', 'Shared Memory', 'Beyond silos', 'One graph for people and agents'),
  iconCard('icon="shield-check"', 'Access and Authorization', 'Delegation', 'Policy and auditing'),
  iconCard(
    'icon="users-three" tone="success"',
    'Coordination and Collaboration',
    'Rethinking the User Interface',
    'Agents as peers',
    'Shared context',
  ),
];

/** The titles of a row's cards end on one line however each wraps, so the first bullets of the row are level. */
const expectLevelBodies = async (cards: HTMLElement[]) => {
  const headers = await Promise.all(cards.map((card) => query(card, 'header')));
  const titles = await Promise.all(cards.map((card) => query(card, 'header h3')));
  const first = await Promise.all(cards.map((card) => query(card, 'li')));
  // The story is only a test of this while the titles do wrap differently.
  const lines = titles.map((title) => {
    const style = getComputedStyle(title);
    return Math.round(parseFloat(style.height) / parseFloat(style.lineHeight));
  });
  await expect(lines).toEqual([1, 2, 2]);
  for (const index of [1, 2]) {
    await expect(headers[index].getBoundingClientRect().height).toBeCloseTo(
      headers[0].getBoundingClientRect().height,
      0,
    );
    await expect(first[index].getBoundingClientRect().top).toBeCloseTo(first[0].getBoundingClientRect().top, 0);
  }
};

/**
 * A row of cards with an icon in place of art: `icon` names a Phosphor glyph, which stands with the title as one
 * header and takes the card's `tone`, and the bullets are sized for the card and set under the title. The cards of a
 * row share one header height, so their bullets start level under titles of one line and of two. The deck's font here
 * is Space Grotesk, whose widths are not the default mono's.
 */
export const IconCards: Story = {
  render: (props: MarkdownSlideProps) => (
    <SlideThemeProvider settings={{ font: 'space-grotesk' }}>
      <TestContainer {...props} />
    </SlideThemeProvider>
  ),
  args: {
    content: slide({ layout: 'default' }, '# Problems', '', '<Grid cols="3">', '', ...ICON_CARDS, '', '</Grid>'),
  },
  play: async ({ canvasElement }) => {
    await query(canvasElement, 'article[data-icon] header svg');
    const cards = [...canvasElement.querySelectorAll('article')];
    const rects = cards.map((card) => card.getBoundingClientRect());

    // 1. Three cards of one size, whatever each holds: the third has a longer title and a bullet more.
    await expect(cards).toHaveLength(3);
    for (const rect of rects.slice(1)) {
      await expect(rect.width).toBeCloseTo(rects[0].width, 0);
      await expect(rect.height).toBeCloseTo(rects[0].height, 0);
      await expect(rect.top).toBeCloseTo(rects[0].top, 0);
    }

    // 2. Each card's icon and title are one header: the glyph the card names, then the title beside it.
    const headers = await Promise.all(
      cards.map(async (card) => ({
        card,
        icon: await query(card, 'header svg'),
        title: await query(card, 'header h3'),
      })),
    );
    await expect(headers.map(({ icon }) => icon.getAttribute('data-icon'))).toEqual([
      'ph--brain--regular',
      'ph--shield-check--regular',
      'ph--users-three--regular',
    ]);
    for (const { icon, title } of headers) {
      // The icon is one title line tall and stands on the title's first line, at the card's padding.
      await expect(getComputedStyle(title).fontSize).toBe('56px');
      await expect(getComputedStyle(icon).height).toBe(getComputedStyle(title).lineHeight);
      await expect(icon.getBoundingClientRect().top).toBeCloseTo(title.getBoundingClientRect().top, 0);
      await expect(icon.getBoundingClientRect().right).toBeLessThan(title.getBoundingClientRect().left);
    }

    // 3. The icon takes the card's tone; a card with none keeps the deck's accent.
    await expect(cards.map((card) => card.dataset.tone)).toEqual(['warning', undefined, 'success']);
    await expect(new Set(headers.map(({ icon }) => getComputedStyle(icon).color)).size).toBe(3);

    // 4. The bullets are the card's own: its list size rather than the slide's, each marker drawn inside the card
    // under the icon, and the text starting where the title does.
    for (const { card, icon, title } of headers) {
      const items = [...card.querySelectorAll('li')];
      await expect(items.length).toBeGreaterThanOrEqual(2);
      for (const item of items) {
        const style = getComputedStyle(item);
        const marker = getComputedStyle(item, '::before');
        const box = item.getBoundingClientRect();
        // The slide is scaled to fit the story, so a computed length is converted to the screen's pixels.
        const scale = box.width / item.offsetWidth;
        await expect(style.fontSize).toBe('40px');
        await expect(marker.content).toBe('"•"');
        await expect(marker.textAlign).toBe('center');
        await expect(box.left).toBeCloseTo(icon.getBoundingClientRect().left, 0);
        await expect(parseFloat(marker.width) * scale).toBeCloseTo(icon.getBoundingClientRect().width, 0);
        await expect(box.left + parseFloat(style.paddingLeft) * scale).toBeCloseTo(
          title.getBoundingClientRect().left,
          0,
        );
        await expect(box.right).toBeLessThanOrEqual(card.getBoundingClientRect().right);
      }
    }

    // 5. A one-line title beside two-line titles: every header is as tall as the tallest, and the bullets start level.
    await expectLevelBodies(cards);
  },
};

/**
 * `<Grid align>` gives a grid the height of what it holds and places it in the space left to it, here in the middle
 * of the slide under its title; without it a grid fills that space, as in the story above. The cards of the row still
 * share one height, the tallest card's.
 */
export const GridAlign: Story = {
  render: IconCards.render,
  args: {
    content: slide(
      { layout: 'default' },
      '# Problems',
      '',
      '<Grid cols="3" align="center">',
      '',
      ...ICON_CARDS,
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    const grid = await query(canvasElement, '[data-align="center"]');
    const slot = await query(canvasElement, '[data-slot="default"]');
    const heading = await query(canvasElement, '[data-slide] h1');
    await query(canvasElement, 'article[data-icon] header svg');
    const cards = [...canvasElement.querySelectorAll('article')];
    const rects = cards.map((card) => card.getBoundingClientRect());

    // 1. The grid is as tall as its cards, which is less than the space under the title.
    const space = slot.getBoundingClientRect().bottom - heading.getBoundingClientRect().bottom;
    await expect(grid.getBoundingClientRect().height).toBeCloseTo(rects[0].height, 0);
    await expect(grid.getBoundingClientRect().height).toBeLessThan(space / 2);

    // 2. It stands in the middle of that space: the room over it and under it is the same.
    const style = getComputedStyle(grid);
    await expect(parseFloat(style.marginTop)).toBeGreaterThan(0);
    await expect(parseFloat(style.marginTop)).toBeCloseTo(parseFloat(style.marginBottom), 0);
    await expect(grid.getBoundingClientRect().bottom).toBeLessThan(slot.getBoundingClientRect().bottom);

    // 3. The three cards are one height, the tallest's, and their bullets still start level.
    for (const rect of rects.slice(1)) {
      await expect(rect.height).toBeCloseTo(rects[0].height, 0);
      await expect(rect.top).toBeCloseTo(rects[0].top, 0);
    }
    await expectLevelBodies(cards);
  },
};

/**
 * Icon cards beside something that is not a card. Every child of the grid takes a whole row, so the box stands beside
 * the first card at its height, and the two cards after it start a row of their own with their headers level.
 */
export const IconCardsBesideBox: Story = {
  render: IconCards.render,
  args: {
    content: slide(
      { layout: 'default' },
      '<Grid cols="2" align="center">',
      '',
      iconCard('icon="brain"', 'One', 'First'),
      '<Box variant="card">',
      '',
      'A box, directly in the grid.',
      '',
      '</Box>',
      iconCard('icon="shield-check"', 'Two', 'Second'),
      iconCard('icon="users-three"', 'Three, with a title long enough to wrap onto a second line', 'Third'),
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    await query(canvasElement, 'article[data-icon] header svg');
    const box = await query(canvasElement, 'div[data-variant="card"]');
    const [one, two, three] = [...canvasElement.querySelectorAll('article')];

    // 1. The box covers the whole of the first row, as the card beside it does.
    await expect(box.getBoundingClientRect().top).toBeCloseTo(one.getBoundingClientRect().top, 0);
    await expect(box.getBoundingClientRect().height).toBeCloseTo(one.getBoundingClientRect().height, 0);

    // 2. The next two cards share the second row: one top, one header height, and bullets that start level.
    await expect(two.getBoundingClientRect().top).toBeGreaterThan(one.getBoundingClientRect().bottom);
    await expect(three.getBoundingClientRect().top).toBeCloseTo(two.getBoundingClientRect().top, 0);
    const [short, long] = await Promise.all([query(two, 'header'), query(three, 'header')]);
    await expect(short.getBoundingClientRect().height).toBeCloseTo(long.getBoundingClientRect().height, 0);
    const [second, third] = await Promise.all([query(two, 'li'), query(three, 'li')]);
    await expect(third.getBoundingClientRect().top).toBeCloseTo(second.getBoundingClientRect().top, 0);
  },
};

/**
 * Four icon cards of a progression, whose titles wrap differently, the last a single word too long for a quarter of
 * the slide at a plain card's title size.
 */
const FLOW_CARDS = [
  iconCard('icon="chat-circle"', 'Chat', 'Search', 'A model in a separate window'),
  iconCard('icon="code"', 'Vibe coding with agents', 'Describe it and the model builds it'),
  iconCard('icon="users-three" tone="success"', 'Cowork', 'Claude inside your existing apps'),
  iconCard('icon="rocket-launch" tone="warning"', 'SuperAgents', 'The assistant becomes the app'),
];

/** The cards of a flow grid's one row are one size on one line, with their headers and first bullets level. */
const expectLevelRow = async (cards: HTMLElement[]) => {
  const rects = cards.map((card) => card.getBoundingClientRect());
  const headers = await Promise.all(cards.map((card) => query(card, 'header')));
  const first = await Promise.all(cards.map((card) => query(card, 'li')));
  for (const index of cards.keys()) {
    await expect(rects[index].width).toBeCloseTo(rects[0].width, 0);
    await expect(rects[index].height).toBeCloseTo(rects[0].height, 0);
    await expect(rects[index].top).toBeCloseTo(rects[0].top, 0);
    await expect(headers[index].getBoundingClientRect().height).toBeCloseTo(
      headers[0].getBoundingClientRect().height,
      0,
    );
    await expect(first[index].getBoundingClientRect().top).toBeCloseTo(first[0].getBoundingClientRect().top, 0);
  }
};

/**
 * `<Grid variant="flow">` is the grid with an arrow in each gap between the children of a row, for a progression of
 * cards that are still the grid's: one size, with the icon cards' headers level, and placed by `align`.
 */
export const FlowGrid: Story = {
  render: IconCards.render,
  args: {
    content: slide(
      { layout: 'default' },
      '# How we got here',
      '',
      '<Grid cols="4" align="center" variant="flow">',
      '',
      ...FLOW_CARDS,
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    const grid = await query(canvasElement, '[data-variant="flow"]');
    await query(canvasElement, 'article[data-icon] header svg');
    const cards = [...grid.querySelectorAll<HTMLElement>(':scope > article')];
    await expect(cards).toHaveLength(4);

    // 1. Four cards of one size on one row, headers and first bullets level, as in a grid with no arrows.
    await expectLevelRow(cards);

    // 2. An arrow into every card from the one before it, in a box that is the gap between the two: it ends at the
    // card's edge and is as wide as the gap, so the glyph is centred between them.
    const gap = parseFloat(getComputedStyle(grid).columnGap);
    await expect(gap).toBe(96);
    for (const card of cards.slice(1)) {
      const arrow = getComputedStyle(card, '::before');
      await expect(arrow.content).toBe('"→"');
      await expect(parseFloat(arrow.width)).toBe(gap);
      await expect(parseFloat(arrow.right)).toBeCloseTo(card.offsetWidth, 0);
      await expect(arrow.textAlign).toBe('center');
      // The card lets the arrow out of its own box.
      await expect(getComputedStyle(card).overflowX).toBe('visible');
    }

    // 3. The arrow into the first card would stand outside the grid, which cuts it off.
    await expect(getComputedStyle(grid).overflowX).toBe('clip');
    await expect(cards[0].getBoundingClientRect().left).toBeCloseTo(grid.getBoundingClientRect().left, 0);

    // 4. A flow's cards are narrow, so their titles are a step under a plain card's, all four at one size, and a
    // long single word stays inside its header's padding. The icon is still one title line tall, on its first line.
    for (const card of cards) {
      const header = await query(card, 'header');
      const title = await query(card, 'header h3');
      const icon = await query(card, 'header svg');
      const box = card.getBoundingClientRect();
      const scale = box.width / card.offsetWidth;
      await expect(getComputedStyle(title).fontSize).toBe('48px');
      await expect(getComputedStyle(icon).height).toBe(getComputedStyle(title).lineHeight);
      await expect(icon.getBoundingClientRect().top).toBeCloseTo(title.getBoundingClientRect().top, 0);
      // Measured against the card, not the header: a header whose title does not fit grows past the card with it.
      await expect(header.getBoundingClientRect().right).toBeCloseTo(box.right, 0);
      await expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(
        box.right - parseFloat(getComputedStyle(header).paddingRight) * scale,
      );
      // The bullets' markers stay under the icon, and their text under the title.
      const item = await query(card, 'li');
      await expect(item.getBoundingClientRect().left).toBeCloseTo(icon.getBoundingClientRect().left, 0);
      await expect(
        item.getBoundingClientRect().left + parseFloat(getComputedStyle(item).paddingLeft) * scale,
      ).toBeCloseTo(title.getBoundingClientRect().left, 0);
    }
  },
};

/** The cards a flow grid cuts the arrow off for: those whose start edge is the grid's own. */
const rowStarts = (grid: Element, cards: HTMLElement[]) =>
  cards.map((card) => Math.abs(card.getBoundingClientRect().left - grid.getBoundingClientRect().left) < 1);

/**
 * A flow grid's arrows follow the layout, whatever its children span. The first card covers two of three columns and
 * the next does not fit beside it, so the first row stops short of the grid's edge with no arrow into the empty
 * column; the arrow into the last card is the only one.
 */
export const FlowGridSpans: Story = {
  render: IconCards.render,
  args: {
    content: slide(
      { layout: 'default' },
      '<Grid cols="3" align="center" variant="flow">',
      '',
      iconCard('icon="chat-circle" colSpan="2"', 'Chat', 'Covers two columns'),
      iconCard('icon="code" colSpan="2"', 'Vibe coding', 'Starts the second row'),
      iconCard('icon="users-three"', 'Cowork', 'Ends it'),
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    const grid = await query(canvasElement, '[data-variant="flow"]');
    await query(canvasElement, 'article[data-icon] header svg');
    const cards = [...grid.querySelectorAll<HTMLElement>(':scope > article')];
    const [chat, code, cowork] = cards;

    // 1. Two rows: the first card alone, then the other two side by side.
    await expect(code.getBoundingClientRect().top).toBeGreaterThan(chat.getBoundingClientRect().bottom);
    await expect(cowork.getBoundingClientRect().top).toBeCloseTo(code.getBoundingClientRect().top, 0);
    // The first row stops a column short of the grid's edge, and nothing is drawn after it.
    await expect(chat.getBoundingClientRect().right).toBeLessThan(grid.getBoundingClientRect().right - 1);
    await expect(getComputedStyle(chat, '::after').content).toBe('none');

    // 2. Each of the first two starts a row, where the grid cuts its arrow off; the third takes one from the second.
    await expect(getComputedStyle(grid).overflowX).toBe('clip');
    await expect(rowStarts(grid, cards)).toEqual([true, true, false]);
    await expect(getComputedStyle(cowork, '::before').content).toBe('"→"');
  },
};

/**
 * A card that spans rows takes a column out of the rows under it. The layout places the cards, and each arrow goes
 * with the card it points at, so no count of columns has to agree with it: B and C each take an arrow from A, D
 * starts the third row, and E takes one from D.
 */
export const FlowGridRowSpan: Story = {
  render: IconCards.render,
  args: {
    content: slide(
      { layout: 'default' },
      '<Grid cols="2" align="center" variant="flow">',
      '',
      iconCard('icon="chat-circle" rowSpan="2"', 'A', 'Two rows tall'),
      iconCard('icon="code"', 'B', 'Beside A'),
      iconCard('icon="users-three"', 'C', 'Beside A, under B'),
      iconCard('icon="rocket-launch"', 'D', 'Starts the third row'),
      iconCard('icon="flag"', 'E', 'Ends it'),
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    const grid = await query(canvasElement, '[data-variant="flow"]');
    await query(canvasElement, 'article[data-icon] header svg');
    const cards = [...grid.querySelectorAll<HTMLElement>(':scope > article')];
    const [first, second, third, fourth, fifth] = cards.map((card) => card.getBoundingClientRect());

    // 1. A is two rows tall, with B and C beside it one over the other; D and E share the row under them.
    await expect(second.top).toBeCloseTo(first.top, 0);
    await expect(third.top).toBeGreaterThan(second.bottom);
    await expect(third.bottom).toBeCloseTo(first.bottom, 0);
    await expect(third.left).toBeCloseTo(second.left, 0);
    await expect(fourth.top).toBeGreaterThan(first.bottom);
    await expect(fifth.top).toBeCloseTo(fourth.top, 0);

    // 2. A and D start rows; every other card has a card beside it at its start edge, and an arrow from it.
    await expect(rowStarts(grid, cards)).toEqual([true, false, false, true, false]);
    for (const card of [cards[1], cards[2], cards[4]]) {
      await expect(getComputedStyle(card, '::before').content).toBe('"→"');
    }
  },
};

/**
 * `<v-clicks>` straight inside a grid reveals the grid's children one per click. Each is still the grid's own child,
 * so a card yet to come holds its place and the row never shifts, and an arrow waits for the card it points at.
 */
export const FlowGridBuild: Story = {
  render: IconCards.render,
  args: {
    step: 2,
    content: slide(
      { layout: 'default' },
      '# How we got here',
      '',
      '<Grid cols="4" align="center" variant="flow">',
      '',
      '<v-clicks>',
      '',
      ...FLOW_CARDS,
      '',
      '</v-clicks>',
      '',
      '</Grid>',
    ),
  },
  play: async ({ canvasElement }) => {
    const grid = await query(canvasElement, '[data-variant="flow"]');
    await query(canvasElement, 'article[data-icon] header svg');

    // 1. The four cards are the grid's only children: the click tag leaves no box between them and the grid.
    await expect([...grid.children].map((child) => child.tagName)).toEqual([
      'ARTICLE',
      'ARTICLE',
      'ARTICLE',
      'ARTICLE',
    ]);
    const cards = [...grid.querySelectorAll<HTMLElement>(':scope > article')];

    // 2. Two cards are out; the two to come hold their place, so the row is laid out as it will be when it is whole.
    await expect(cards.map((card) => card.classList.contains('invisible'))).toEqual([false, false, true, true]);
    await expectLevelRow(cards);

    // 3. The arrow into the second card is drawn; the one into the third is hidden with the card it points at.
    await expect(getComputedStyle(cards[1], '::before').content).toBe('"→"');
    await expect(getComputedStyle(cards[1], '::before').visibility).toBe('visible');
    await expect(getComputedStyle(cards[2], '::before').visibility).toBe('hidden');

    // 4. Clicking the slide runs the build on: the third card appears, and with it the arrow that was waiting.
    await userEvent.click(cards[0]);
    await waitFor(() => expect(cards[2].classList.contains('invisible')).toBe(false));
    await expect(getComputedStyle(cards[2], '::before').visibility).toBe('visible');
    await expect(getComputedStyle(cards[3], '::before').visibility).toBe('hidden');
    await expectLevelRow(cards);
  },
};

const COUNTERS = slide(
  { layout: 'center' },
  '# Slide <SlideCurrentNo /> of <SlidesTotal />',
  '',
  'The counters are text like any other: here in a heading, and in **<SlideCurrentNo />** a paragraph.',
);

const counterValues = (canvasElement: HTMLElement, counter: 'current' | 'total') =>
  [...canvasElement.querySelectorAll(`[data-slide] [data-slide-counter="${counter}"]`)].map(
    (element) => element.textContent,
  );

/**
 * `<SlideCurrentNo />` and `<SlidesTotal />` (Slidev's names) draw the slide's number and the deck's count, wherever
 * they are written. The deck that draws the slide says which they are; here the story stands in for one.
 */
export const Counters: Story = {
  render: (props: MarkdownSlideProps) => (
    <SlidePositionProvider current={3} total={12}>
      <TestContainer {...props} />
    </SlidePositionProvider>
  ),
  args: { content: COUNTERS },
  play: async ({ canvasElement }) => {
    const heading = await query(canvasElement, '[data-slide] h1');
    await expect(heading.textContent).toBe('Slide 3 of 12');
    await expect(counterValues(canvasElement, 'current')).toEqual(['3', '3']);
    await expect(counterValues(canvasElement, 'total')).toEqual(['12']);
    // Digits of one width, so a number that changes from slide to slide does not move what follows it.
    const counter = await query(canvasElement, '[data-slide] [data-slide-counter="current"]');
    await expect(getComputedStyle(counter).fontVariantNumeric).toBe('tabular-nums');
  },
};

/** Outside a deck a slide has no number, so each counter draws a dash that shows where one goes. */
export const CountersOutsideDeck: Story = {
  args: { content: COUNTERS },
  play: async ({ canvasElement }) => {
    const heading = await query(canvasElement, '[data-slide] h1');
    await expect(heading.textContent).toBe('Slide \u2013 of \u2013');
    await expect(counterValues(canvasElement, 'total')).toEqual(['\u2013']);
  },
};

/** `<List variant>` styles a markdown list without changing what it is: numbered cards beside outlined claims. */
export const ListVariants: Story = {
  args: {
    content: slide(
      { layout: 'two-cols-header' },
      '# Three technologies, two claims',
      '',
      '::left::',
      '',
      "#### What we'll show you",
      '',
      '<List variant="steps">',
      '',
      '1. ECHO',
      '2. Agents',
      '3. Composer',
      '',
      '</List>',
      '',
      '::right::',
      '',
      '#### What we claim',
      '',
      '<List variant="outline">',
      '',
      '- Category-leading apps can replace the current generation of SaaS',
      '- Composer can become the leading agent harness, beating Cowork, across models',
      '',
      '</List>',
    ),
  },
  play: async ({ canvasElement }) => {
    const steps = await query(canvasElement, '[data-slot="left"] ol[data-variant="steps"]');
    await expect(steps.querySelectorAll('li')).toHaveLength(3);
    const outline = await query(canvasElement, '[data-slot="right"] ul[data-variant="outline"]');
    await expect(outline.textContent).toContain('agent harness');
  },
};

/** Every list variant, on the plain list each one restyles. */
export const ListVariantGallery: Story = {
  args: {
    content: slide(
      { layout: 'three-cols' },
      '#### Cards',
      '',
      '<List variant="cards">',
      '',
      '- ECHO',
      '- Agents',
      '',
      '</List>',
      '',
      '::middle::',
      '',
      '#### Steps',
      '',
      '<List variant="steps">',
      '',
      '1. **ECHO** holds the data',
      '   - replicated',
      '   - local-first',
      '2. Agents',
      '',
      '</List>',
      '',
      '::right::',
      '',
      '#### Outline',
      '',
      '<List variant="outline">',
      '',
      '- ECHO',
      '- Agents',
      '',
      '</List>',
    ),
  },
  play: async ({ canvasElement }) => {
    await query(canvasElement, '[data-variant="cards"]');
    const steps = await query(canvasElement, '[data-variant="steps"]');
    await query(canvasElement, '[data-variant="outline"]');

    // The counter is drawn beside the content, so a step's own markdown stays in one flow: a flex item would
    // have made `**ECHO**` a box of its own, separated from the rest of the sentence by the row's gap.
    const [item] = steps.querySelectorAll('li');
    await expect(getComputedStyle(item).display).toBe('list-item');
    await expect(getComputedStyle(item, '::before').position).toBe('absolute');

    // A nested list is block content under the step's text, not a column beside it, and takes the plain list
    // classes rather than the step's: only the list the tag wrapped carries the variant.
    const nested = item.querySelector('ul')!;
    await expect(nested.dataset.variant).toBeUndefined();
    await expect(nested.getBoundingClientRect().top).toBeGreaterThan(item.getBoundingClientRect().top);
    await expect(nested.getBoundingClientRect().width).toBeGreaterThan(item.getBoundingClientRect().width / 2);
  },
};

/** `<Table variant>` styles a GFM table the same way `<List>` styles a list. */
export const TableVariants: Story = {
  args: {
    content: slide(
      { layout: 'two-cols-header' },
      '# Where the work runs',
      '',
      '::left::',
      '',
      '#### Rows',
      '',
      '<Table variant="rows">',
      '',
      '| Layer | Runs on |',
      '| --- | --- |',
      '| ECHO | The device |',
      '| Agents | The device or EDGE |',
      '| Composer | The browser |',
      '',
      '</Table>',
      '',
      '::right::',
      '',
      '#### Cards',
      '',
      '<Table variant="cards">',
      '',
      '| Layer | Runs on |',
      '| --- | --- |',
      '| ECHO | The device |',
      '| Agents | The device or EDGE |',
      '| Composer | The browser |',
      '',
      '</Table>',
    ),
  },
  play: async ({ canvasElement }) => {
    const rows = await query(canvasElement, '[data-slot="left"] table[data-variant="rows"]');
    await expect(rows.querySelectorAll('tbody tr')).toHaveLength(3);
    await query(canvasElement, '[data-slot="right"] table[data-variant="cards"]');
  },
};

/** `<Box variant>` is the generic container: it wraps whatever it holds, including a styled list. */
export const BoxVariants: Story = {
  args: {
    content: slide(
      { layout: 'two-cols-header' },
      '# Two claims',
      '',
      '::left::',
      '',
      '<Box variant="card">',
      '',
      '### Today',
      '',
      'Category-leading apps can replace the current generation of SaaS.',
      '',
      '</Box>',
      '',
      '::right::',
      '',
      '<Box variant="outline">',
      '',
      '### Next',
      '',
      '<List variant="steps">',
      '',
      '1. Beat Cowork',
      '2. Across models',
      '',
      '</List>',
      '',
      '</Box>',
    ),
  },
  play: async ({ canvasElement }) => {
    const card = await query(canvasElement, '[data-slot="left"] div[data-variant="card"]');
    await expect(card.textContent).toContain('Today');
    const outline = await query(canvasElement, '[data-slot="right"] div[data-variant="outline"]');
    await expect(outline.querySelector('ol[data-variant="steps"]')).not.toBeNull();
  },
};

/**
 * The three ways a deck repaints a variant: the deck's theme (the `SlideThemeProvider` around the story), the slide's
 * own frontmatter, and a `tone` on one block.
 */
export const ThemeOverrides: Story = {
  render: (props: MarkdownSlideProps) => (
    <SlideThemeProvider settings={{ code: '#15202b', separator: '#2b3a4a' }}>
      <TestContainer {...props} />
    </SlideThemeProvider>
  ),
  args: {
    content: slide(
      { layout: 'two-cols-header', accent: '#ff7a1a' },
      '# Overrides',
      '',
      '::left::',
      '',
      "#### The slide's accent",
      '',
      '<List variant="steps">',
      '',
      '1. ECHO',
      '2. Agents',
      '',
      '</List>',
      '',
      '::right::',
      '',
      '#### One block, another tone',
      '',
      '<Box variant="outline" tone="info">',
      '',
      'Replaces the accent for this box only.',
      '',
      '<List variant="outline" tone="accent">',
      '',
      "- Back to the slide's accent",
      '',
      '</List>',
      '',
      '</Box>',
    ),
  },
  play: async ({ canvasElement }) => {
    const steps = await query(canvasElement, 'ol[data-variant="steps"]');
    await expect(getComputedStyle(steps).getPropertyValue('--slide-accent').trim()).toBe('#ff7a1a');
    const box = await query(canvasElement, 'div[data-tone="info"]');
    await expect(getComputedStyle(box).getPropertyValue('--slide-accent').trim()).not.toBe('#ff7a1a');

    // `tone="accent"` inside a toned box returns to the slide's accent instead of inheriting the box's.
    const nested = await query(canvasElement, 'ul[data-tone="accent"]');
    await expect(getComputedStyle(nested).getPropertyValue('--slide-accent').trim()).toBe('#ff7a1a');
  },
};

/**
 * A deck's theme colors each heading level apart from the accent. The deck here sets only the second level: the
 * first still follows the accent, and inside a toned box it follows the tone, while the second keeps its own color.
 */
export const HeadingColors: Story = {
  render: (props: MarkdownSlideProps) => (
    <SlideThemeProvider settings={{ accent: '#2d6fff', subheading: '#336288' }}>
      <TestContainer {...props} />
    </SlideThemeProvider>
  ),
  args: {
    content: slide(
      { layout: 'default' },
      '# Follows the accent',
      '',
      '## Takes the subheading color',
      '',
      '### As does a third level',
      '',
      '<Box variant="outline" tone="warning">',
      '',
      '# Follows the tone',
      '',
      '## Keeps the subheading color',
      '',
      '</Box>',
    ),
  },
  play: async ({ canvasElement }) => {
    const color = async (selector: string) => getComputedStyle(await query(canvasElement, selector)).color;
    await expect(await color('[data-slide] h1')).toBe('rgb(45, 111, 255)');
    await expect(await color('[data-slide] h2')).toBe('rgb(51, 98, 136)');
    await expect(await color('[data-slide] h3')).toBe('rgb(51, 98, 136)');

    // Unset, the first level reads the accent where it stands, which the box has rebound to its tone.
    const box = await query(canvasElement, 'div[data-tone="warning"]');
    await expect(await color('div[data-tone="warning"] h1')).toBe(getComputedStyle(box).borderTopColor);
    await expect(await color('div[data-tone="warning"] h1')).not.toBe('rgb(45, 111, 255)');
    await expect(await color('div[data-tone="warning"] h2')).toBe('rgb(51, 98, 136)');
  },
};

/**
 * Bold text is set in the subheading color at the body's weight, so color alone marks it. A flow card is the
 * exception: there bold is the card's title, which keeps the card's color and a bold weight. The deck here gives each
 * heading level a color of its own, which shows that bold follows the second.
 */
export const StrongText: Story = {
  render: (props: MarkdownSlideProps) => (
    <SlideThemeProvider settings={{ heading: '#CA6346', subheading: '#336288' }}>
      <TestContainer {...props} />
    </SlideThemeProvider>
  ),
  args: {
    content: slide(
      { layout: 'default' },
      '# Bold text',
      '',
      '## Takes the subheading color',
      '',
      '- **ECHO** holds the data',
      '- **Agents** act on it',
      '',
      '<List variant="flow">',
      '',
      '1. **Chat** A model in a separate window',
      '2. **Cowork** Claude working inside your existing apps',
      '',
      '</List>',
    ),
  },
  play: async ({ canvasElement }) => {
    const color = async (selector: string) => getComputedStyle(await query(canvasElement, selector)).color;
    await expect(await color('[data-slide] h1')).toBe('rgb(202, 99, 70)');
    await expect(await color('[data-slide] h2')).toBe('rgb(51, 98, 136)');

    const item = await query(canvasElement, '[data-slide] ul > li');
    const strong = await query(canvasElement, '[data-slide] ul > li strong');
    await expect(getComputedStyle(strong).color).toBe('rgb(51, 98, 136)');
    await expect(getComputedStyle(strong).fontWeight).toBe(getComputedStyle(item).fontWeight);

    const card = await query(canvasElement, 'ol[data-variant="flow"] > li');
    const title = await query(canvasElement, 'ol[data-variant="flow"] > li strong');
    await expect(getComputedStyle(title).color).toBe(getComputedStyle(card).color);
    await expect(getComputedStyle(title).fontWeight).toBe('700');
  },
};

/**
 * `<List variant="flow">` lays the items out as a row of cards with an arrow in each gap, and `active` marks the
 * one the story has reached. The item's own markdown names its parts: emphasis is the label, strong is the title.
 */
export const FlowVariant: Story = {
  args: {
    content: slide(
      { layout: 'default' },
      '# How we got here',
      '',
      '<List variant="flow" active="4">',
      '',
      '1. **Chat** A model in a separate window',
      '2. **Vibe coding** Describe it and the model builds it',
      '3. *Now* **Cowork** Claude working inside your existing apps',
      '4. *Next* **Replacing apps** The assistant becomes the app',
      '',
      '</List>',
    ),
  },
  play: async ({ canvasElement }) => {
    const flow = await query(canvasElement, 'ol[data-variant="flow"]');
    const items = [...flow.querySelectorAll('li')];
    await expect(items).toHaveLength(4);

    // The cards share the row, so each one's top edge is the same and the last carries no arrow.
    await expect(getComputedStyle(flow).gridAutoFlow).toContain('column');
    await expect(items[3].getBoundingClientRect().top).toBeCloseTo(items[0].getBoundingClientRect().top, 0);
    await expect(getComputedStyle(items[0], '::after').content).toBe('"→"');
    await expect(getComputedStyle(items[3], '::after').content).toBe('none');

    // The arrow's box is the gap between two cards, with the glyph in the middle of it: an arrow hung off the
    // card's edge sat against the next card.
    const arrow = getComputedStyle(items[0], '::after');
    await expect(parseFloat(arrow.width)).toBeCloseTo(parseFloat(getComputedStyle(flow).columnGap), 0);
    await expect(arrow.textAlign).toBe('center');

    // `active` marks the fourth item, and only it.
    await expect(items.filter((item) => item.dataset.active !== undefined)).toEqual([items[3]]);
  },
};

/** The row composes with `<v-clicks>`, so a build reveals the cards one at a time. */
export const FlowBuild: Story = {
  args: {
    step: 2,
    content: slide(
      { layout: 'default' },
      '# How we got here',
      '',
      '<v-clicks>',
      '',
      '<List variant="flow" active="4">',
      '',
      '1. **Chat** A model in a separate window',
      '2. **Vibe coding** Describe it and the model builds it',
      '3. *Now* **Cowork** Claude working inside your existing apps',
      '4. *Next* **Replacing apps** The assistant becomes the app',
      '',
      '</List>',
      '',
      '</v-clicks>',
    ),
  },
  play: async ({ canvasElement }) => {
    const flow = await query(canvasElement, 'ol[data-variant="flow"]');
    const items = [...flow.querySelectorAll('li')];
    // Two cards are out; the rest hold their place in the row so the layout never shifts as the build runs.
    await expect(items.map((item) => item.classList.contains('invisible'))).toEqual([false, false, true, true]);
    await expect(items[3].getBoundingClientRect().top).toBeCloseTo(items[0].getBoundingClientRect().top, 0);

    // The arrow between the two revealed cards is drawn; the one that would point at a card still to come is not.
    await expect(getComputedStyle(items[0], '::after').content).toBe('"→"');
    await expect(getComputedStyle(items[1], '::after').content).toBe('none');

    // Clicking the slide runs the build on, and the arrow that was waiting is drawn with the card it points at.
    await userEvent.click(items[0]);
    await waitFor(() => expect(items[2].classList.contains('invisible')).toBe(false));
    await expect(getComputedStyle(items[1], '::after').content).toBe('"→"');
  },
};

/** A list nested in a flow card is the card's: set at the card's size, with its markers inside the card. */
export const FlowNestedList: Story = {
  args: {
    content: slide(
      { layout: 'default' },
      '# How we got here',
      '',
      '<List variant="flow">',
      '',
      '1. **Chat** A model in a separate window',
      '   - Search',
      '   - Summaries of long documents',
      '2. **Vibe coding** Describe it and the model builds it',
      '   - Prototypes',
      '3. **Cowork** Claude working inside your existing apps',
      '   - Delegation',
      '   - Review',
      '4. **Replacing apps** The assistant becomes the app',
      '   - Generated interfaces',
      '',
      '</List>',
    ),
  },
  play: async ({ canvasElement }) => {
    const flow = await query(canvasElement, 'ol[data-variant="flow"]');
    const cards = [...flow.querySelectorAll<HTMLElement>(':scope > li')];
    await expect(cards).toHaveLength(4);
    for (const card of cards) {
      const list = await query(card, 'ul');
      const box = card.getBoundingClientRect();
      // The nested list stays inside the card, with room at its start for the markers.
      await expect(list.getBoundingClientRect().left).toBeGreaterThan(box.left);
      await expect(list.getBoundingClientRect().right).toBeLessThanOrEqual(box.right);
      for (const item of list.querySelectorAll('li')) {
        // No line of an item runs past the card: the text wraps inside it.
        await expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth);
        // The card's own size, where a plain nested list would take the slide's 48px.
        await expect(getComputedStyle(item).fontSize).toBe(getComputedStyle(card).fontSize);
        await expect(getComputedStyle(item, '::after').content).toBe('none');
      }
    }
    await expect(getComputedStyle(cards[0]).fontSize).toBe('32px');
  },
};
