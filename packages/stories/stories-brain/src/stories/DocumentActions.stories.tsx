//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import React, { useEffect, useMemo, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { AiService } from '@dxos/ai';
import { ScriptedLanguageModel, SERVICES_CONFIG } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Database, Filter, Obj, Query } from '@dxos/echo';
import { MemoryQuery, MemoryService } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as BrainCapabilities from '@dxos/plugin-brain/BrainCapabilities';
import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import { translations as brainTranslations } from '@dxos/plugin-brain/translations';
import * as Companion from '@dxos/plugin-deck/Companion';
import * as DeckHooks from '@dxos/plugin-deck/Hooks';
import { translations as deckTranslations } from '@dxos/plugin-deck/translations';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownCapabilities from '@dxos/plugin-document/MarkdownCapabilities';
import * as MarkdownOperation from '@dxos/plugin-document/MarkdownOperation';
import { DocumentPlugin } from '@dxos/plugin-document/testing';
import { translations as markdownTranslations } from '@dxos/plugin-document/translations';
import * as CommentOperation from '@dxos/plugin-review/CommentOperation';
import * as ReviewPlugin from '@dxos/plugin-review/ReviewPlugin';
import { translations as reviewTranslations } from '@dxos/plugin-review/translations';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import { translations as spaceTranslations } from '@dxos/plugin-space/translations';
import { Config } from '@dxos/react-client';
import { useQuery, useSpaces } from '@dxos/react-client/echo';
import { useAttentionAttributes } from '@dxos/react-ui-attention';
import { translations as documentTranslations } from '@dxos/react-ui-document/translations';
import { Loading } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import * as StoryStagePlugin from '@dxos/storybook-testing/StoryStagePlugin';
import { AnchoredTo, Message, Thread } from '@dxos/types';
import { trim } from '@dxos/util';

import { SAMPLE_FACTS, factCheck, factExplanation, factLines, sentenceAt } from '../testing/index.ts';

/** Every call is a single short sentence, so the cheapest model does. */
const MODEL = 'com.anthropic.model.claude-haiku-4-5.default';

const CheckFacts = Operation.make({
  meta: { key: DXN.make('com.example.operation.story.checkFacts'), name: 'Fact check' },
  services: [MemoryService.MemoryService, Database.Service],
  input: MarkdownOperation.EditorContextInput,
  output: MarkdownOperation.EditorContextOutput,
});

const CompleteSentence = Operation.make({
  meta: { key: DXN.make('com.example.operation.story.completeSentence'), name: 'Complete sentence' },
  services: [AiService.AiService, MemoryService.MemoryService],
  input: MarkdownOperation.EditorContextInput,
  output: MarkdownOperation.EditorContextOutput,
});

const EditSentence = Operation.make({
  meta: { key: DXN.make('com.example.operation.story.editSentence'), name: 'Rewrite sentence' },
  services: [AiService.AiService],
  input: MarkdownOperation.EditorContextInput,
  output: MarkdownOperation.EditorContextOutput,
});

const completePrompt = (facts: string, sentence: string) => trim`
  Complete the unfinished sentence below using only these facts. Reply with only the words that follow it, ending the
  sentence with a full stop, and write names and places with capitals. If the facts do not say, reply with nothing.

  Facts:
  ${facts}

  Sentence: ${sentence}
`;

const editPrompt = (sentence: string) => trim`
  Rewrite this sentence so it is clear and grammatical, keeping its meaning. Reply with only the rewritten sentence.

  ${sentence}
`;

const generate = (prompt: string) =>
  LanguageModel.generateText({ prompt }).pipe(
    Effect.provide(AiService.languageModel(MODEL).pipe(Layer.orDie)),
    Effect.timeout('30 seconds'),
    Effect.map((response) => response.text.trim()),
    Effect.orDie,
  );

const allFacts = Effect.gen(function* () {
  const memory = yield* MemoryService.MemoryService;
  return yield* memory.query(MemoryQuery.facts()).pipe(Effect.orDie);
});

