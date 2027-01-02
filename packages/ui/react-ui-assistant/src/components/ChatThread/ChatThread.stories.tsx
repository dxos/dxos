//
// Copyright 2026 DXOS.org
//

import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { expect, waitFor } from 'storybook/test';

import { Annotation, Obj } from '@dxos/echo';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { FeedModel, MessageList, Outline, type OutlineMarker, useMessageList } from '@dxos/react-ui-feed';
import { Debug, DebugProvider, useDebugProbes, useFrameMeter } from '@dxos/react-ui-feed/debug';
import { createScenario, streamTurn } from '@dxos/react-ui-feed/testing';
import * as Button from '@dxos/react-ui/Button';
import * as Field from '@dxos/react-ui/Field';
import * as Input from '@dxos/react-ui/Input';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type Actor, type ContentBlock, Message } from '@dxos/types';

import { createHierarchicalFeed } from '../../testing/index.ts';
import { translations } from '../../translations.ts';
import {
  type BlockInfo,
  type BlockOrigin,
  type ChatThreadEvent,
  ChatView,
  DeliveryAnnotation,
  type DeliveryStatus,
  type GetBlockInfo,
} from '../../types.ts';
import { type MessageAuthor } from '../MessageChrome/index.ts';
import { ChatThread, type ChatThreadController } from './ChatThread.tsx';

/**
 * The canonical assistant thread: `ChatThread` end to end — the view-typed renderer, the real
 * widget registry, the prompt/answer chrome — with a reader typing prompts while an agent streams
 * multi-block answers into the tail (status, reasoning, a tool run, then the answer: exactly the
 * block sequence a model emits, via `streamTurn`).
 *
 * Everything goes through the shipping path and the model's *told* APIs: a typed prompt is
 * `model.append`, the agent's turn mutates one identity via `model.patch`, and the follow keeps
 * the tail at rest because the reader is there — scrolling up withdraws it, returning restores it.
 */
type StoryArgs = {
  count?: number;
  viewType?: ChatView;
  debug?: boolean;
  wordsPerChunk?: number;
  chunkDelay?: number;
  /** Tool calls the turn makes, so the tool panel is driven with a run rather than one call. */
  calls?: number;
  /** 1-based call that fails. */
  failAt?: number;
  showTokens?: boolean;
};

const DefaultStory = ({
  count = 30,
  viewType = 'thinking',
  debug,
  wordsPerChunk = 4,
  chunkDelay = 120,
  calls = 1,
  failAt,
  showTokens,
}: StoryArgs) => {
  const definition = useMemo(() => createScenario({ scenario: 'assistant', count }), [count]);
  const model = useMemo(() => new FeedModel({ messages: definition.messages, stops: 'prompt' }), [definition]);

  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const autoRef = useRef(false);
  const controller = useRef<ChatThreadController | null>(null);

  // One agent turn: the answer arrives as blocks that shrink and rewrite as well as grow.
  const answer = useCallback(
    async (prompt: string) => {
      setBusy(true);
      model.append([
        Message.make({ sender: { role: 'user', name: 'rich' }, blocks: [{ _tag: 'text', text: prompt }] }),
      ]);
      // The reader's own prompt takes them to it: the answer streams where they are looking.
      controller.current?.scrollToBottom();

      const reply = Message.make({ sender: { role: 'assistant', name: 'Assistant' }, blocks: [] });
      model.append([reply]);
      model.setStreaming(reply.id);
      try {
        for await (const blocks of streamTurn({ wordsPerChunk, chunkDelay, calls, failAt })) {
          // Patched, not mutated: a schema-made message is frozen, so each chunk is a fresh value
          // under the same identity — which is also what an item needs to reconcile by delta.
          model.patch(reply.id, { ...reply, blocks } as Message.Message);
        }
      } finally {
        model.setStreaming(undefined);
        setBusy(false);
      }
    },
    [model, wordsPerChunk, chunkDelay, calls, failAt],
  );

  // The thread's outward events: a suggestion or select click is a submit; the prompt toolbar's
  // rewind truncates the thread back to that prompt — the host shapes both, which is the point.
  const handleEvent = useCallback(
    (event: ChatThreadEvent) => {
      switch (event.type) {
        case 'submit': {
          if (!autoRef.current && !busy) {
            void answer(event.text);
          }
          break;
        }
        case 'rewind': {
          // Edit-and-resend, matching the plugin: the prompt and everything after it leave the
          // thread, and its text comes back in the composer to be revised.
          const index = model.indexOf(event.id);
          if (index >= 0) {
            const text = model.at(index)?.blocks.find((block) => block._tag === 'text')?.text;
            model.replace(model.messages.slice(0, index));
            if (text) {
              setPrompt(text);
            }
          }
          break;
        }
      }
    },
    [model, answer, busy],
  );

  // Hands-off mode for review: turns keep arriving until stopped, as an unbounded conversation.
  const toggleAuto = useCallback(() => {
    const next = !autoRef.current;
    autoRef.current = next;
    setAuto(next);
    if (next) {
      void (async () => {
        let turn = 0;
        while (autoRef.current) {
          await answer(`Question ${++turn}: what changed since the last answer?`);
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      })();
    }
  }, [answer]);

  return (
    <DebugProvider>
      <ChatThread.Root
        model={model}
        viewType={viewType}
        showTokens={showTokens}
        onEvent={handleEvent}
        controllerRef={controller}
      >
        <Panel.Root>
          <Panel.Header>
            <Toolbar.Root>
              <Button.Root
                icon={auto ? 'ph--stop--regular' : 'ph--play--regular'}
                iconOnly
                label={auto ? 'Stop the agent' : 'Let the agent talk'}
                data-testid='assistant.auto'
                onClick={toggleAuto}
              />
              <Toolbar.Gap />
              <MessageList.Nav ends={false} classNames='contents' />
            </Toolbar.Root>
          </Panel.Header>

          <Panel.Body classNames='flex flex-col'>
            <div className='dx-expand relative'>
              <PromptOutline model={model} />
              <ChatThread.Viewport classNames='dx-cover' />
              {debug && <Probes model={model} />}
            </div>
            <PromptInput busy={busy} prompt={prompt} setPrompt={setPrompt} onSubmit={(prompt) => void answer(prompt)} />
          </Panel.Body>
        </Panel.Root>
        {debug && <Debug />}
      </ChatThread.Root>
    </DebugProvider>
  );
};

/** The prompt box: the reader's half of the conversation. State lives with the story so a rewind
 * can put the withdrawn prompt back (edit-and-resend). */
const PromptInput = ({
  busy,
  prompt,
  setPrompt,
  onSubmit,
}: {
  busy: boolean;
  prompt: string;
  setPrompt: (prompt: string) => void;
  onSubmit: (prompt: string) => void;
}) => {
  const submit = () => {
    const text = prompt.trim();
    if (text.length) {
      onSubmit(text);
      setPrompt('');
    }
  };

  return (
    <div className='p-2'>
      <Field.Root>
        <Input.Root
          placeholder={busy ? 'Answering…' : 'Ask something…'}
          value={prompt}
          data-testid='assistant.prompt'
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && submit()}
        />
      </Field.Root>
    </div>
  );
};

