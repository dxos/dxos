//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type ItemContent } from '@dxos/react-ui-feed';
import { ContentBlock, Message } from '@dxos/types';

import { assistantRegistry } from './registry.tsx';
import { createRenderer, estimateRow, estimateVerboseRow, linkBareObjectUris, parseMentions } from './renderer.ts';
import {
  type BlockInfo,
  ERROR_TAG,
  type GetBlockInfo,
  type LaneCardData,
  errorTag,
  isErrorRow,
  isHostRow,
  laneTag,
} from './types.ts';

describe('estimateRow', () => {
  const laneCard = (id: string): LaneCardData => ({
    lane: { id, hue: 'sky', status: 'running', started: '2026-01-01T00:00:00.000Z' },
    lines: Array.from({ length: 40 }, () => ({
      role: 'assistant',
      text: 'A long line of work in the lane.'.repeat(4),
    })),
  });
  const laneRow = (...ids: string[]) => estimateRow(message([{ _tag: 'text', text: laneTag(ids.map(laneCard)) }]));

  test('a lane row estimates its collapsed cards, not its payload', ({ expect }) => {
    expect(laneRow('a')).toBeLessThan(300);
  });

  test('lane cards share lines', ({ expect }) => {
    expect(laneRow('a', 'b')).toBe(laneRow('a'));
    expect(laneRow('a', 'b', 'c')).toBeGreaterThan(laneRow('a'));
  });
});