const handlers = OperationHandlerSet.make(
  // The RDF check needs no model: the facts' confidences decide which object a sentence should name. It suggests the
  // change in a comment, from the assistant, rather than editing the text, since the writer may know better.
  CheckFacts.pipe(
    Operation.withHandler(({ document, paragraph = '', offset = 0 }) =>
      Effect.gen(function* () {
        const sentence = sentenceAt(paragraph, offset);
        const result = factCheck(sentence.text, yield* allFacts);
        const docs = yield* Database.query(Filter.type(Markdown.Document)).run;
        const doc = docs.find((candidate) => Obj.getURI(candidate) === document);
        if (!result || !doc) {
          return {};
        }

        const { content } = yield* Database.load(doc.content).pipe(Effect.orDie);
        // The menu names the paragraph by its text, so one that occurs twice cannot be placed.
        const start = content.indexOf(paragraph);
        if (start < 0 || content.indexOf(paragraph, start + 1) >= 0) {
          return {};
        }

        yield* Operation.invoke(CommentOperation.Suggest, {
          subject: doc,
          range: { from: start + sentence.from, to: start + sentence.to },
          text: result.text,
          explanation: factExplanation(result.facts),
        });
        return {};
      }),
    ),
  ),
  // Completes from the caret (the end of the word right-clicked), grounded in the space's facts.
  CompleteSentence.pipe(
    Operation.withHandler(({ paragraph = '', offset = 0, text }) =>
      Effect.gen(function* () {
        const end = offset + text.length;
        const start = sentenceAt(paragraph, Math.max(0, end - 1)).from;
        const sentence = paragraph.slice(start, end);
        const continuation = yield* generate(completePrompt(factLines(yield* allFacts), sentence));
        if (!continuation) {
          return {};
        }
        const space = sentence.endsWith(' ') || /^[.,;:!?]/.test(continuation) ? '' : ' ';
        return { replace: space + continuation, range: { from: end, to: end } };
      }),
    ),
  ),
  EditSentence.pipe(
    Operation.withHandler(({ paragraph = '', offset = 0 }) =>
      Effect.gen(function* () {
        const sentence = sentenceAt(paragraph, offset);
        const rewritten = yield* generate(editPrompt(sentence.text));
        return rewritten ? { replace: rewritten, range: { from: sentence.from, to: sentence.to } } : {};
      }),
    ),
  ),
);

const GROUP = { id: 'facts', label: 'Facts' };

/** Contributes the three actions to the document's right-click menu, as a plugin would. */
const DocumentActionsPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('com.example.plugin.story.documentActions'), name: 'Document actions' }),
).pipe(
  Plugin.addModule({
    id: 'actions',
    provides: [MarkdownCapabilities.ContextMenuExtension, Capabilities.OperationHandler],
    activate: () =>
      Effect.succeed([
        Capability.contribute(MarkdownCapabilities.ContextMenuExtension, {
          id: 'story.checkFacts',
          label: 'Fact check',
          icon: 'ph--seal-check--regular',
          group: GROUP,
          operation: CheckFacts,
        }),
        Capability.contribute(MarkdownCapabilities.ContextMenuExtension, {
          id: 'story.completeSentence',
          label: 'Complete sentence',
          icon: 'ph--text-align-left--regular',
          group: GROUP,
          operation: CompleteSentence,
        }),
        Capability.contribute(MarkdownCapabilities.ContextMenuExtension, {
          id: 'story.editSentence',
          label: 'Rewrite sentence',
          icon: 'ph--magic-wand--regular',
          group: GROUP,
          operation: EditSentence,
        }),
        Capability.contribute(Capabilities.OperationHandler, handlers),
      ]),
  }),
  Plugin.make,
);

const CONTENT = trim`
  # Trip notes

  Alice is flying to Paris next week.

  The Q3 board meeting is

  the board meeting have been moved and everyone are invited to attend it.
`;

