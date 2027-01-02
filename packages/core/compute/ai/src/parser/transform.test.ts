//
// Copyright 2026 DXOS.org
//

import * as FastCheck from 'fast-check';
import { describe, test } from 'vitest';

import { type StreamBlock, StreamTransform } from './transform.ts';

const GRAMMAR = { status: [], cot: [], suggestion: [], select: ['option'], toolkit: [] };

/** The blocks of a source that arrives in the given chunks, with neighbouring text joined. */
const transform = (chunks: readonly string[]): StreamBlock[] => {
  const transformer = new StreamTransform(GRAMMAR);
  return [...chunks.flatMap((chunk) => transformer.transform(chunk)), ...transformer.flush()].reduce<StreamBlock[]>(
    (blocks, block) => {
      const last = blocks.at(-1);
      if (block.type === 'text' && last?.type === 'text') {
        last.content += block.content;
      } else {
        blocks.push({ ...block });
      }
      return blocks;
    },
    [],
  );
};

const sourceOf = (blocks: readonly StreamBlock[]): string =>
  blocks.map((block) => (block.type === 'tag' ? block.source : block.content)).join('');

/** What was recognized: each outermost element as it is spelled, without the whitespace that follows it. */
const elementsOf = (blocks: readonly StreamBlock[]): string[] => {
  const elements: string[] = [];
  let depth = 0;
  for (const block of blocks) {
    if (block.type !== 'tag') {
      if (depth > 0) {
        elements.push(`${elements.pop()}${block.type === 'text' ? block.content : ''}`);
      }
      continue;
    }
    elements.push(depth > 0 ? `${elements.pop()}${block.source}` : block.source);
    depth += block.closing ? -1 : block.selfClosing ? 0 : 1;
  }
  return elements.map((element) => element.trim());
};

/** The elements that are recognized, whole and split by character; throws if a character is lost. */
const recognized = (source: string): string[] => {
  const [whole, split] = [transform([source]), transform([...source])];
  for (const blocks of [whole, split]) {
    if (sourceOf(blocks) !== source) {
      throw new Error(`lost text: ${JSON.stringify(sourceOf(blocks))}`);
    }
  }
  if (JSON.stringify(elementsOf(whole)) !== JSON.stringify(elementsOf(split))) {
    throw new Error(`the split changes the elements: ${elementsOf(whole)} or ${elementsOf(split)}`);
  }
  return elementsOf(whole);
};

const DONE = '<status>Done</status>';