/** The outline rail over the model's own stops, stepping through the same seam as everything else. */
const PromptOutline = ({ classNames, model }: { classNames?: string; model: FeedModel }) => {
  const { currentIndex, navigation, count } = useMessageList('PromptOutline');

  const markers = useMemo<OutlineMarker[]>(
    () =>
      model.stops().map(({ index, id }) => ({
        id,
        title: `#${index}`,
        description: model.textOf(id)?.slice(0, 160),
        range: { from: index, to: index + 1 },
      })),
    // Recomputed per count change: stops are a policy over the model.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, count],
  );

  const current = useMemo(() => {
    const marker = [...markers].reverse().find(({ range: { from } }) => from <= currentIndex) ?? markers[0];
    return marker?.range;
  }, [markers, currentIndex]);

  if (!markers.length) {
    return <div />;
  }

  return (
    <div className='z-10 absolute left-0 top-0 bottom-0 grid grid-rows-[1fr_4fr_1fr] justify-center'>
      <Outline
        classNames={['row-start-2 justify-self-center', classNames]}
        markers={markers}
        visibleRange={current}
        onSelect={(marker) => navigation.jumpTo(marker.range.from, 'smooth')}
        onNavigate={(delta) => navigation.step(delta)}
      />
    </div>
  );
};

/** Probes over every aspect, registered into the Debug table for as long as they are mounted. */
const Probes = ({ model }: { model: FeedModel }) => {
  const meter = useFrameMeter();
  const { range, mountedRows, mountedWidgets, jumps } = useMessageList('Probes');
  const state = useRef({ range, mountedRows, mountedWidgets, jumps, model });
  state.current = { range, mountedRows, mountedWidgets, jumps, model };

  useDebugProbes(() => [
    {
      id: 'fps',
      group: 'frames',
      read: () => Math.round(meter.fps),
      alarm: (value) => Number(value) < 30,
    },
    {
      id: 'worst',
      group: 'frames',
      unit: 'ms',
      read: () => Math.round(meter.worst),
    },
    {
      id: 'count',
      group: 'model',
      read: () => state.current.model.count,
    },
    {
      id: 'streaming',
      group: 'model',
      read: () => (state.current.model.streamingId ? 'yes' : '—'),
    },
    {
      id: 'range',
      group: 'window',
      read: () => {
        const { range } = state.current;
        return range ? `${range.startIndex}–${range.endIndex}` : '—';
      },
    },
    {
      id: 'mounted',
      group: 'window',
      read: () => state.current.mountedRows,
    },
    {
      id: 'widgets',
      group: 'window',
      read: () => state.current.mountedWidgets,
    },
    {
      id: 'jumps',
      group: 'window',
      read: () => state.current.jumps.count,
      alarm: (value) => Number(value) > 0,
    },
  ]);

  return null;
};