/** What the scripted model answers, by the kind of request. */
const SCRIPT: ScriptedLanguageModel.ScriptedTurnGenerator = (request) => ({
  parts: [
    ScriptedLanguageModel.text(
      request.text.includes('Complete the unfinished sentence')
        ? 'confirmed for July 15 in London.'
        : 'The board meeting has moved, and everyone is invited to attend.',
    ),
  ],
});

/** The companions the story shows of those the document has, by their data. */
const COMPANIONS = ['facts', 'comments'];

type StoryProps = {
  /** Turns on grammar checking, which sends changed paragraphs to the model. */
  grammar?: boolean;
};

const DefaultStory = ({ grammar = false }: StoryProps) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const atoms = Hooks.useCapability(Capabilities.AtomRegistry);
  const settings = Hooks.useCapability(MarkdownCapabilities.Settings);
  const registry = Hooks.useCapability(BrainCapabilities.FactStoreRegistry);
  const { graph } = ToolkitHooks.useAppGraph();
  const [space] = useSpaces();
  const [doc] = useQuery(space?.db, Query.type(Markdown.Document));

  // The document's graph node, whose companions (Comments, Facts) Composer shows beside its plank.
  const nodeId = space && doc ? GraphPath.getCollectionsPath(space.id, doc.id) : undefined;
  useEffect(() => {
    if (nodeId) {
      AppGraph.expandPath(graph, nodeId);
    }
  }, [graph, nodeId]);
  const allCompanions = DeckHooks.useCompanions(nodeId);
  // The document and its companions share one attention, as a plank and its companion do, so the open tab reads as active.
  const attentionAttrs = useAttentionAttributes(nodeId);
  const companions = useMemo(
    () => allCompanions?.filter((node) => COMPANIONS.includes(String(node.data))),
    [allCompanions],
  );
  const [companion, setCompanion] = useState<string>();
  const data = useMemo(() => doc && nodeId && { subject: doc, attendableId: nodeId }, [doc, nodeId]);

  // The actions read the facts as soon as the menu opens, so the document waits until they are stored.
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (!space) {
      return;
    }
    void invokePromise(LayoutOperation.SwitchWorkspace, { subject: space.id });
    void EffectEx.runPromise(registry.forSpace(space.id).putFacts(SAMPLE_FACTS)).then(() => setSeeded(true));
  }, [space, registry, invokePromise]);

  useEffect(() => {
    atoms.set(settings, { ...atoms.get(settings), grammar: grammar ? 'model' : 'off' });
  }, [atoms, settings, grammar]);

  if (!seeded || !data) {
    return <Loading data={{ seeded, data: !!data }} />;
  }

  return (
    <div className='grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] dx-fill' {...attentionAttrs}>
      <Surface.Surface type={AppSurface.Article} data={data} limit={1} />
      <Companion.Root
        classNames='border-l border-separator'
        companions={companions}
        value={companion}
        onValueChange={setCompanion}
        attendableId={nodeId}
        companionTo={doc}
      />
    </div>
  );
};

const decorators = (live: boolean) =>
  StoryHarness.decorators({
    ...(live ? { config: new Config({ runtime: { services: SERVICES_CONFIG.REMOTE } }) } : {}),
    types: [Markdown.Document, Text.Text, Thread.Thread, Message.Message, AnchoredTo.AnchoredTo],
    onInit: async ({ space }) => {
      // Filed in the root collection, so the document has the graph node its companions hang from.
      StoryHarness.addToRootCollection(space, [space.db.add(Markdown.make({ name: 'Trip notes', content: CONTENT }))]);
      await space.db.flush({ indexes: true });
    },
    plugins: [
      SpacePlugin.make({}),
      DocumentPlugin.make(),
      BrainPlugin.make(),
      ReviewPlugin.make(),
      StoryStagePlugin.make(),
      // The actions reach the model through the assistant's AI service; offline it plays a script instead.
      AssistantPlugin.make(
        live ? undefined : { aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(SCRIPT) },
      ),
      DocumentActionsPlugin(),
    ],
  });

