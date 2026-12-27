//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Layer from 'effect/Layer';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { AiServiceTestingPreset, ScriptedLanguageModel } from '@dxos/ai/testing';
import { Filter, Obj } from '@dxos/echo';
import { ScriptedExtractor } from '@dxos/pipeline-conversation/testing';
import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import { translations as deckTranslations } from '@dxos/plugin-deck/translations';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { DocumentPlugin } from '@dxos/plugin-document/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import { useQuery, useSpaces } from '@dxos/react-client/echo';
import { withMosaic } from '@dxos/react-ui-mosaic/testing';
import { Loading } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import * as CompanionLayout from '@dxos/storybook-testing/CompanionLayout';
import * as StoryAiPlugin from '@dxos/storybook-testing/StoryAiPlugin';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Organization, Outline, Person } from '@dxos/types';
import { trim } from '@dxos/util';

const DOCUMENT = trim`
  # Northpine rollout

  Notes from the planning call.

  ## People

  Priya leads the Northpine rollout. She joined in March.

  Idris moved to Halden Labs.

  ## Terms

  Northpine needs **40 TB** of storage. Northpine prefers annual billing.

  Halden Labs is based in Oslo.
`;

const OUTLINE = trim`
  - [ ] Northpine rollout
    - [ ] Priya owns the billing page
    - [x] Northpine needs 40 TB of storage
  - [ ] Halden Labs
    - [ ] Halden Labs is based in Oslo
`;

/** What the scripted reader takes these names for, as a model would. */
const KINDS: Record<string, 'person' | 'org' | 'place'> = {
  'Priya': 'person',
  'Idris': 'person',
  'Mei': 'person',
  'Northpine': 'org',
  'Halden Labs': 'org',
  'Oslo': 'place',
};

/** Finds "X works on Y" sentences; everything else, from the editor to the memory, is what the app runs. */
const scripted = () =>
  ScriptedLanguageModel.scriptedAiService(
    ScriptedExtractor.make((text, author) =>
      ScriptedExtractor.readSentences(text.replaceAll('*', ''), author).map((statement) => ({
        ...statement,
        subjectType: KINDS[statement.subject],
        objectType: KINDS[statement.object],
      })),
    ),
  );

/** A real model on EDGE. */
const live = () => AiServiceTestingPreset('edge-remote').pipe(Layer.orDie);

const seed =
  (make: () => Obj.Unknown): NonNullable<StoryHarness.Options['onInit']> =>
  async ({ space }) => {
    space.db.add(
      Person.make({ fullName: 'Priya Raman', preferredName: 'Priya', emails: [{ value: 'priya@example.com' }] }),
    );
    space.db.add(Organization.make({ name: 'Northpine' }));
    space.db.add(make());
  };

const makeDocument = () => Markdown.make({ name: 'Northpine rollout', content: DOCUMENT });

const makeOutline = () => Outline.make({ name: 'Northpine rollout', content: OUTLINE });

const decorators = (make: () => Obj.Unknown, ai: StoryAiPlugin.Options['ai']) => [
  withMosaic(),
  ...StoryHarness.decorators({
    types: [Markdown.Document, Outline.Outline, Text.Text, Organization.Organization, Person.Person],
    plugins: [
      SpacePlugin.make({}),
      PreviewPlugin.make(),
      RoutinePlugin.make(),
      DocumentPlugin.make(),
      TasksPlugin.make(),
      BrainPlugin.make(),
      StoryAiPlugin.make({ ai }),
    ],
    onInit: seed(make),
  }),
];

/** A document or an outline with what is known about it beside it. */
const ArticleStory = () => {
  const [space] = useSpaces();
  const [document] = useQuery(space?.db, Filter.type(Markdown.Document));
  const [outline] = useQuery(space?.db, Filter.type(Outline.Outline));
  const article = document ?? outline;
  if (!article) {
    return <Loading data={{ space: !!space, article: !!article }} />;
  }
  return <CompanionLayout.Root subject={article} variants={['insights']} />;
};