const meta: Meta<StoryArgs> = {
  title: 'ui/react-ui-assistant/components/ChatThread',
  render: DefaultStory,
  decorators: [withLayout({ layout: 'column', classNames: 'w-[50rem]' }), withTheme()],
  parameters: { layout: 'fullscreen', translations },
  argTypes: {
    viewType: { control: 'select', options: SchemaEx.getLiteralValues(ChatView) },
    debug: { control: 'boolean' },
    showTokens: { control: 'boolean' },
  },
  args: {
    count: 30,
    viewType: 'thinking',
    debug: true,
  },
};

export default meta;

type Story = StoryObj<StoryArgs>;

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

const settle = async (frames = 30) => {
  for (let frame = 0; frame < frames; frame++) {
    await nextFrame();
  }
};

/** Reflects a typed value into a React-controlled input: the native setter, then the event. */
const type = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

/** The loop, hands on: type a prompt, or press ▶ and watch. No play — this one is for people. */
export const Default: Story = {};

/** The raw document, tags and all: no widgets, but the tags are highlighted so the structure reads. */
export const DebugView: Story = {
  args: { viewType: 'debug' },
};

/**
 * A turn that calls several tools, one of which fails.
 *
 * The run is what the tool panel summarises: it names the call in flight while the turn is live,
 * then counts the run once it settles — so this is the story that shows the summary changing as the
 * blocks arrive, rather than a finished run rendered from a fixture.
 */
export const ToolRun: Story = {
  args: { chunkDelay: 40, calls: 3, failAt: 2, count: 4 },
};

/** Each block's estimated token count, in the gutter beside it (the `showTokens` setting). */
export const Tokens: Story = {
  args: { viewType: 'normal', showTokens: true, debug: false, calls: 3, count: 8 },
};

const VERBOSE_START = Date.parse('2026-12-14T10:00:00Z');

/** Rows of two turns, the first answered partly on EDGE, with the info a host would read from their feed blocks. */
const createVerboseThread = () => {
  const infos = new Map<string, readonly BlockInfo[]>();
  const row = (
    role: 'user' | 'assistant',
    ...entries: { second: number; block: ContentBlock.Any; origin?: BlockOrigin; duration?: number }[]
  ) => {
    const blocks = entries.map(({ second, origin, duration }) => ({
      created: new Date(VERBOSE_START + second * 1_000).toISOString(),
      ...(origin ? { origin } : {}),
      ...(duration !== undefined ? { duration } : {}),
    }));
    const message = Message.make({
      created: blocks[0].created,
      sender: { role },
      blocks: entries.map(({ block }) => block),
    });
    infos.set(message.id, blocks);
    return message;
  };
  const stats = (inputTokens: number, outputTokens: number): ContentBlock.Stats => ({
    _tag: 'stats',
    model: 'claude-sonnet-5',
    usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
  });

  const messages = [
    row(
      'user',
      { second: 0, block: { _tag: 'text', disposition: 'synthetic', text: 'Document: Roadmap' }, origin: 'local' },
      { second: 0, block: { _tag: 'text', text: 'What changed in the roadmap this week?' }, origin: 'local' },
    ),
    row(
      'assistant',
      {
        second: 2,
        block: { _tag: 'reasoning', reasoningText: 'I should look for the latest edits first.' },
        origin: 'local',
        duration: 2_000,
      },
      {
        second: 3,
        block: {
          _tag: 'toolCall',
          toolCallId: 'search',
          name: 'search',
          input: '{"query":"roadmap"}',
          providerExecuted: false,
        },
        origin: 'local',
        duration: 1_000,
      },
      { second: 3, block: stats(4_200, 80), origin: 'local' },
      {
        second: 7,
        block: {
          _tag: 'toolResult',
          toolCallId: 'search',
          name: 'search',
          result: JSON.stringify({ matches: ['Q1 goals', 'Launch plan'] }),
          providerExecuted: false,
        },
        origin: 'edge',
        duration: 4_000,
      },
    ),
    row(
      'assistant',
      {
        second: 12,
        block: { _tag: 'text', text: 'Two sections changed: **Q1 goals** and **Launch plan**.' },
        origin: 'edge',
        duration: 5_000,
      },
      { second: 12, block: stats(4_600, 140), origin: 'edge' },
    ),
    row('user', { second: 60, block: { _tag: 'text', text: 'Thanks. Is anything blocked?' }, origin: 'local' }),
    // No feed block yet, so nothing says where it was produced.
    row('assistant', { second: 63, block: { _tag: 'text', text: 'Nothing is blocked.' }, duration: 3_000 }),
  ];
  const getBlockInfo: GetBlockInfo = (message) => infos.get(message.id) ?? [];
  return { messages, getBlockInfo };
};