const meta = {
  title: 'stories/stories-brain/DocumentActions',
  render: DefaultStory,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [
      ...markdownTranslations,
      ...spaceTranslations,
      ...documentTranslations,
      ...reviewTranslations,
      ...brainTranslations,
      ...deckTranslations,
    ],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Right-clicks the middle of `word` where it ends `text` in the editor, and waits for the menu. */
const rightClick = async (canvasElement: HTMLElement, text: string, word = text) => {
  const document = canvasElement.ownerDocument;
  const root = canvasElement.querySelector('.cm-content') ?? canvasElement;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const found = node.textContent?.indexOf(text) ?? -1;
    const index = found + text.length - word.length;
    if (found >= 0 && node.parentElement) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const rect = range.getBoundingClientRect();
      void fireEvent.contextMenu(node.parentElement, {
        button: 2,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      });
      const body = within(document.body);
      await waitFor(() => expect(body.getByTestId('document.menu')).toBeVisible());
      return body;
    }
  }

  throw new Error(`no text reads ${text}`);
};

/** Chooses a row of the open menu from the keyboard. */
const choose = async (body: ReturnType<typeof within>, name: string) => {
  const menu: HTMLElement = body.getByTestId('document.menu');
  await waitFor(() => expect(menu.contains(menu.ownerDocument.activeElement)).toBe(true));
  const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([data-disabled])'));
  const index = items.findIndex((item) => item.textContent?.trim() === name);
  await expect(index).toBeGreaterThanOrEqual(0);
  await userEvent.keyboard('{Home}');
  for (let step = 0; step < index; step++) {
    await userEvent.keyboard('{ArrowDown}');
  }
  await waitFor(() => expect(items[index]).toHaveAttribute('data-highlighted'));
  await userEvent.keyboard('{Enter}');
};

/** The actions against the live model on EDGE, with grammar checking on. Not run in CI. */
export const Default: Story = {
  tags: ['!test'],
  decorators: decorators(true),
  args: { grammar: true },
};

/**
 * Offline, with a scripted model. Test:
 * 1. Right-click "Paris", choose Fact check: the assistant suggests the sentence the more certain fact (Rome) supports,
 *    citing it, and the text is unchanged until the suggestion is applied.
 * 2. Right-click "is" at the end of the unfinished sentence, choose Complete sentence: the facts finish it.
 * 3. Right-click "moved", choose Rewrite sentence: the whole sentence is replaced.
 */
export const ScriptedActions: Story = {
  decorators: decorators(false),
  play: async ({ canvasElement }) => {
    const editorText = () => canvasElement.querySelector('.cm-content')?.textContent ?? '';
    // The client, the space and the editor start well past testing-library's default timeout.
    await waitFor(() => expect(editorText()).toContain('Alice is flying to Paris'), { timeout: 20_000 });

    await choose(await rightClick(canvasElement, 'Paris'), 'Fact check');
    const companion = within(canvasElement.ownerDocument.body).getByTestId('deck.companion');
    await waitFor(() => expect(companion).toHaveTextContent('Alice is flying to Rome next week.'));
    await expect(companion).toHaveTextContent('Source: “Alice told me she');
    await expect(editorText()).toContain('Alice is flying to Paris next week.');
    // Focus reveals the message's toolbar, which otherwise lets the pointer through.
    const accept = within(companion).getByTestId('thread.message.accept-change');
    accept.focus();
    await userEvent.click(accept);
    await waitFor(() => expect(editorText()).toContain('Alice is flying to Rome next week.'));

    await choose(await rightClick(canvasElement, 'meeting is', 'is'), 'Complete sentence');
    await waitFor(() => expect(editorText()).toContain('The Q3 board meeting is confirmed for July 15 in London.'));

    await choose(await rightClick(canvasElement, 'moved'), 'Rewrite sentence');
    await waitFor(() =>
      expect(editorText()).toContain('The board meeting has moved, and everyone is invited to attend.'),
    );
  },
};
