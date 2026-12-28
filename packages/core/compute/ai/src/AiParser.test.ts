//
// Copyright 2025 DXOS.org
//

import { describe, it, vi } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Response from 'effect/ai/Response';
import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';
import * as Stream from 'effect/Stream';

import { type ContentBlock } from '@dxos/types';

import * as AiParser from './AiParser.ts';
import * as ScriptedLanguageModel from './testing/ScriptedLanguageModel.ts';

describe('parser', () => {
  describe('accumulation', () => {
    it.effect(
      'single text block',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['Hello, world!'])])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'text',
            text: 'Hello, world!',
          },
        ]);
      }),
    );

    it.effect(
      'consecutive text blocks get combined',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['Hello,', ' world!'])])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'text',
            text: 'Hello, world!',
          },
        ]);
      }),
    );

    it.effect(
      'status parsed',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['<status>I am thinking...</status>'])])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'status',
            statusText: 'I am thinking...',
          },
        ]);
      }),
    );

    it.effect(
      'text followed by a tool call',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['Hello, world!']), ...toolCall('123', 'foo', { bar: 'baz' })])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'text',
            text: 'Hello, world!',
          },
          {
            _tag: 'toolCall',
            toolCallId: '123',
            name: 'foo',
            input: JSON.stringify({ bar: 'baz' }),
            providerExecuted: false,
          },
        ]);
      }),
    );

    it.effect(
      'unterminated status tag followed by a tool call',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          ...text(['<status>I am thinking...']),
          ...toolCall('123', 'foo', { bar: 'baz' }),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'status',
            statusText: 'I am thinking...',
          },
          {
            _tag: 'toolCall',
            toolCallId: '123',
            name: 'foo',
            input: JSON.stringify({ bar: 'baz' }),
            providerExecuted: false,
          },
        ]);
      }),
    );

    it.effect(
      'reasoning gets passed through',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...reasoning('My thoughts are...'), ...text(['Hello, world!'])])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'reasoning',
            reasoningText: 'My thoughts are...',
          },
          {
            _tag: 'text',
            text: 'Hello, world!',
          },
        ]);
      }),
    );

    it.effect(
      'COT tags get parsed to reasoning blocks',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['<cot>My thoughts are...</cot>'])])
          .pipe(AiParser.parseResponse({ parseReasoningTags: true }))
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'reasoning',
            reasoningText: 'My thoughts are...',
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'reasoning tags get parsed to reasoning blocks',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['<reasoning>My thoughts are...</reasoning>'])])
          .pipe(AiParser.parseResponse({ parseReasoningTags: true }))
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'reasoning',
            reasoningText: 'My thoughts are...',
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'text after an unclosed unknown tag streams as it arrives',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['Use <Row> ', 'to lay out ', 'columns.'])])
          .pipe(AiParser.parseResponse({ emitPartial: true }))
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          { _tag: 'text', text: 'Use <Row> ', pending: true },
          { _tag: 'text', text: 'Use <Row> to lay out ', pending: true },
          { _tag: 'text', text: 'Use <Row> to lay out columns.', pending: true },
          { _tag: 'text', text: 'Use <Row> to lay out columns.' },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'the start of a model tag is not emitted as text while it is incomplete',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['Hello. <sta', 'tus>Thinking</status>'])])
          .pipe(AiParser.parseResponse({ emitPartial: true }))
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          { _tag: 'text', text: 'Hello. ', pending: true },
          { _tag: 'text', text: 'Hello. ' },
          { _tag: 'status', statusText: 'Thinking' },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'think tags get parsed to reasoning blocks',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['<think>My thoughts are...</think>'])])
          .pipe(AiParser.parseResponse({ parseReasoningTags: true }))
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'reasoning',
            reasoningText: 'My thoughts are...',
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'toolkit',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(splitByWord('<toolkit/>'))])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'toolkit',
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'surface tag parsed with role and json data attribute',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          ...text([`<surface role='integration-prompt' data='{"service":"gmail.com"}' />`]),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'surface',
            role: 'integration-prompt',
            data: { service: 'gmail.com' },
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'surface tag parsed with json data as text content',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          ...text([`<surface role="integration-prompt">{"service":"gmail.com"}</surface>`]),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'surface',
            role: 'integration-prompt',
            data: { service: 'gmail.com' },
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'surface tag without data parsed with role only',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text([`<surface role="integration-prompt" />`])])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'surface',
            role: 'integration-prompt',
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    it.effect(
      'multi choice select',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          ...text(splitByWord('<select><option>Yes</option><option>No</option></select>')),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'select',
            options: ['Yes', 'No'],
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    // Regression: an unrecognized XML-style tag in the model's text response (e.g. the user
    // asks "respond with your name inside an xml tag" and the model emits `<name>Claude</name>`)
    // used to be silently dropped because `makeContentBlock` returned `undefined` for any tag
    // not in `ModelTags`. The parser must instead preserve the original text.
    it.effect(
      'unknown xml-style tag is preserved as literal text',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['<name>Claude</name>'])])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'text',
            text: '<name>Claude</name>',
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    // Regression: an *unclosed* unrecognized tag must NOT have a synthetic `</tag>`
    // appended. Reconstructing one corrupts the response text — the chat doc would render
    // a phantom close tag mid-message and confuse downstream parsers.
    it.effect(
      'unclosed unknown xml-style tag is preserved without a synthetic close',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['You sent `<foo>`, which looks like a tag'])])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          { _tag: 'text', text: 'You sent `<foo>`, which looks like a tag' },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    // Regression: the model writes a sentence that contains an unrecognized tag — the
    // surrounding text plus the tag must all be preserved, in one text block.
    it.effect(
      'unknown xml-style tag mixed with surrounding text is preserved',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([...text(['My name is <name>Claude</name>.'])])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          { _tag: 'text', text: 'My name is <name>Claude</name>.' },
        ] satisfies ContentBlock.Any[]);
      }),
    );

    // Text that looks like markup but holds no model tag: it must arrive verbatim, however it is chunked.
    for (const [name, source] of Object.entries({
      'an unclosed tag': 'Wrap the cells in <Row> and set the gap.',
      'spaced and quoted attributes': `Use <Row  gap='2' >cells</Row >  then more.`,
      'an attribute that is an expression': 'Write <Row gap={2} {...props}>cells</Row> to space the cells.',
      'a self-closing tag followed by spaces': 'Put <Row />   between the cells.',
      'a closing tag alone': 'Close it with </Row> and the layout is done.',
      'nested tags': 'Nest <Row><Cell>one</Cell> <Cell>two</Row> like so.',
      'a comparison': 'If a < b and b <= c, then a < c.',
      'a generic type': 'Return Promise<Row[]> or Map<string, Row> from it.',
      'an unfinished tag at the end': 'The tag starts with <Row',
      'an unfinished model tag at the end': 'The tag starts with <status',
      'a closing model tag that nothing opened': 'Close it with </status> and go on.',
      'a tag in inline code': 'Use `<Row>` for rows and `<status>` for the status, ``<select> ` `` too.',
      'tags in a code fence': 'Example:\n\n```tsx\n<status>\n  `<Row>`\n</status>\n<select>\n```\n\nThat is all.',
      'a code fence in a list': '1. Example:\n   ```\n   <status>\n   ```\n2. Done.',
      'a model tag that is not one': 'The <select> element and the <object> element are HTML.',
      'a select with prose beside its options': 'Use <select>HTML <option>example</option></select> here.',
    })) {
      it.effect(
        `text is preserved around ${name}`,
        Effect.fn(function* ({ expect }) {
          for (const chunks of [[source], splitByWord(source), splitByCharacter(source)]) {
            const result = yield* makeInputStream([...text(chunks)])
              .pipe(AiParser.parseResponse())
              .pipe(Stream.runCollect);

            expect(result.map((block) => (block._tag === 'text' ? block.text : `[${block._tag}]`)).join('')).toEqual(
              source,
            );
          }
        }),
      );
    }

    it.effect(
      'unknown tags in the content of a model tag are its text',
      Effect.fn(function* ({ expect }) {
        for (const split of [(source: string) => [source], splitByCharacter]) {
          const result = yield* makeInputStream([
            ...text(
              split(
                '<cot>Use <Row> with <Cell>one</Cell> here</cot><suggestion>Add a <Row></suggestion><select><option>Map<K, V></option></select>',
              ),
            ),
          ])
            .pipe(AiParser.parseResponse({ parseReasoningTags: true }))
            .pipe(Stream.runCollect);

          expect(result).toEqual([
            { _tag: 'reasoning', reasoningText: 'Use <Row> with <Cell>one</Cell> here' },
            { _tag: 'suggestion', text: 'Add a <Row>' },
            { _tag: 'select', options: ['Map<K, V>'] },
          ] satisfies ContentBlock.Any[]);
        }
      }),
    );

    it.effect(
      'model tags are parsed after text with unknown tags, code and lone backticks',
      Effect.fn(function* ({ expect }) {
        for (const split of [(source: string) => [source], splitByCharacter]) {
          const result = yield* makeInputStream([
            ...text(split('Use `<Row>` if a < b.\n```\n<status>\n```\nA lone ` here <status>Done</status>')),
          ])
            .pipe(AiParser.parseResponse())
            .pipe(Stream.runCollect);

          expect(result).toEqual([
            { _tag: 'text', text: 'Use `<Row>` if a < b.\n```\n<status>\n```\nA lone ` here ' },
            { _tag: 'status', statusText: 'Done' },
          ] satisfies ContentBlock.Any[]);
        }
      }),
    );

    // Repro: third <reasoning> block in a chat doc — multi-line content with newlines,
    // list items, single + double quotes, mixed with `<status>` and `<toolCall/>` tags around it.
    // `<reasoning>` parses like `<cot>` now (models write it unprompted); the content must still
    // arrive verbatim, one block per tag.
    it.effect(
      'multi-line reasoning content with quotes and list items is preserved',
      Effect.fn(function* ({ expect }) {
        const r1 = 'The user wants me to summarize.';
        const r2 = 'The magazine has 10 posts already curated.';
        const r3 = [
          'The magazine has 10 posts, but several are duplicates. Unique articles:',
          '1. "FBI affidavit quotes White House press dinner shooting suspect expressing rage at \'a pedophile, rapist and traitor\' – US politics live" - About Cole Allen.',
          '2. "Australia news live: UK inquiry says \'cracks already beginning to show\' on Aukus" - Live blog.',
          '5. "\'Shortcomings and failures\' could sink Aukus nuclear submarines plan" - UK inquiry warns.',
        ].join('\n');
        const input = [
          `<reasoning>${r1}</reasoning>`,
          '<status>Loading…</status>',
          `<reasoning>${r2}</reasoning>`,
          '<status>OK</status>',
          `<reasoning>${r3}</reasoning>`,
          'Done.',
        ].join('\n');

        const result = yield* makeInputStream([...text(splitByCharacter(input))])
          .pipe(AiParser.parseResponse({ parseReasoningTags: true }))
          .pipe(Stream.runCollect);

        const reasonings = result.filter((b) => b._tag === 'reasoning');
        expect(reasonings).toHaveLength(3);
        expect(reasonings[0]).toEqual({ _tag: 'reasoning', reasoningText: r1 });
        expect(reasonings[1]).toEqual({ _tag: 'reasoning', reasoningText: r2 });
        expect(reasonings[2]).toEqual({ _tag: 'reasoning', reasoningText: r3 });
      }),
    );

    it.effect(
      'works when every character is streamed individually',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          ...text(
            splitByCharacter(
              [
                '<status>I am thinking...</status>',
                'Hello, world!',
                '<toolkit/>',
                '<suggestion>Yes</suggestion>',
                '<select><option>Yes</option><option>No</option></select>',
              ].join(''),
            ),
          ),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'status',
            statusText: 'I am thinking...',
          },
          {
            _tag: 'text',
            text: 'Hello, world!',
          },
          {
            _tag: 'toolkit',
          },
          {
            _tag: 'suggestion',
            text: 'Yes',
          },
          {
            _tag: 'select',
            options: ['Yes', 'No'],
          },
        ] satisfies ContentBlock.Any[]);
      }),
    );
  });

  describe('streaming', () => {
    const PARTS: Response.StreamPart<any>[] = [
      ...reasoning('My thoughts are...'),
      ...text(['Hello, ', 'world!']),
      ...toolCall('123', 'foo', { bar: 'baz' }),
    ];

    it.effect(
      'onPart is called with every part',
      Effect.fn(function* ({ expect }) {
        const onPart = vi.fn(Function.constant(Effect.void));
        yield* makeInputStream(PARTS).pipe(AiParser.parseResponse({ onPart })).pipe(Stream.runCollect);
        expect(onPart.mock.calls).toEqual(PARTS.map((part) => [part]));
      }),
    );

    it.effect(
      'gets partial content blocks',
      Effect.fn(function* ({ expect }) {
        const onBlock = vi.fn(Function.constant(Effect.void));
        yield* makeInputStream(PARTS).pipe(AiParser.parseResponse({ onBlock })).pipe(Stream.runCollect);
        expect(onBlock.mock.calls).toEqual(
          (
            [
              {
                _tag: 'reasoning',
                reasoningText: '',
                pending: true,
              },
              {
                _tag: 'reasoning',
                reasoningText: 'My thoughts are...',
                pending: true,
              },
              {
                _tag: 'reasoning',
                reasoningText: 'My thoughts are...',
              },
              {
                _tag: 'text',
                text: 'Hello, ',
                pending: true,
              },
              {
                _tag: 'text',
                text: 'Hello, world!',
                pending: true,
              },
              {
                _tag: 'text',
                text: 'Hello, world!',
              },
              {
                _tag: 'toolCall',
                toolCallId: '123',
                name: 'foo',
                input: '',
                pending: true,
                providerExecuted: false,
              },
              {
                _tag: 'toolCall',
                toolCallId: '123',
                name: 'foo',
                input: '{"bar":"baz"}',
                pending: true,
                providerExecuted: false,
              },
              {
                _tag: 'toolCall',
                toolCallId: '123',
                name: 'foo',
                input: '{"bar":"baz"}',
                providerExecuted: false,
              },
            ] satisfies ContentBlock.Any[]
          ).map((block) => [block]),
        );
      }),
    );

    it.effect(
      'a tag that can no longer make a block shows as text while it is open',
      Effect.fn(function* ({ expect }) {
        const lastPending = Effect.fnUntraced(function* (chunks: string[]) {
          const onBlock = vi.fn((_block: ContentBlock.Any) => Effect.void);
          yield* makeInputStream([...text(chunks)])
            .pipe(AiParser.parseResponse({ onBlock }))
            .pipe(Stream.runCollect);
          return onBlock.mock.calls.map(([block]) => block).filter((block) => block.pending);
        });

        expect(yield* lastPending(['<toolkit>', ' ', 'example', ' more'])).toEqual([
          { _tag: 'toolkit', pending: true },
          { _tag: 'toolkit', pending: true },
          { _tag: 'text', text: '<toolkit> example', pending: true },
          { _tag: 'text', text: '<toolkit> example more', pending: true },
        ]);
        expect(yield* lastPending(['A <select>', ' lets you', ' choose'])).toEqual([
          { _tag: 'text', text: '<select> lets you', pending: true },
          { _tag: 'text', text: '<select> lets you choose', pending: true },
        ]);
        expect(yield* lastPending(['<select>HTML ', '<option>', 'example', ' more'])).toEqual([
          { _tag: 'text', text: '<select>HTML ', pending: true },
          { _tag: 'text', text: '<select>HTML <option>', pending: true },
          { _tag: 'text', text: '<select>HTML <option>example', pending: true },
          { _tag: 'text', text: '<select>HTML <option>example more', pending: true },
        ]);
        expect(yield* lastPending(['<select>', '<option>', 'example'])).toEqual([]);
        expect(yield* lastPending(['<surface>', 'a']).pipe(Effect.map((blocks) => blocks.at(-1)))).toEqual({
          _tag: 'text',
          text: '<surface>a',
          pending: true,
        });
        // One that still can keeps its source hidden.
        expect(yield* lastPending(['<object>', 'echo'])).toEqual([]);
      }),
    );

    it.effect(
      'tool call truncated by malformed parameters is finalized before the stats block',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          Response.makePart('tool-params-start', { id: '123', name: 'foo', providerExecuted: false }),
          Response.makePart('tool-params-delta', { id: '123', delta: '{"objects": echo:///01' }),
          Response.makePart('finish', {
            reason: 'stop',
            usage: { inputTokens: { total: 0 }, outputTokens: { total: 0 } },
          }),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result.map((block) => block._tag)).toEqual(['toolCall', 'stats']);
        expect(result[0]).toEqual({
          _tag: 'toolCall',
          toolCallId: '123',
          name: 'foo',
          input: '{"objects": echo:///01',
          providerExecuted: false,
        });
        expect(result[1]).toMatchObject({ _tag: 'stats', toolCalls: 1 });
      }),
    );

    it.effect(
      "the stats block carries the call's prompt-cache reads and writes",
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          Response.makePart('finish', {
            reason: 'stop',
            usage: { inputTokens: { total: 35_256, cacheRead: 35_000, cacheWrite: 254 }, outputTokens: { total: 37 } },
          }),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result.at(-1)).toMatchObject({
          _tag: 'stats',
          usage: {
            inputTokens: 35_256,
            outputTokens: 37,
            totalTokens: 35_293,
            cacheReadTokens: 35_000,
            cacheWriteTokens: 254,
          },
        });
      }),
    );

    it.effect(
      'a tool call opened while another is still open closes the previous one',
      Effect.fn(function* ({ expect }) {
        // Providers streaming parallel tool calls (the OpenAI dialect) end each call only after
        // the last one has started; aborting there lost the whole turn.
        const result = yield* makeInputStream([
          Response.makePart('tool-params-start', { id: 'call_a', name: 'alpha', providerExecuted: false }),
          Response.makePart('tool-params-delta', { id: 'call_a', delta: '{"x":1}' }),
          Response.makePart('tool-params-start', { id: 'call_b', name: 'beta', providerExecuted: false }),
          Response.makePart('tool-params-delta', { id: 'call_b', delta: '{"y":2}' }),
          Response.makePart('tool-params-end', { id: 'call_b' }),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          { _tag: 'toolCall', toolCallId: 'call_a', name: 'alpha', input: '{"x":1}', providerExecuted: false },
          { _tag: 'toolCall', toolCallId: 'call_b', name: 'beta', input: '{"y":2}', providerExecuted: false },
        ]);
      }),
    );

    it.effect(
      'reasoning opened while a tool call is still open closes the tool call',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          Response.makePart('tool-params-start', { id: 'call_a', name: 'alpha', providerExecuted: false }),
          Response.makePart('tool-params-delta', { id: 'call_a', delta: '{"x":1}' }),
          Response.makePart('reasoning-start', { id: 'r1' }),
          Response.makePart('reasoning-delta', { id: 'r1', delta: 'hmm' }),
          Response.makePart('reasoning-end', { id: 'r1' }),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result.map((block) => block._tag)).toEqual(['toolCall', 'reasoning']);
      }),
    );

    it.effect(
      'a provider that defers every tool-params-end still yields one block per call',
      Effect.fnUntraced(
        function* ({ expect }) {
          // Driven through the scripted model rather than hand-built parts, so the whole
          // LanguageModel path is exercised: this is the shape the OpenAI dialect produces and the
          // one that aborted the agent turn with `invariant violation [!block]`.
          const result = yield* LanguageModel.streamText({ prompt: 'ignored' })
            .pipe(AiParser.parseResponse())
            .pipe(Stream.runCollect);

          expect(result.filter((block) => block._tag === 'toolCall')).toEqual([
            { _tag: 'toolCall', toolCallId: 'toolu_0_0', name: 'alpha', input: '{"x":1}', providerExecuted: false },
            { _tag: 'toolCall', toolCallId: 'toolu_0_1', name: 'beta', input: '{"y":2}', providerExecuted: false },
          ]);
        },
        Effect.provide(
          ScriptedLanguageModel.layer([
            {
              parts: [
                ScriptedLanguageModel.toolCall('alpha', { x: 1 }),
                ScriptedLanguageModel.toolCall('beta', { y: 2 }),
              ],
              deferToolEnds: true,
            },
          ]),
        ),
      ),
    );

    it.effect(
      'a tool result with no value still carries a serialized result',
      Effect.fn(function* ({ expect }) {
        // `JSON.stringify(undefined)` is `undefined`, so this used to persist a block with no
        // `result` key at all, and every later request over that conversation died decoding it.
        const result = yield* makeInputStream([
          Response.makePart('tool-result', {
            id: '123',
            name: 'foo',
            result: undefined,
            encodedResult: undefined,
            isFailure: false,
            providerExecuted: false,
            preliminary: false,
          }),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toHaveLength(1);
        const block = result[0] as Extract<ContentBlock.Any, { _tag: 'toolResult' }>;
        expect(block._tag).toEqual('toolResult');
        expect(typeof block.result).toEqual('string');
        // Survives the round trip a conversation actually makes it through.
        expect(JSON.parse(JSON.stringify({ ...block }))).toHaveProperty('result');
      }),
    );

    it.effect(
      'tool call truncated by malformed parameters is still emitted',
      Effect.fn(function* ({ expect }) {
        const result = yield* makeInputStream([
          Response.makePart('tool-params-start', { id: '123', name: 'foo', providerExecuted: false }),
          Response.makePart('tool-params-delta', { id: '123', delta: '{"objects": echo:///01' }),
        ])
          .pipe(AiParser.parseResponse())
          .pipe(Stream.runCollect);

        expect(result).toEqual([
          {
            _tag: 'toolCall',
            toolCallId: '123',
            name: 'foo',
            input: '{"objects": echo:///01',
            providerExecuted: false,
          },
        ]);
      }),
    );
  });
});