const VerboseStory = ({ viewType = 'verbose' }: StoryArgs) => {
  const { messages, getBlockInfo } = useMemo(createVerboseThread, []);
  const model = useMemo(() => new FeedModel({ messages, stops: 'prompt' }), [messages]);
  return (
    <ChatThread.Root model={model} viewType={viewType} getBlockInfo={getBlockInfo}>
      <Panel.Root>
        <Panel.Body classNames='flex flex-col'>
          <ChatThread.Viewport />
        </Panel.Body>
      </Panel.Root>
    </ChatThread.Root>
  );
};

/** Every block open with what it took; each turn set apart by where it ran, with its totals at the end. */
export const Verbose: Story = {
  render: VerboseStory,
  args: { viewType: 'verbose', debug: false },
  play: async ({ canvasElement }) => {
    await waitFor(async () => {
      const separators = (edge: 'begin' | 'end') => [
        ...canvasElement.querySelectorAll(`[data-testid="assistant.turn-${edge}"]`),
      ];
      const originsOf = (element: Element) =>
        [...element.querySelectorAll('[data-origin]')].map((tag) => tag.getAttribute('data-origin'));
      await expect(separators('begin').map(originsOf)).toEqual([['local', 'edge'], []]);
      await expect(separators('end').map(originsOf)).toEqual([['local', 'edge'], []]);
      await expect(separators('begin')[0].textContent).not.toContain('requests');
      await expect(separators('end')[0].textContent).toContain('2 requests');
      // Where a turn ran is said on its separators alone.
      await expect(canvasElement.querySelectorAll('[data-origin]')).toHaveLength(4);
      // The call says what the model took apart from what its execution did.
      await expect(canvasElement.textContent).toMatch(/model 1\S*s.*exec 4\S*s/);
      // The payload of a call is in the page without a click.
      await expect(canvasElement.textContent).toContain('Launch plan');
      await expect(canvasElement.textContent).toContain('I should look for the latest edits first.');
    });
  },
};

/** A long thread of turns whose calls carry code and results of very different lengths, as a code mode chat has. */
const createLongVerboseThread = (turns = 16): Message.Message[] => {
  const line = (index: number) => `const value${index} = await search({ query: "topic ${index}", limit: ${index} });`;
  const lines = (count: number) => Array.from({ length: count }, (_, index) => line(index)).join('\n');
  return Array.from({ length: turns }, (_, turn) => {
    const toolCallId = `call-${turn}`;
    const size = [2, 60, 12, 30][turn % 4];
    return [
      Message.make({
        sender: { role: 'user' },
        blocks: [{ _tag: 'text', text: `Question ${turn}: what changed, and why does it matter to the launch?` }],
      }),
      Message.make({
        sender: { role: 'assistant' },
        blocks: [
          { _tag: 'reasoning', reasoningText: 'I should look at the latest edits. '.repeat(1 + (turn % 5) * 6) },
          {
            _tag: 'toolCall',
            toolCallId,
            name: 'execute',
            input: JSON.stringify({ code: lines(size) }),
            providerExecuted: false,
          },
        ],
      }),
      Message.make({
        sender: { role: 'tool' },
        blocks: [
          {
            _tag: 'toolResult',
            toolCallId,
            name: 'execute',
            result: JSON.stringify({ output: lines(size) }),
            providerExecuted: false,
          },
        ],
      }),
      Message.make({
        sender: { role: 'assistant' },
        blocks: [{ _tag: 'text', text: 'The plan moved. '.repeat(4 + (turn % 3) * 20) }],
      }),
    ];
  }).flat();
};

const VerboseScrollStory = ({ viewType = 'verbose' }: StoryArgs) => {
  const model = useMemo(() => new FeedModel({ messages: createLongVerboseThread(), stops: 'prompt' }), []);
  return (
    <ChatThread.Root model={model} viewType={viewType}>
      <Panel.Root>
        <Panel.Body classNames='flex flex-col'>
          <ChatThread.Viewport />
        </Panel.Body>
      </Panel.Root>
    </ChatThread.Root>
  );
};

