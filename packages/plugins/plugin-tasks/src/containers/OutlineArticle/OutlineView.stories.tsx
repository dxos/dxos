//
// Copyright 2026 DXOS.org
//

import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback, useMemo } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import { type Database, Filter, Obj, Query, Tag, View } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import { translations as spaceTranslations } from '@dxos/plugin-space/translations';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as queryTranslations } from '@dxos/react-ui-query/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { Loading, withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { Outline, Person, Task } from '@dxos/types';
import { objectLinkText } from '@dxos/ui-editor';

import { translations } from '#translations';

import { OutlineArticle } from './OutlineArticle.tsx';

const TAG = 'launch';
const VIEW = 'Launch tasks';
const TAGGED = 'Review pricing page';
const UNTAGGED = 'Renew the office lease';
const CONVERTED = 'Everything open';

/** An outline with a view of every task tagged `launch`, among rows of its own. */
const seed = (db: Database.Database) => {
  const tag = db.add(Tag.make({ label: TAG, hue: 'indigo' }));
  for (const task of [
    Task.make({ title: TAGGED, status: 'started' }),
    Task.make({ title: 'Draft the announcement', status: 'todo' }),
    Task.make({ title: 'Collect competitor quotes', status: 'done' }),
  ]) {
    Obj.update(db.add(task), (task) => Obj.addTag(task, tag));
  }
  db.add(Task.make({ title: UNTAGGED, status: 'todo' }));

  const view = db.add(
    View.make({
      query: {
        ast: Query.select(Filter.and(Filter.type(Task.Task), Filter.tag(Obj.getURI(tag).toString()))).ast,
      },
    }),
  );
  const outline = db.add(
    Outline.make({
      name: 'Launch plan',
      content: [
        '- [ ] Agree the launch date',
        `- ${objectLinkText(VIEW, Obj.getURI(view).toString())}`,
        `- [ ] ${CONVERTED}`,
        '- [ ] Write the retro',
      ].join('\n'),
    }),
  );
  Obj.setParent(view, outline);
};

const DefaultStory = () => {
  const [space] = useSpaces();
  const [outline] = useQuery(space?.db, Filter.type(Outline.Outline));
  const [tag] = useQuery(space?.db, Filter.type(Tag.Tag));
  const tasks = useQuery(space?.db, Filter.type(Task.Task));
  const untagged = useMemo(() => tasks.find(({ title }) => title === UNTAGGED), [tasks]);
  const handleTag = useCallback(() => {
    if (untagged && tag) {
      Obj.update(untagged, (untagged) => Obj.addTag(untagged, tag));
    }
  }, [untagged, tag]);

  if (!outline) {
    return <Loading data={{ space: !!space, outline: !!outline }} />;
  }

  return (
    <Layout.Flex column classNames='dx-expand'>
      <Layout.Flex classNames='p-2'>
        <Button.Root label={`Tag “${UNTAGGED}” as ${TAG}`} onClick={handleTag} />
      </Layout.Flex>
      <OutlineArticle role='article' subject={outline} attendableId='story' />
    </Layout.Flex>
  );
};

const meta = {
  title: 'plugins/plugin-tasks/containers/OutlineView',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [Text.Text, Outline.Outline, Person.Person, Tag.Tag, Task.Task, View.View],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
              const [space] = client.spaces.get();
              yield* Effect.promise(() => space.waitUntilReady());
              seed(space.db);
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
            }),
        }),
        PreviewPlugin.make(),
        SpacePlugin.make({}),
        StorybookPlugin.make({}),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...formTranslations, ...queryTranslations, ...spaceTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * A view as a node: its children are its live results, which nobody edits. Click the node to choose what it lists,
 * or "Convert to view" in a row's menu to make another.
 */
export const Default: Story = {};

const getView = (canvasElement: HTMLElement): EditorView => {
  const content = canvasElement.querySelector<HTMLElement>('.cm-content');
  const view = content && EditorView.findFromDOM(content);
  invariant(view, 'Missing editor.');
  return view;
};

