// @vitest-environment node

//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { type Node, Plot } from 'wordgard/doc';
import { Alignment, Code, CodeBlockLanguage, Emphasis, ImageAlt, Link, Strikethrough, Strong } from 'wordgard/types';

import { ObjectLabel } from '../objects.ts';
import { Frontmatter, TaskItem } from '../schema.ts';
import { fromMarkdown } from './parse.ts';

/** The first block of a parsed document. */
const first = (markdown: string): Node => fromMarkdown(markdown).content[0];

/** The children of a plot. */
const children = (node: Node): readonly Node[] => (node instanceof Plot ? node.content : []);

/** The text of a node: a plot's content, or a text leaf's own. */
const text = (node: Node): string =>
  node instanceof Plot ? node.textContent() : node.isText ? String(node.tag.param) : '';

/** The text leaves of a node, in order, with the names of their marks. */
const runs = (node: Node): { text: string; marks: string[] }[] =>
  node.isText
    ? [{ text: String(node.tag.param), marks: node.marks.map((mark) => mark.name) }]
    : children(node).flatMap(runs);

describe('fromMarkdown', () => {
  test('paragraph', ({ expect }) => {
    const node = first('Hello world');
    expect(node.name).toBe('Paragraph');
    expect(text(node)).toBe('Hello world');
  });

  test('heading', ({ expect }) => {
    const node = first('## Title');
    expect(node.name).toBe('Heading');
    expect(node.tag.param).toBe(2);
    expect(text(node)).toBe('Title');
  });

  test('code block with its language', ({ expect }) => {
    const node = first('```ts\nconst x = 1;\nconst y = 2;\n```');
    expect(node.name).toBe('CodeBlock');
    expect(node.mark(CodeBlockLanguage)).toBe('ts');
    expect(node.mark(Frontmatter)).toBeUndefined();
    expect(children(node).map((child) => child.name)).toEqual(['Text', 'LineBreak', 'Text']);
    expect(runs(node).every(({ marks }) => marks.includes(Code.name))).toBe(true);
  });

  test('frontmatter is a marked yaml code block', ({ expect }) => {
    const doc = fromMarkdown('---\ntitle: x\n---\n\n# Notes');
    const [front, heading] = doc.content;
    expect(front.name).toBe('CodeBlock');
    expect(front.mark(Frontmatter)).toBe(true);
    expect(front.mark(CodeBlockLanguage)).toBe('yaml');
    expect(text(front)).toBe('title: x');
    expect(heading.name).toBe('Heading');
  });

  test('blockquote', ({ expect }) => {
    const node = first('> Quote');
    expect(node.name).toBe('Blockquote');
    expect(children(node)[0].name).toBe('Paragraph');
    expect(text(node)).toBe('Quote');
  });

  test('thematic break', ({ expect }) => {
    expect(fromMarkdown('a\n\n---\n\nb').content.map((node) => node.name)).toEqual([
      'Paragraph',
      'HorizontalRule',
      'Paragraph',
    ]);
  });

  test('lists', ({ expect }) => {
    const bullets = first('- one\n- two');
    expect(bullets.name).toBe('BulletList');
    expect(children(bullets).map((item) => item.name)).toEqual(['ListItem', 'ListItem']);
    const ordered = first('3. three\n4. four');
    expect(ordered.name).toBe('OrderedList');
    expect(ordered.tag.param).toBe(3);
  });

  test('task items', ({ expect }) => {
    const [open, done] = children(first('- [ ] buy milk\n- [x] done'));
    expect(open.mark(TaskItem)).toBe(false);
    expect(text(open)).toBe('buy milk');
    expect(done.mark(TaskItem)).toBe(true);
    expect(text(done)).toBe('done');
  });

  test('literal brackets are not a task', ({ expect }) => {
    const [item] = children(first('- \\[ ] buy milk'));
    expect(item.mark(TaskItem)).toBeUndefined();
    expect(text(item)).toBe('[ ] buy milk');
  });

  test('table with alignment and marked cells', ({ expect }) => {
    const table = first('| a | b |\n| :-: | -: |\n| **bold** [x](https://x.org) | 2 |');
    expect(table.name).toBe('Table');
    const [header, row] = children(table);
    expect(children(header).map((cell) => cell.name)).toEqual(['HeaderCell', 'HeaderCell']);
    expect(children(header).map((cell) => cell.mark(Alignment))).toEqual(['center', 'end']);
    const [cell] = children(row);
    expect(cell.name).toBe('Cell');
    const cellRuns = runs(cell);
    expect(cellRuns[0]).toEqual({ text: 'bold', marks: [Strong.name] });
    const linked = children(cell).find((node) => node.mark(Link) !== undefined);
    expect(linked?.mark(Link)).toBe('https://x.org');
  });

  test('inline marks', ({ expect }) => {
    const node = first('**s** _e_ `c` ~~d~~');
    const marked = runs(node).filter(({ marks }) => marks.length > 0);
    expect(marked).toEqual([
      { text: 's', marks: [Strong.name] },
      { text: 'e', marks: [Emphasis.name] },
      { text: 'c', marks: [Code.name] },
      { text: 'd', marks: [Strikethrough.name] },
    ]);
  });

  test('link', ({ expect }) => {
    const [leaf] = children(first('[site](https://x.org)'));
    expect(leaf.mark(Link)).toBe('https://x.org');
    expect(text(leaf)).toBe('site');
  });

  test('object link', ({ expect }) => {
    const [leaf] = children(first('[Ada](echo:/abc)'));
    expect(leaf.name).toBe('ObjectLink');
    expect(leaf.tag.param).toBe('echo:/abc');
    expect(leaf.mark(ObjectLabel)).toBe('Ada');
  });

  test('image', ({ expect }) => {
    const [leaf] = children(first('![A cat](https://x.org/cat.png)'));
    expect(leaf.name).toBe('Image');
    expect(leaf.tag.param).toBe('https://x.org/cat.png');
    expect(leaf.mark(ImageAlt)).toBe('A cat');
  });

  test('object embed', ({ expect }) => {
    const node = first('![Sheet](echo:/sheet)');
    expect(node.name).toBe('ObjectEmbed');
    expect(node.tag.param).toBe('echo:/sheet');
    expect(node.mark(ObjectLabel)).toBe('Sheet');
  });

  test('line break', ({ expect }) => {
    expect(children(first('a  \nb')).map((node) => node.name)).toEqual(['Text', 'LineBreak', 'Text']);
  });

  test('raw html stays as text', ({ expect }) => {
    const node = first('<details>open</details>');
    expect(node.name).toBe('Paragraph');
    expect(text(node)).toBe('<details>open</details>');
  });
});