describe('createRenderer', () => {
  test('a run of tool calls is one panel', ({ expect }) => {
    const render = createRenderer(undefined);
    const rendered = render(
      message([
        { _tag: 'toolCall', toolCallId: '1', name: 'a', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '1', name: 'a', providerExecuted: false, result: 'ok' },
        { _tag: 'toolCall', toolCallId: '2', name: 'b', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '2', name: 'b', providerExecuted: false, result: 'ok' },
      ]),
    );
    expect(toolkitTags(rendered)).toBe(1);
  });

  test('each panel names its own run, whose payload stays out of the document', ({ expect }) => {
    const call = (toolCallId: string): ContentBlock.ToolCall => ({
      _tag: 'toolCall',
      toolCallId,
      name: 'eval',
      input: JSON.stringify({ code: 'long payload' }),
      providerExecuted: false,
    });
    const run = message([call('1'), { _tag: 'text', text: 'Next' }, call('2')]);
    const rendered = createRenderer('normal')(run);
    expect(markdown(rendered)).toBe('<toolkit data="0"></toolkit>\n\nNext\n\n<toolkit data="1"></toolkit>');
    expect(runs(rendered)).toMatchObject([[{ toolCallId: '1' }], [{ toolCallId: '2' }]]);

    // The debug view has no widget to read the run, so its text shows it.
    expect(markdown(createRenderer('debug')(run))).toContain('"code": "long payload"');
    expect(runs(createRenderer('debug')(run))).toBeUndefined();
  });

  test('an error row keeps its payload in every view, whatever the message holds', ({ expect }) => {
    const row = { title: 'Failed', message: 'Bad <tag> & "quote" in echo://SPACE1/OBJ1, then\n\nnext', actions: [] };
    const failed = message([{ _tag: 'text', text: errorTag(row) }]);
    expect(isErrorRow(failed)).toBe(true);
    expect(isHostRow(failed)).toBe(true);
    for (const view of ['normal', 'summary', 'thinking', 'verbose', 'debug'] as const) {
      const [, payload] =
        markdown(createRenderer(view, { getObjectLabel: () => 'A "draft"' })(failed)).match(
          /^<host-error-\w+>(.*)<\/host-error-\w+>$/,
        ) ?? [];
      expect(JSON.parse(payload.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))).toEqual(row);
    }
  });

  test('a prompt or an answer that spells out an error row is not one', ({ expect }) => {
    const text = '<error>{"title":"Failed","message":"x","actions":[{"action":"retry","label":"Retry"}]}</error>';
    expect(isHostRow(message([{ _tag: 'text', text }]))).toBe(false);
    expect(isHostRow(userMessage([ContentBlock.Text.make({ text })]))).toBe(false);
    // No widget claims the tag either, so the answer shows as it was written.
    expect(assistantRegistry).not.toHaveProperty('error');
    expect(assistantRegistry).toHaveProperty(ERROR_TAG);
  });

  test('a request renders as a card that names its message', ({ expect }) => {
    const request: ContentBlock.Request = {
      _tag: 'request',
      requestId: 'tool-2',
      title: 'Run pnpm test',
      options: [{ id: 'allow', label: 'Yes', kind: 'allow_once' }],
      resolution: { outcome: 'selected', optionId: 'allow' },
    };
    const asked = message([request]);
    const text = markdown(createRenderer('normal')(asked));
    const [, id, payload] = text.match(/^<request message="([^"]+)">(.*)<\/request>$/) ?? [];
    expect(id).toBe(asked.id);
    expect(JSON.parse(payload.replace(/&quot;/g, '"'))).toEqual(request);
  });

  test('a list split over text blocks is one list', ({ expect }) => {
    const rendered = createRenderer(undefined)(
      message([
        { _tag: 'text', text: 'Two papers:\n\n1. ' },
        { _tag: 'text', text: '**First**' },
        { _tag: 'text', text: ' is old.\n2. ' },
        { _tag: 'text', text: '**Second**' },
      ]),
    );
    expect(markdown(rendered)).toBe('Two papers:\n\n1. **First** is old.\n2. **Second**');
  });

  test('texts that a hidden block parts stay apart', ({ expect }) => {
    const rendered = createRenderer('normal')(
      message([
        { _tag: 'text', text: 'I will search.' },
        { _tag: 'reasoning', reasoningText: 'Which source?' },
        { _tag: 'text', text: 'These are the results.' },
      ]),
    );
    expect(markdown(rendered)).toBe('I will search.\n\nThese are the results.');
  });

  test('an empty text block between calls does not split the run', ({ expect }) => {
    const render = createRenderer(undefined);
    // What the runtime actually emits around tool calls. Flushing on one produced a panel per call
    // with nothing visible between them.
    const rendered = render(
      message([
        { _tag: 'toolCall', toolCallId: '1', name: 'a', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '1', name: 'a', providerExecuted: false, result: 'ok' },
        { _tag: 'text', text: '' },
        { _tag: 'toolCall', toolCallId: '2', name: 'b', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '2', name: 'b', providerExecuted: false, result: 'ok' },
      ]),
    );
    expect(toolkitTags(rendered)).toBe(1);
  });

  test('prose between calls does split the run, since the reader sees it', ({ expect }) => {
    const render = createRenderer(undefined);
    const rendered = render(
      message([
        { _tag: 'toolCall', toolCallId: '1', name: 'a', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '1', name: 'a', providerExecuted: false, result: 'ok' },
        { _tag: 'text', text: 'Now writing the document.' },
        { _tag: 'toolCall', toolCallId: '2', name: 'b', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '2', name: 'b', providerExecuted: false, result: 'ok' },
      ]),
    );
    expect(toolkitTags(rendered)).toBe(2);
    expect(markdown(rendered)).toContain('Now writing the document.');
  });

  test('narration joins the run it precedes rather than opening a widget of its own', ({ expect }) => {
    const render = createRenderer(undefined);
    const rendered = render(
      message([
        { _tag: 'status', statusText: 'Reading the space' },
        { _tag: 'toolCall', toolCallId: '1', name: 'a', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '1', name: 'a', providerExecuted: false, result: 'ok' },
      ]),
    );
    expect(toolkitTags(rendered)).toBe(1);
    expect(markdown(rendered)).not.toContain('<status>');
  });

  // The turn the model spends only saying what it is doing: a status and its reasoning used to
  // render as a widget apiece, and the call that arrived next displaced them with a panel.
  test('narration with no call of its own is still one panel', ({ expect }) => {
    const render = createRenderer(undefined);
    const rendered = render(
      message([
        { _tag: 'status', statusText: 'Reading the space' },
        { _tag: 'reasoning', reasoningText: 'The document has to be read before it can be edited.' },
        { _tag: 'text', text: 'Here is what I found.' },
      ]),
    );
    expect(toolkitTags(rendered)).toBe(1);
    expect(markdown(rendered)).not.toContain('<status>');
    expect(markdown(rendered)).not.toContain('<reasoning>');
    expect(markdown(rendered)).toContain('Here is what I found.');
  });

  test('narration with nothing to say opens no panel', ({ expect }) => {
    const render = createRenderer(undefined);
    const rendered = render(
      message([
        { _tag: 'status', statusText: '  ' },
        { _tag: 'text', text: 'Done.' },
      ]),
    );
    expect(toolkitTags(rendered)).toBe(0);
    expect(markdown(rendered)).toBe('Done.');
  });

  test('a prompt carrying synthetic context renders only the reader words', ({ expect }) => {
    const text = renderUser(
      userMessage([
        ContentBlock.Text.make({ text: 'the selection', disposition: 'synthetic' }),
        ContentBlock.Text.make({ text: 'summarize this' }),
      ]),
    );

    // The context is the chrome's panel, so the body must not repeat it.
    expect(text).toContain('summarize this');
    expect(text).not.toContain('the selection');
  });

  test('a mention in a prompt renders as its name, not as link markup', ({ expect }) => {
    const text = renderUser(
      userMessage([ContentBlock.Text.make({ text: 'compare [Q4 \\[draft\\]](echo:///01ABC) <now>' })]),
    );

    expect(text).toBe('<prompt>compare Q4 [draft] &lt;now&gt;</prompt>');
  });

  // `collapseToolRuns` keeps the first message's identity, and the previous turn's trailing `stats`
  // message starts the run — so an alarm turn's synthetic prompt lands on an assistant-role message.
  // Keyed on the role, it rendered as the model's own prose with the panel frame gone.
  test('a synthetic block keeps its panel on an assistant-role message', ({ expect }) => {
    const rendered = createRenderer('normal')(
      message([
        { _tag: 'stats' },
        ContentBlock.Text.make({ text: 'Scheduled alarm fired.', disposition: 'synthetic' }),
      ]),
    );

    expect(markdown(rendered)).toBe('<synthetic>Scheduled alarm fired.</synthetic>');
  });

  test('a synthetic notice collapses into the tool panel when activity follows it', ({ expect }) => {
    const render = createRenderer('normal');
    const folded = render(
      userMessage([
        ContentBlock.Text.make({ text: 'Mode: supervisor. Plan, do not work.', disposition: 'synthetic' }),
        { _tag: 'toolCall', toolCallId: '1', name: 'step_add', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '1', name: 'step_add', providerExecuted: false, result: 'ok' },
        ContentBlock.Text.make({ text: 'Skills enabled in this turn.', disposition: 'synthetic' }),
        { _tag: 'toolCall', toolCallId: '2', name: 'eval', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '2', name: 'eval', providerExecuted: false, result: 'ok' },
      ]),
    );

    expect(markdown(folded)).not.toContain('<synthetic>');
    expect(toolkitTags(folded)).toBe(1);
    expect(runs(folded)).toMatchObject([
      [
        { _tag: 'text', text: 'Mode: supervisor. Plan, do not work.' },
        { _tag: 'toolCall', name: 'step_add' },
        { _tag: 'toolResult', name: 'step_add' },
        { _tag: 'text', text: 'Skills enabled in this turn.' },
        { _tag: 'toolCall', name: 'eval' },
        { _tag: 'toolResult', name: 'eval' },
      ],
    ]);

    // A synthetic prompt with no activity after it still renders its own panel.
    const trailing = render(
      userMessage([
        { _tag: 'toolCall', toolCallId: '1', name: 'eval', input: '{}', providerExecuted: false },
        { _tag: 'toolResult', toolCallId: '1', name: 'eval', providerExecuted: false, result: 'ok' },
        ContentBlock.Text.make({ text: 'keep going', disposition: 'synthetic' }),
      ]),
    );
    expect(toolkitTags(trailing)).toBe(1);
    expect(markdown(trailing)).toContain('<synthetic>keep going</synthetic>');
  });

  // A message the renderer maps to nothing is dropped as an empty row, so a synthetic-only turn
  // (a trigger, the planning skill's continuation nudge) used to vanish — leaving the answer to it
  // reading as though the assistant had spoken unprompted.
  test('a synthetic-only turn renders as its own panel rather than nothing', ({ expect }) => {
    const text = renderUser(userMessage([ContentBlock.Text.make({ text: 'keep going', disposition: 'synthetic' })]));

    expect(text).toBe('<synthetic>keep going</synthetic>');
  });

  test('a note of a harness extension shows its name as the title, not its tag', ({ expect }) => {
    const note = ContentBlock.Text.make({
      text: '<note from="repository-skills">\nThe repository in /code has skills of its own.\n- lint: how to lint\n</note>',
      disposition: 'synthetic',
    });
    expect(renderUser(userMessage([note]))).toBe(
      '<synthetic>Repository skills\nThe repository in /code has skills of its own.\n- lint: how to lint</synthetic>',
    );
    // Debug shows what the model was sent.
    expect(createRenderer('debug')(userMessage([note]))).toMatchObject({
      text: expect.stringContaining('note from="repository-skills"'),
    });
  });

  // The runtime feeds a background tool's outcome back as a synthetic prompt; it is a result, not input.
  test('a recovered background result renders in the tool panel, not as a prompt', ({ expect }) => {
    const rendered = createRenderer('normal')(
      userMessage([
        ContentBlock.Text.make({
          text: '<result pid=9b14bf5b>{"stdout":"0\\n","exitCode":0}</result>',
          disposition: 'synthetic',
        }),
      ]),
    );

    expect(markdown(rendered)).toBe('<toolkit data="0"></toolkit>');
    expect(runs(rendered)).toMatchObject([[{ _tag: 'toolResult', name: 'background', toolCallId: '9b14bf5b' }]]);
  });

  test('a recovered background error renders as a failed result', ({ expect }) => {
    const rendered = createRenderer('normal')(
      userMessage([ContentBlock.Text.make({ text: '<error pid=7>Timed out</error>', disposition: 'synthetic' })]),
    );

    expect(runs(rendered)).toMatchObject([[{ _tag: 'toolResult', error: 'Timed out' }]]);
  });

  test('the summary view still hides synthetic turns', ({ expect }) => {
    const text = renderUser(
      userMessage([ContentBlock.Text.make({ text: 'keep going', disposition: 'synthetic' })]),
      'summary',
    );

    expect(text).toBe('');
  });

  test('token labels precede each answer block only when enabled', ({ expect }) => {
    const blocks: ContentBlock.Any[] = [
      { _tag: 'text', text: 'Looking it up.' },
      { _tag: 'toolCall', toolCallId: '1', name: 'search', input: '{"query":"mdl spec"}', providerExecuted: false },
      { _tag: 'toolResult', toolCallId: '1', name: 'search', providerExecuted: false, result: 'found three files' },
      { _tag: 'text', text: 'Done.' },
    ];
    const labelled = markdown(createRenderer('normal', { showTokens: true })(message(blocks)));
    expect(labelled.match(/<tokens>\d+<\/tokens>/g)).toHaveLength(3);
    expect(labelled.indexOf('<tokens>')).toBeLessThan(labelled.indexOf('Looking'));

    expect(markdown(createRenderer('normal')(message(blocks)))).not.toContain('<tokens>');
    expect(markdown(createRenderer('debug', { showTokens: true })(message(blocks)))).not.toContain('<tokens>');
    const prompt = userMessage([ContentBlock.Text.make({ text: 'hello' })]);
    expect(markdown(createRenderer('normal', { showTokens: true })(prompt))).not.toContain('<tokens>');
  });
});