/** Scrolling from the tail all the way up arrives at the first prompt, and no row moves by more than the scroll. */
export const VerboseScroll: Story = {
  render: VerboseScrollStory,
  args: { viewType: 'verbose', debug: false },
  play: async ({ canvasElement }) => {
    await settle(40);
    const scroller = canvasElement.querySelector<HTMLElement>('[data-testid="feed.viewport"]')!;
    const tops = () =>
      new Map(
        [...scroller.querySelectorAll<HTMLElement>('[data-index]')].map((row) => [
          row.dataset.index,
          row.getBoundingClientRect().top,
        ]),
      );

    const opened = scroller.scrollTop;
    let worst = 0;
    for (let frame = 0; frame < 400 && scroller.scrollTop > 0; frame++) {
      const before = tops();
      const from = scroller.scrollTop;
      scroller.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -150 }));
      scroller.scrollTop = from - 150;
      const travelled = from - scroller.scrollTop;
      await nextFrame();
      await nextFrame();
      for (const [index, top] of tops()) {
        const previous = before.get(index);
        if (previous !== undefined) {
          worst = Math.max(worst, Math.abs(top - previous - travelled));
        }
      }
    }

    const first = scroller.querySelector('[data-index="0"]')?.getBoundingClientRect().top;
    await expect(opened).toBeGreaterThan(5_000);
    await expect(first).toBeCloseTo(scroller.getBoundingClientRect().top, 0);
    await expect(worst).toBeLessThanOrEqual(2);
  },
};

/**
 * The whole conversation loop, driven as a reader would drive it.
 *
 * A prompt is typed and entered; the agent answers in blocks; the tail stays at rest through the
 * stream (the follow at work); scrolling up mid-answer withdraws the follow and the feed holds
 * still under a growing document.
 */
export const Assistant: Story = {
  args: { chunkDelay: 40 },
  play: async ({ canvasElement }) => {
    await settle(40);
    const scroller = canvasElement.querySelector<HTMLElement>('[data-testid="feed.viewport"]')!;
    const atTail = () => {
      const rows = [...scroller.querySelectorAll<HTMLElement>('[data-index]')];
      const last = rows[rows.length - 1];
      return !!last && Math.abs(last.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom) <= 2;
    };
    const countRows = () => scroller.querySelectorAll('[data-index]').length > 0;

    // 1. The reader asks. "Asked" is read from what a reader would see: the input cleared on
    // submit, and the turn started (the placeholder flips while the agent answers) — never from
    // mounted-row counts, which *shrink* as taller streamed rows fill the window.
    const input = canvasElement.querySelector<HTMLInputElement>('[data-testid="assistant.prompt"]')!;
    type(input, 'What is an anchor-relative placement?');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle(10);
    const asked = input.value === '';

    // 2. The answer streams in blocks while the follow keeps the tail near rest. The glide is
    // allowed to lag a growing tail by a bounded distance — that is what travelling means — so the
    // reading is the worst lag during the stream, and exact rest once the turn lands.
    const lag = () => {
      const rows = [...scroller.querySelectorAll<HTMLElement>('[data-index]')];
      const last = rows[rows.length - 1];
      return last ? last.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom : 0;
    };

    let sawStream = false;
    let worst = 0;
    for (let frame = 0; frame < 600; frame++) {
      await nextFrame();
      sawStream = sawStream || atTail();
      worst = Math.max(worst, lag());
      // The turn is over when the input re-enables.
      if (sawStream && input.placeholder !== 'Answering…') {
        break;
      }
    }

    // Landed: arrival is by deceleration, so rest is polled rather than sampled.
    let rests = false;
    for (let frame = 0; frame < 300 && !rests; frame++) {
      await nextFrame();
      rests = atTail();
    }

    await expect({
      asked,
      sawStream,
      bounded: worst < scroller.clientHeight,
      rests,
      mounted: countRows(),
    }).toEqual({
      asked: true,
      sawStream: true,
      bounded: true,
      rests: true,
      mounted: true,
    });
  },
};

/**
 * Scrolling away mid-answer stops the follow, and it stays stopped: a reader looking at history is
 * not dragged back by the stream. Returning to the tail opts back in.
 */
export const Interrupted: Story = {
  args: { chunkDelay: 40, count: 60 },
  play: async ({ canvasElement }) => {
    await settle(40);
    const scroller = canvasElement.querySelector<HTMLElement>('[data-testid="feed.viewport"]')!;

    // Start a hands-off turn, then leave for history mid-stream.
    (canvasElement.querySelector('[data-testid="assistant.auto"]') as HTMLElement).click();
    await settle(30);
    // The wheel first: a scroll the follow cannot attribute to the reader is one it will undo.
    scroller.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -100 }));
    scroller.scrollTop = Math.max(0, scroller.scrollTop - 3 * scroller.clientHeight);
    await settle(10);

    const away = scroller.scrollTop;
    await settle(60);
    const stayed = Math.abs(scroller.scrollTop - away) <= 2;

    // Returning to the tail opts back in: the next answer keeps it at rest. Without this half the
    // story passes with no follow at all — "stays away" is trivially true then.
    let previous = -1;
    for (let attempt = 0; attempt < 8 && scroller.scrollTop !== previous; attempt++) {
      previous = scroller.scrollTop;
      scroller.scrollTop = scroller.scrollHeight;
      await settle(10);
    }

    let resumed = false;
    for (let frame = 0; frame < 400 && !resumed; frame++) {
      await nextFrame();
      const rows = [...scroller.querySelectorAll<HTMLElement>('[data-index]')];
      const last = rows[rows.length - 1];
      resumed = !!last && Math.abs(last.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom) <= 2;
    }

    (canvasElement.querySelector('[data-testid="assistant.auto"]') as HTMLElement).click();
    await expect({ stayed, resumed }).toEqual({ stayed: true, resumed: true });
  },
};