describe('StreamTransform', () => {
  describe('code spans', () => {
    test('a tag in a span over several lines is text', ({ expect }) => {
      expect(recognized('Use `one\n<status>Example</status>\ntwo` here.\n' + DONE)).toEqual([DONE]);
      expect(recognized('Use ``one ` <status>Example</status>\ntwo`` here. ' + DONE)).toEqual([DONE]);
    });

    test('a span ends with its paragraph, so an unmatched backtick is text', ({ expect }) => {
      expect(recognized('A ` here.\n\n' + DONE + '\n\nAnother ` there.')).toEqual([DONE]);
      expect(recognized('A ` here.\n' + DONE + '\n \nAnother ` there.')).toEqual([DONE]);
      expect(recognized('A ` here. ' + DONE)).toEqual([DONE]);
    });

    test('a span may open after an unmatched backtick', ({ expect }) => {
      expect(
        recognized('A ` unmatched ``<status>one</status>`` <status>two</status> ``<status>three</status>``'),
      ).toEqual(['<status>two</status>']);
      expect(recognized('A ``` and ` unmatched ``<status>one</status>`` <status>two</status>')).toEqual([
        '<status>two</status>',
      ]);
    });

    test('a span holds runs of another length', ({ expect }) => {
      expect(recognized('A `` ` <status>one</status> ` `` <status>two</status>')).toEqual(['<status>two</status>']);
      expect(recognized('A ` ``<status>one</status>`` <status>two</status> `')).toEqual([]);
    });

    test('a fence ends the paragraph of an unmatched backtick', ({ expect }) => {
      expect(recognized('A ` here.\n' + DONE + '\n```\n`<status>x</status>\n```')).toEqual([DONE]);
    });

    test('a heading, a list item and a rule end the paragraph of an unmatched backtick', ({ expect }) => {
      for (const next of [
        '# Use `x`',
        '###### `x`',
        '- use `x`',
        '2. use `x`',
        '---\nUse `x`',
        '***\nUse `x`',
        '_ _ _\nUse `x`',
      ]) {
        expect(recognized('<cot>a ` b</cot>\n' + next)).toEqual(['<cot>a ` b</cot>']);
        expect(recognized('A ` here. ' + DONE + '\n' + next)).toEqual([DONE]);
      }
      expect(recognized('# A ` here. ' + DONE + '\nUse `x`')).toEqual([DONE]);
    });

    test('an unmatched backtick does not reach into the next heading or list item', ({ expect }) => {
      for (const next of ['# ', '- ', '2. ', '---\n']) {
        expect(recognized('A ` here.\n' + next + 'Use `<status>x</status>` ' + DONE)).toEqual([DONE]);
      }
      expect(recognized('# A ` here.\nUse `<status>x</status>` ' + DONE)).toEqual([DONE]);
      expect(recognized('A ` here.\n- one\ntwo `<status>x</status>` ' + DONE)).toEqual([DONE]);
    });

    test('the item after a numbered one ends its paragraph', ({ expect }) => {
      expect(recognized('1. A ` here. ' + DONE + '\n2. Use `x`')).toEqual([DONE]);
    });

    test('a heading ends with its line, also after a tag in it', ({ expect }) => {
      expect(recognized('# <cot>a ` b</cot>\nUse `x`')).toEqual(['<cot>a ` b</cot>']);
      expect(recognized('# <cot>a</cot>\n```\n<status>x</status>\n```\n' + DONE)).toEqual(['<cot>a</cot>', DONE]);
    });

    test('a hash or a dash inside of a line does not end a span', ({ expect }) => {
      expect(recognized('Use `one\n#two <status>x</status>\n-three` here. ' + DONE)).toEqual([DONE]);
    });

    test('a line of three backticks opens a fence, also after three in a sentence', ({ expect }) => {
      expect(recognized('Use ```line one\n' + DONE + '\n```\n<status>Code</status>')).toEqual([DONE]);
    });
  });

  describe('fences', () => {
    test('a tag between tildes is text', ({ expect }) => {
      expect(recognized('~~~\n<status>ok</status>\n~~~\n' + DONE)).toEqual([DONE]);
      expect(recognized('~~~md `x`\n<status>ok</status>\n~~~~\n' + DONE)).toEqual([DONE]);
    });

    test('only the character that opened a fence closes it', ({ expect }) => {
      expect(recognized('~~~\n```\n<status>ok</status>\n~~~\n' + DONE)).toEqual([DONE]);
      expect(recognized('```\n~~~\n<status>ok</status>\n```\n' + DONE)).toEqual([DONE]);
    });

    test('tildes in a sentence are text', ({ expect }) => {
      expect(recognized('~~old~~ and ~~~ then ' + DONE)).toEqual([DONE]);
    });

    test('a marker with text behind it does not close a fence', ({ expect }) => {
      expect(recognized('```\n```x\n<status>Example</status>\n```\n' + DONE)).toEqual([DONE]);
      expect(recognized('```\n- ```\n<status>Example</status>\n```\n' + DONE)).toEqual([DONE]);
    });

    test('whitespace behind the marker closes a fence', ({ expect }) => {
      expect(recognized('```\n<status>Example</status>\n``` \t\n' + DONE)).toEqual([DONE]);
      expect(recognized('```\r\n<status>Example</status>\r\n```\r\n' + DONE)).toEqual([DONE]);
    });
  });

  describe('closing tags', () => {
    test('one in a code span leaves the block open', ({ expect }) => {
      expect(recognized('<suggestion>use `</suggestion>` here</suggestion>')).toEqual([
        '<suggestion>use `</suggestion>` here</suggestion>',
      ]);
      expect(recognized('<cot>a ```</cot>``` b</cot>c')).toEqual(['<cot>a ```</cot>``` b</cot>']);
    });

    test('one in a fence leaves the block open', ({ expect }) => {
      expect(recognized('<cot>a\n```\n</cot>\n```\nb</cot>c')).toEqual(['<cot>a\n```\n</cot>\n```\nb</cot>']);
    });

    test('one after an unmatched backtick or an unclosed fence closes the block', ({ expect }) => {
      expect(recognized('<cot>a ` b</cot>\n\nc ` d')).toEqual(['<cot>a ` b</cot>']);
      expect(recognized('<cot>a\n```\nb</cot>\n' + DONE)).toEqual(['<cot>a\n```\nb</cot>', DONE]);
    });
  });

  const piece = FastCheck.constantFrom(
    ...[
      '`',
      '``',
      '```',
      '~~~',
      '~',
      '\n',
      '\n\n',
      '\r\n',
      ' ',
      '> ',
      '- ',
      '# ',
      '1. ',
      '---',
      'a',
      '<',
      '>',
      '/',
      '"',
      '=',
    ],
    ...['<status>', '</status>', '<cot>', '</cot>', '<select>', '<option>', '</option>', '</select>', '<toolkit/>'],
    ...['<Row>', '</Row>', '<status a="b">', "<cot x='", '<sta', '</'],
  );
  const source = FastCheck.array(piece, { maxLength: 24 }).map((pieces) => pieces.join(''));

  test('no input and no split loses a character', ({ expect }) => {
    FastCheck.assert(
      FastCheck.property(source, FastCheck.array(FastCheck.nat(200), { maxLength: 12 }), (text, cuts) => {
        expect(sourceOf(transform(splitAt(text, cuts)))).toBe(text);
      }),
      { numRuns: 2_000 },
    );
  });

  test('the split does not change which elements are recognized', ({ expect }) => {
    FastCheck.assert(
      FastCheck.property(source, FastCheck.array(FastCheck.nat(200), { maxLength: 12 }), (text, cuts) => {
        expect(elementsOf(transform(splitAt(text, cuts)))).toEqual(elementsOf(transform([text])));
      }),
      { numRuns: 2_000 },
    );
  });
});

const splitAt = (text: string, cuts: readonly number[]): string[] => {
  const positions = [0, ...cuts.map((cut) => Math.min(cut, text.length)).sort((a, b) => a - b), text.length];
  return positions.slice(1).map((end, index) => text.slice(positions[index], end));
};