const makeInputStream = (
  parts: readonly Response.StreamPart<any>[],
): Stream.Stream<Response.StreamPart<any>, never, never> => Stream.fromIterable(parts);

const splitByWord = (text: string): string[] => text.split(/([ \t\n]+)/);
const splitByCharacter = (text: string): string[] => text.split('');

let idGenerator = 0;
const text = (text: string[]): Iterable<Response.StreamPart<any>> => {
  const id = String(idGenerator++);
  return [
    Response.makePart('text-start', { id }),
    ...text.map((delta) => Response.makePart('text-delta', { id, delta })),
    Response.makePart('text-end', { id }),
  ];
};

const reasoning = (text: string): Iterable<Response.StreamPart<any>> => {
  const id = String(idGenerator++);
  return [
    Response.makePart('reasoning-start', { id }),
    Response.makePart('reasoning-delta', { id, delta: text }),
    Response.makePart('reasoning-end', { id }),
  ];
};

const toolCall = (id: string, name: string, params: Record<string, unknown>): Iterable<Response.StreamPart<any>> => {
  return [
    Response.makePart('tool-params-start', { id, name, providerExecuted: false }),
    Response.makePart('tool-params-delta', { id, delta: JSON.stringify(params) }),
    Response.makePart('tool-params-end', { id }),
  ];
};