/** A prompt row as a host projects one still on its way to the agent. */
const deliveryRow = (text: string, status: DeliveryStatus) => {
  const message = Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text }] });
  Obj.update(message, (message) => Annotation.set(message, DeliveryAnnotation, status));
  return message;
};

/** Events the delivery rows emitted, for the play to assert against. */
const deliveryEvents: ChatThreadEvent[] = [];

const DeliveryStory = () => {
  const model = useMemo(
    () =>
      new FeedModel({
        stops: 'prompt',
        messages: [
          Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: 'Summarize the meeting notes.' }] }),
          Message.make({
            sender: { role: 'assistant' },
            blocks: [{ _tag: 'text', text: 'Here is a summary of the three decisions the meeting took.' }],
          }),
          deliveryRow('Then draft a follow-up email to the team.', 'read'),
          Message.make({
            sender: { role: 'assistant' },
            blocks: [{ _tag: 'text', text: 'Drafting the email now.' }],
          }),
          deliveryRow('Copy in the design leads.', 'delivered'),
          deliveryRow('And attach the slides.', 'sent'),
          deliveryRow('Book a follow-up for Thursday.', 'failed'),
        ],
      }),
    [],
  );

  return (
    <ChatThread.Root model={model} viewType='normal' onEvent={(event) => deliveryEvents.push(event)}>
      <ChatThread.Viewport />
    </ChatThread.Root>
  );
};

/**
 * Prompts on their way to the agent, one per delivery state: read (the agent took it up), delivered
 * (its queue holds it, with send now), sent (the client holds it) and failed (with remove). Each renders
 * exactly as an acknowledged prompt does, with the ticks on the bubble's edge and its actions in its toolbar.
 */
export const Delivery: Story = {
  render: () => <DeliveryStory />,
  play: async ({ canvasElement }) => {
    deliveryEvents.length = 0;
    await settle(20);
    const statuses = () =>
      [...canvasElement.querySelectorAll<HTMLElement>('[data-testid="chat.delivery"]')].map(
        (element) => element.dataset.delivery,
      );
    await expect(statuses()).toEqual(['read', 'delivered', 'sent', 'failed']);

    const failed = canvasElement
      .querySelector<HTMLElement>('[data-delivery="failed"]')
      ?.closest('[data-testid="feed.message"]');
    failed?.querySelector<HTMLElement>('[data-action="remove"]')?.click();
    await expect(deliveryEvents.map(({ type }) => type)).toEqual(['remove-prompt']);

    // Only a prompt waiting in the agent's queue can jump it.
    const sendNow = [...canvasElement.querySelectorAll<HTMLElement>('[data-testid="chat.send-now"]')];
    await expect(sendNow).toHaveLength(1);
    const delivered = canvasElement
      .querySelector<HTMLElement>('[data-delivery="delivered"]')
      ?.closest('[data-testid="feed.message"]');
    await expect(delivered?.contains(sendNow[0])).toBe(true);
    sendNow[0].click();
    await expect(deliveryEvents.at(-1)).toEqual({ type: 'send-now', id: sendNow[0].dataset.value });
  },
};

const READER_DID = 'did:halo:reader';

/** Profiles a host would resolve from space members, keyed by DID. */
const AUTHORS: Record<string, MessageAuthor> = {
  [READER_DID]: { name: 'Rich' },
  'did:halo:alice': { name: 'Alice Park', hue: 'emerald', emoji: '🦊' },
  'did:halo:bob': { name: 'Bob Okafor', hue: 'violet', emoji: '🐙' },
};

const prompt = (identityDid: string, text: string) =>
  Message.make({
    sender: { role: 'user', identityDid, name: AUTHORS[identityDid]?.name },
    blocks: [{ _tag: 'text', text }],
  });

const answer = (text: string) => Message.make({ sender: { role: 'assistant' }, blocks: [{ _tag: 'text', text }] });

const AuthorsStory = () => {
  const model = useMemo(
    () =>
      new FeedModel({
        stops: 'prompt',
        messages: [
          prompt(READER_DID, 'Summarize the meeting notes.'),
          answer('Three decisions were taken: ship the beta on Friday, freeze the API, and hire a designer.'),
          prompt('did:halo:alice', 'Which of those blocks the launch?'),
          answer('Only the API freeze: the beta depends on it, and the hire runs in parallel.'),
          prompt('did:halo:bob', 'Draft the announcement for the beta.'),
          answer('Here is a first draft of the announcement.'),
          prompt(READER_DID, 'Make it shorter.'),
        ],
      }),
    [],
  );
  const getAuthor = useCallback(
    (sender: Actor.Actor) => (sender.identityDid ? AUTHORS[sender.identityDid] : undefined),
    [],
  );

  return (
    <ChatThread.Root model={model} viewType='normal' userHue='sky' userDid={READER_DID} getAuthor={getAuthor}>
      <ChatThread.Viewport />
    </ChatThread.Root>
  );
};