describe('verbose', () => {
  const created = new Date(0).toISOString();
  const call: ContentBlock.ToolCall = {
    _tag: 'toolCall',
    toolCallId: '1',
    name: 'search',
    input: '{}',
    providerExecuted: false,
  };
  const result: ContentBlock.ToolResult = {
    _tag: 'toolResult',
    toolCallId: '1',
    name: 'search',
    result: 'ok',
    providerExecuted: false,
  };
  const renderContent = (message: Message.Message, getBlockInfo?: GetBlockInfo) =>
    createRenderer('verbose', { getBlockInfo, showTokens: true })(message);
  const render = (message: Message.Message, getBlockInfo?: GetBlockInfo) =>
    markdown(renderContent(message, getBlockInfo));

  test('each answer block is headed by its info, and the token gutter is off', ({ expect }) => {
    const infos: BlockInfo[] = [
      { created, duration: 1_200, origin: 'edge' },
      { created, origin: 'local' },
    ];
    const text = render(
      message([
        { _tag: 'text', text: 'First' },
        { _tag: 'text', text: 'Second' },
      ]),
      () => infos,
    );
    expect(text).toMatch(
      new RegExp(
        `^<blockinfo tokens="\\d+" duration="1200" created="${created}"/>\n\nFirst\n\n` +
          `<blockinfo tokens="\\d+" created="${created}"/>\n\nSecond$`,
      ),
    );
    expect(text).not.toContain('<tokens>');
  });

  test('a run opens by default and each of its blocks carries its own info', ({ expect }) => {
    const infos: BlockInfo[] = [
      { created, origin: 'local' },
      { created, duration: 10, origin: 'local' },
      { created, duration: 20, origin: 'edge' },
    ];
    const rendered = renderContent(
      message([{ _tag: 'reasoning', reasoningText: 'because' }, call, result]),
      () => infos,
    );
    expect(markdown(rendered)).toBe('<toolkit data="0" expanded="true"></toolkit>');
    expect(runs(rendered)).toMatchObject([
      [
        { _tag: 'reasoning', info: infos[0] },
        { _tag: 'toolCall', info: infos[1] },
        { _tag: 'toolResult', info: infos[2] },
      ],
    ]);
  });

  test('info lines up with the message even where a block renders nothing', ({ expect }) => {
    const infos: BlockInfo[] = [
      { created, duration: 1 },
      { created, duration: 2 },
    ];
    const text = render(
      message([
        { _tag: 'stats', toolCalls: 1 },
        { _tag: 'text', text: 'Done' },
      ]),
      () => infos,
    );
    expect(text).toContain('duration="2"');
    expect(text).not.toContain('duration="1"');
  });

  test('without a source of info a block shows when its message was written', ({ expect }) => {
    const text = render(message([{ _tag: 'text', text: 'Hi' }]));
    expect(text).toContain(`created="${created}"`);
  });

  test('the line above a streaming block does not change while the block grows', ({ expect }) => {
    const first = render(message([{ _tag: 'text', text: 'Hello', pending: true }]));
    const next = render(message([{ _tag: 'text', text: 'Hello there', pending: true }]));
    expect(next.startsWith(first)).toBe(true);
  });

  test('panels outside a run open too; prompts and lane cards carry no tag', ({ expect }) => {
    expect(render(message([{ _tag: 'summary', content: 'So far' }]))).toContain('<summary expanded="true">');
    expect(render(message([ContentBlock.Text.make({ text: 'wake', disposition: 'synthetic' })]))).toContain(
      '<synthetic expanded="true">',
    );
    expect(render(userMessage([ContentBlock.Text.make({ text: 'hello' })]))).toBe('<prompt>hello</prompt>');
    const card: LaneCardData = { lane: { id: 'a', hue: 'sky', status: 'running', started: created }, lines: [] };
    expect(render(message([{ _tag: 'text', text: laneTag([card]) }]))).toMatch(/^<lane>/);
  });

  test('no other view carries info or opens its panels', ({ expect }) => {
    for (const view of ['normal', 'summary', 'thinking', 'debug'] as const) {
      const rendered = createRenderer(view)(message([call, result, { _tag: 'text', text: 'Done' }]));
      const text = markdown(rendered);
      expect(text).not.toContain('expanded');
      expect(text).not.toContain('blockinfo');
      expect(JSON.stringify([text, runs(rendered)])).not.toContain('"info"');
    }
  });

  test('an open tool run is estimated taller than a collapsed one', ({ expect }) => {
    const run = message([call, { ...result, result: JSON.stringify(Array.from({ length: 20 }, (_, index) => index)) }]);
    expect(estimateVerboseRow(run)).toBeGreaterThan(estimateRow(run) + 100);
  });

  test('a payload is estimated by the lines it is shown on', ({ expect }) => {
    const withInput = (input: unknown) => estimateVerboseRow(message([{ ...call, input: JSON.stringify(input) }]));
    const code = (lines: number) => ({ code: Array.from({ length: lines }, () => 'await search();').join('\n') });
    // The code of a call is shown as text, not as the one line its JSON escapes it onto.
    expect(withInput(code(100)) - withInput(code(50))).toBe(50 * 16);
    // A long array is shown as its length.
    expect(withInput({ matches: Array.from({ length: 500 }, (_, id) => ({ id })) })).toBe(withInput({ matches: 1 }));
  });
});