const results = (canvasElement: HTMLElement): string[] =>
  within(within(canvasElement).getAllByRole('list', { name: 'Results' })[0])
    .getAllByRole('listitem')
    .map((row) => row.textContent ?? '');

/** The results follow the space without touching the document, and the node's own form changes what it lists. */
export const Test: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: new RegExp(TAGGED) }, { timeout: 20_000 });
    await waitFor(() => expect(results(canvasElement)).toHaveLength(3));
    await expect(results(canvasElement)).not.toContain(UNTAGGED);

    // A task that gains the tag joins the results; the document does not change.
    const before = getView(canvasElement).state.doc.toString();
    await userEvent.click(canvas.getByRole('button', { name: /^Tag / }));
    await waitFor(() => expect(results(canvasElement)).toContain(UNTAGGED), { timeout: 10_000 });
    await expect(getView(canvasElement).state.doc.toString()).toBe(before);

    // The next row cannot become a child of the view.
    const editor = getView(canvasElement);
    editor.focus();
    editor.dispatch({ selection: EditorSelection.cursor(before.indexOf(CONVERTED)) });
    await userEvent.keyboard('{Tab}');
    await expect(editor.state.doc.toString()).toBe(before);

    // Clicking the node opens what it lists; clearing nothing, the reader comes back to the same results.
    await userEvent.click(canvas.getByRole('button', { name: new RegExp(VIEW) }));
    await expect(
      await canvas.findByText(TAG, { selector: '[data-part="value-text"]' }, { timeout: 10_000 }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Back to outline' }));
    await waitFor(() => expect(results(canvasElement)).toHaveLength(4), { timeout: 10_000 });
  },
};

/** Hovering the node shows the view's editor in a card named after the node, and a change there changes the results. */
export const TestCard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: new RegExp(TAGGED) }, { timeout: 20_000 });
    await waitFor(() => expect(results(canvasElement)).toHaveLength(3));
    // Found only now, as the node is drawn again when what it links to loads.
    await userEvent.hover(canvas.getByRole('button', { name: new RegExp(VIEW) }));

    const card = within(await screen.findByRole('dialog', undefined, { timeout: 10_000 }));
    await card.findByText(VIEW);
    // The pickers are drawn again as the types and tags load, which drops a click that comes too early.
    await waitFor(
      async () => {
        const picker = card.getAllByRole('combobox').find(({ textContent }) => textContent?.includes(TAG));
        invariant(picker, 'Missing tag picker.');
        if (picker.getAttribute('aria-expanded') !== 'true') {
          await userEvent.click(picker);
        }
        return expect(picker).toHaveAttribute('aria-expanded', 'true');
      },
      { timeout: 10_000, interval: 500 },
    );
    await userEvent.click(await screen.findByRole('option', { name: 'None' }));
    await waitFor(() => expect(results(canvasElement)).toHaveLength(4), { timeout: 10_000 });
  },
};

/** The row's menu turns an item into a view of every task. */
export const TestConvert: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: new RegExp(TAGGED) }, { timeout: 20_000 });
    const editor = getView(canvasElement);
    editor.focus();
    editor.dispatch({ selection: EditorSelection.cursor(editor.state.doc.toString().indexOf(CONVERTED)) });

    const trigger = await waitFor(() => {
      const element = canvasElement.querySelector<HTMLElement>('.cm-outliner-menu');
      invariant(element && element.style.display !== 'none', 'Missing row menu.');
      return element;
    });
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByText('Convert to view'));

    await canvas.findByRole('button', { name: new RegExp(CONVERTED) }, { timeout: 10_000 });
    await waitFor(() => expect(canvas.getAllByRole('list', { name: 'Results' })).toHaveLength(2));
    await waitFor(() =>
      expect(within(canvas.getAllByRole('list', { name: 'Results' })[1]).getAllByRole('listitem')).toHaveLength(4),
    );
  },
};