/**
 * A chat several members wrote in: each prompt carries its author's DID, so the thread shows an
 * avatar beside every prompt and names the ones the reader did not write.
 */
export const Authors: Story = {
  render: () => <AuthorsStory />,
  play: async ({ canvasElement }) => {
    await settle(20);
    const names = [...canvasElement.querySelectorAll<HTMLElement>('[data-testid="chat.author"]')].map(
      (element) => element.textContent,
    );
    await expect({
      avatars: canvasElement.querySelectorAll('[data-testid="chat.avatar"]').length,
      names,
    }).toEqual({ avatars: 4, names: ['Alice Park', 'Bob Okafor'] });
  },
};

const SPLIT_LIST: ContentBlock.Any[] = [
  { _tag: 'text', text: 'Here are two papers:\n\n1. ' },
  { _tag: 'text', text: '**Attention Is All You Need** (2017)' },
  { _tag: 'text', text: ' introduces the transformer.\n2. ' },
  { _tag: 'text', text: '**BERT** (2018)' },
  { _tag: 'text', text: ' pre-trains in both directions.' },
];

const SplitListStory = () => {
  const model = useMemo(
    () =>
      new FeedModel({
        messages: [
          Message.make({ created: new Date(0).toISOString(), sender: { role: 'assistant' }, blocks: SPLIT_LIST }),
        ],
        stops: 'prompt',
      }),
    [],
  );

  return (
    <ChatThread.Root model={model}>
      <ChatThread.Viewport />
    </ChatThread.Root>
  );
};

/**
 * An answer with citations arrives as a text block per cited span, so one numbered list spans several blocks.
 * It must still read as one list of two items.
 */
export const SplitList: Story = {
  render: () => <SplitListStory />,
  play: async ({ canvasElement }) => {
    await settle(20);
    const lines = [...canvasElement.querySelectorAll<HTMLElement>('[data-testid="feed.viewport"] .cm-line')]
      .map((element) => element.textContent?.trim())
      .filter((line) => !!line);
    await expect(lines).toEqual([
      'Here are two papers:',
      '1.Attention Is All You Need (2017) introduces the transformer.',
      '2.BERT (2018) pre-trains in both directions.',
    ]);
  },
};

const HierarchicalStory = ({ viewType = 'normal' }: StoryArgs) => {
  const { messages, lanes, forks } = useMemo(() => createHierarchicalFeed(), []);
  const model = useMemo(() => new FeedModel({ messages: [...messages], stops: 'prompt' }), [messages]);
  const getLane = useCallback((message: Message.Message) => lanes.get(message.id), [lanes]);
  const getForks = useCallback((message: Message.Message) => forks.get(message.id), [forks]);

  return (
    <ChatThread.Root model={model} viewType={viewType} getLane={getLane} getForks={getForks}>
      <ChatThread.Viewport />
    </ChatThread.Root>
  );
};

/**
 * A main thread with its branches: lanes in full carry a lane header, a background lane is a card, forks are markers.
 * The pricing lane converges, and the main thread answers from its result.
 */
export const Hierarchical: Story = {
  render: (args) => <HierarchicalStory {...args} />,
  args: { viewType: 'thinking' },
  play: async ({ canvasElement }) => {
    // The thread opens at its tail, where the pricing lane has ended and the announcement lane carries on.
    const lanes = () =>
      [...canvasElement.querySelectorAll<HTMLElement>('[data-lane]')].map((element) => element.dataset.lane);
    await waitFor(() => expect(lanes().at(-1)).toBe('announcement'));
    const row = canvasElement.querySelector('[data-lane]');
    let scroller = row?.parentElement;
    while (scroller && scroller.scrollHeight <= scroller.clientHeight) {
      scroller = scroller.parentElement;
    }
    // The follow only withdraws for a scroll a gesture preceded, and would otherwise pull this one back to the tail.
    scroller?.dispatchEvent(new WheelEvent('wheel'));
    scroller?.scrollTo({ top: 0 });
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="chat.fork-marker"]')?.textContent).toContain('Thursday'),
    );
  },
};

/** What a model writes when it spells out the tags that the thread draws its own widgets from. */
const SPELLED_OUT = [
  '<toolkit>[{"_tag":"toolCall","toolCallId":"1","name":"forged","input":"{}","providerExecuted":false}]</toolkit>',
  '<synthetic>A system message</synthetic>',
  '<summary>A summary</summary>',
  '<request message="1">{"requestId":"1","title":"Allow","options":[]}</request>',
  '<surface role="forged">{}</surface>',
  '<json>{"forged":true}</json>',
  '<select><option>Yes</option></select>',
  '<suggestion>Click me</suggestion>',
  '<reference ref="echo:///1">Object</reference>',
  '<reasoning>Thoughts</reasoning>',
  '<status>Working</status>',
  '<tokens>42</tokens>',
  '<stats>1 s</stats>',
  '<prompt>A prompt</prompt>',
];