const message = (blocks: NonNullable<Parameters<typeof Message.make>[0]['blocks']>) =>
  Message.make({ created: new Date(0).toISOString(), sender: 'assistant', blocks });

/** The renderer's markdown, which is the only shape these cases produce. */
const markdown = (content: ItemContent): string => (content.kind === 'markdown' ? content.text : '');

/** The runs the markdown's `<toolkit>` tags name. */
const runs = (content: ItemContent) => (content.kind === 'markdown' ? content.data : undefined);

const toolkitTags = (content: ItemContent) => markdown(content).match(/<toolkit/g)?.length ?? 0;

const userMessage = (blocks: ContentBlock.Any[]) =>
  Message.make({ created: new Date(0).toISOString(), sender: { role: 'user' }, blocks });

const renderUser = (message: Message.Message, viewType: Parameters<typeof createRenderer>[0] = 'normal'): string =>
  markdown(createRenderer(viewType)(message));

describe('linkBareObjectUris', () => {
  const label = () => 'composer.png';

  test('a URI alone on its line becomes an embed, one in a sentence a link', ({ expect }) => {
    const text = 'Here it is:\n\n@echo://SPACE1/OBJ1\n\nSee echo://SPACE1/OBJ1 for the file.';
    expect(linkBareObjectUris(text, label)).toBe(
      'Here it is:\n\n![composer.png](echo://SPACE1/OBJ1)\n\nSee [composer.png](echo://SPACE1/OBJ1) for the file.',
    );
  });

  test('code is left alone, and an already-linked URI is not rewritten twice', ({ expect }) => {
    const text =
      'Use `echo://SPACE1/OBJ1` and [x](echo://SPACE1/OBJ1)\n\n```\necho://SPACE1/OBJ1\n```\n\n~~~\n@echo://SPACE1/OBJ1\n~~~';
    expect(linkBareObjectUris(text, label)).toBe(text);
  });
});

describe('parseMentions', () => {
  test('finds each object link with its label, and ignores other links', ({ expect }) => {
    expect(
      parseMentions(
        'compare [Q4 \\[draft\\]](echo:///01ABC) with [the docs](https://dxos.org) and [Spec](dxn:echo:@:01DEF)',
      ),
    ).toEqual([
      { label: 'Q4 [draft]', uri: 'echo:///01ABC' },
      { label: 'Spec', uri: 'dxn:echo:@:01DEF' },
    ]);
  });
});