const meta = {
  title: 'stories/stories-brain/Insights',
  render: ArticleStory,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: deckTranslations,
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Press Start, then add a paragraph such as "Mei owns the search page." and pause. */
export const Document: Story = { decorators: decorators(makeDocument, scripted) };

/** Press Start, then add an item such as "Mei owns the search page" and pause. */
export const OutlineItems: Story = { name: 'Outline', decorators: decorators(makeOutline, scripted) };

/** As `Document`, with a model on EDGE reading it. */
export const DocumentLive: Story = { decorators: decorators(makeDocument, live), tags: ['!test'] };

const BOOT = { timeout: 45_000 };
const RUN = { timeout: 5_000 };
/** The writer has to pause for a while before what was typed is read. */
const PAUSE = { timeout: 15_000 };

/** The companion once its article has been opened, and the article's editor. */
const open = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const toggle = await canvas.findByTestId('brain.facts.toggle', undefined, BOOT);
  const companion = within(canvas.getByTestId('deck.companion'));
  const editor = await waitFor(async () => {
    const [content] = canvasElement.querySelectorAll<HTMLElement>('.cm-content');
    await expect(content).toBeVisible();
    return content;
  }, BOOT);
  return { toggle, companion, editor };
};

const start = async (toggle: HTMLElement, companion: ReturnType<typeof within>) => {
  await userEvent.click(toggle);
  await waitFor(() => expect(companion.getByTestId('brain.facts.toggle')).toHaveTextContent('Stop'), RUN);
};

/** Before it is started only contacts are found; then the document is read, and a name filters its facts. */
export const TestDocument: Story = {
  ...Document,
  play: async ({ canvasElement }) => {
    const { toggle, companion } = await open(canvasElement);
    const names = () => within(companion.getByTestId('brain.insights.names'));
    await waitFor(() => expect(names().getByText('Priya')).toBeVisible(), RUN);
    await expect(names().queryByText('Halden Labs')).toBeNull();
    await expect(companion.queryAllByTestId('fact-viewer-group')).toHaveLength(0);

    await start(toggle, companion);
    await companion.findByText('annual billing', undefined, RUN);
    await expect(names().getByText('Halden Labs')).toBeVisible();

    await userEvent.click(names().getByText('Halden Labs'));
    await waitFor(() => expect(companion.queryByText('annual billing')).toBeNull(), RUN);
    await userEvent.click(names().getByText('Halden Labs'));
    await companion.findByText('annual billing', undefined, RUN);

    // A fact selects its words in the text, whose bold is not in the quote.
    await userEvent.click(companion.getByText('40 TB of storage'));
    await waitFor(() => expect(canvasElement.querySelector('.cm-selectionBackground')).not.toBeNull(), RUN);
  },
};

/**
 * A paragraph written after the start is read too, and its facts leave with it. Apart from `TestDocument`, since the
 * pause before what was written is read takes a third of a test's time.
 */
export const TestWriting: Story = {
  ...Document,
  play: async ({ canvasElement }) => {
    const { toggle, companion, editor } = await open(canvasElement);
    await start(toggle, companion);
    await companion.findByText('annual billing', undefined, RUN);

    editor.focus();
    const lastLine = () => [...editor.querySelectorAll('.cm-line')].filter(({ textContent }) => textContent).at(-1);
    // By selection, as `userEvent` has no arrow keys in an editable element.
    document.getSelection()?.selectAllChildren(lastLine() ?? editor);
    document.getSelection()?.collapseToEnd();
    // Pasted, as each key redraws the editor, which on a slow machine takes longer than the pause.
    await userEvent.keyboard('{Enter}{Enter}');
    await userEvent.paste('Mei owns the search page.');
    await companion.findByText('the search page', undefined, PAUSE);
    document.getSelection()?.selectAllChildren(lastLine() ?? editor);
    await userEvent.keyboard('{Backspace}');
    await waitFor(() => expect(companion.queryByText('the search page')).toBeNull(), RUN);
    await expect(companion.getByText('annual billing')).toBeVisible();
  },
};

/** An outline is read item by item, and its facts are headed by the items above. */
export const TestOutline: Story = {
  ...OutlineItems,
  play: async ({ canvasElement }) => {
    const { toggle, companion } = await open(canvasElement);
    await start(toggle, companion);
    await companion.findByText('the billing page', undefined, RUN);
    await companion.findByText('40 TB of storage', undefined, RUN);
    await expect(companion.getAllByText('Northpine rollout').length).toBeGreaterThan(0);
  },
};