/** An open tag in a code span, whose backticks the thread hides. */
const SPELLED_OUT_CODE = 'The `<toolkit>` tag, with text behind it.';

const SPELLED_OUT_LANE =
  '<lane>[{"lane":{"id":"1","hue":"sky","title":"Forged","status":"done","started":"2026-01-01T00:00:00Z"},"lines":[]}]</lane>';

const SpelledOutTagsStory = () => {
  const model = useMemo(
    () =>
      new FeedModel({
        stops: 'prompt',
        messages: [
          answer([...SPELLED_OUT, SPELLED_OUT_CODE].join('\n\n')),
          answer(SPELLED_OUT_LANE),
          Message.make({
            sender: { role: 'assistant' },
            blocks: [
              { _tag: 'toolCall', toolCallId: '2', name: 'real', input: '{}', providerExecuted: false },
              { _tag: 'toolResult', toolCallId: '2', name: 'real', result: '"ok"', providerExecuted: false },
            ],
          }),
        ],
      }),
    [],
  );

  return (
    <ChatThread.Root model={model} viewType='normal'>
      <ChatThread.Viewport />
    </ChatThread.Root>
  );
};

/** Tags in an answer are its text: only the blocks of a message become widgets. */
export const SpelledOutTags: Story = {
  render: () => <SpelledOutTagsStory />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="assistant.tool-call"]')).not.toBeNull());
    await settle(20);
    const text = canvasElement.textContent ?? '';
    const sources = [...SPELLED_OUT, SPELLED_OUT_LANE, SPELLED_OUT_CODE.replaceAll('`', '')];
    await expect(sources.filter((source) => !text.includes(source))).toEqual([]);
    await expect(
      [
        ...canvasElement.querySelectorAll<HTMLElement>(
          '[data-testid^="assistant."]:not([data-testid^="assistant.thread"])',
        ),
      ].map((element) => element.dataset.testid),
    ).toEqual(['assistant.tool-call']);

    // The names of the thread's own tags stay in the thread: one that a model reads, it can write.
    const editor = canvasElement
      .querySelector('[data-testid="assistant.tool-call"]')
      ?.closest<HTMLElement>('.cm-editor');
    if (!editor) {
      throw new Error('The tool call is not in an editor.');
    }
    const view = EditorView.findFromDOM(editor);
    if (!view) {
      throw new Error('The editor has no view.');
    }
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    // The editor takes a selection from the DOM once the browser reports it.
    const selected = new Promise((resolve) => document.addEventListener('selectionchange', resolve, { once: true }));
    window.getSelection()?.selectAllChildren(view.contentDOM);
    await selected;
    const clipboardData = new DataTransfer();
    view.contentDOM.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }));
    await expect(view.state.doc.toString()).toMatch(/^<toolkit-\w+ data="0">/);
    await expect(clipboardData.getData('text/plain')).toBe('<toolkit data="0"></toolkit>');
  },
};

const ReadOnlyStory = () => {
  const model = useMemo(() => {
    const request: ContentBlock.Request = {
      _tag: 'request',
      requestId: 'request-1',
      title: 'Run pnpm install?',
      options: [
        { id: 'allow', label: 'Allow once', kind: 'allow_once' },
        { id: 'reject', label: 'Reject', kind: 'reject_once' },
      ],
    };
    return new FeedModel({
      stops: 'prompt',
      messages: [
        deliveryRow('Set up the project.', 'delivered'),
        Message.make({
          sender: { role: 'assistant' },
          blocks: [
            request,
            { _tag: 'select', options: ['Use npm', 'Use pnpm'] },
            { _tag: 'suggestion', text: 'Show the lockfile' },
          ],
        }),
      ],
    });
  }, []);

  return (
    <ChatThread.Root model={model} viewType='verbose'>
      <ChatThread.Viewport />
    </ChatThread.Root>
  );
};

/** A thread with no `onEvent`: everything the agent offered is shown, and no control can be used. */
export const ReadOnly: Story = {
  render: () => <ReadOnlyStory />,
  play: async ({ canvasElement }) => {
    const button = (text: string) =>
      [...canvasElement.querySelectorAll('button')].find((element) => element.textContent?.includes(text));
    for (const text of ['Allow once', 'Reject', 'Use npm', 'Use pnpm', 'Show the lockfile']) {
      await waitFor(() => expect(button(text)).toBeDefined());
      await expect(button(text)).toBeDisabled();
    }
    await expect(canvasElement.querySelector('[data-testid="chat.send-now"]')).toBeNull();
  },
};
