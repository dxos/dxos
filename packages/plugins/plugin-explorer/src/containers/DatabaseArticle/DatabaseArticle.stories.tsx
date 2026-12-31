//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useEffect, useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { invariant } from '@dxos/invariant';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading } from '@dxos/react-ui/testing';

import { useExplorerViewState } from '#hooks';
import { translations } from '#translations';

import { makeBrowserCompanions } from '../../capabilities/app-graph-builder.ts';
import { DATABASE_COMPANION, SCHEMA_COMPANION } from '../../constants.ts';
import { CompanionPlank, PlankProviders, withExplorerSpace } from '../../testing/index.ts';
import { type ExplorerArticleView } from '../ExplorerArticle/ExplorerArticle.tsx';
import { DatabaseArticle } from './DatabaseArticle.tsx';

type StoryArgs = {
  /** The view the viewer left the article on; the article's own first view when unset. */
  view?: ExplorerArticleView;
};

/** Puts the article on a view, as the viewer would have before it was opened. */
const InitialView = ({ id, view }: { id: string; view: ExplorerArticleView }) => {
  const [, updateView] = useExplorerViewState(id);
  useEffect(() => updateView((state) => ({ ...state, view })), [id, view]);
  return null;
};

/** The objects of a space with the companions the plugin gives its node. */
const DefaultStory = ({ view }: StoryArgs) => {
  const [space] = useSpaces();
  const companions = useMemo(() => makeBrowserCompanions(space, { omit: [DATABASE_COMPANION] }), [space]);
  if (!space) {
    return <Loading data={{ space: !!space }} />;
  }

  return (
    <PlankProviders>
      {view && <InitialView id={space.id} view={view} />}
      <CompanionPlank attendableId={space.id} companions={companions} initial={SCHEMA_COMPANION}>
        <DatabaseArticle role={AppSurface.Article.role} attendableId={space.id} db={space.db} />
      </CompanionPlank>
    </PlankProviders>
  );
};

const meta: Meta<StoryArgs> = {
  title: 'plugins/plugin-explorer/containers/DatabaseArticle',
  render: DefaultStory,
  decorators: withExplorerSpace(),
  parameters: {
    layout: 'fullscreen',
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** How long the story's identity, space and objects may take to be there. */
const LOAD = { timeout: 20_000 };

/** Keeps a story that is only a test out of the sidebar. */
const TEST_ONLY = ['!dev'];

/** The article as it opens, which is on the browser. */
export const Default: Story = {};

/** The article opens on the browser, and the schema beside it is on the type the browser lists. */
export const Browser: Story = {
  tags: TEST_ONLY,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pane = within(await canvas.findByTestId('deck.companion', undefined, LOAD));
    await canvas.findByTestId('object-browser', undefined, LOAD);
    // Beside the database there is no second browser.
    await expect(pane.queryByTestId(`deck.companion.tab.${DATABASE_COMPANION}`)).toBeNull();
    const type = await pane.findByTestId('explorer.schema-companion.type', undefined, LOAD);
    await waitFor(() => expect(pane.getAllByTestId('schema-browser.entity').length).toBeGreaterThan(1), LOAD);

    // A type beside the one in the middle that is clicked is the one in the middle, and the one the article lists.
    const before = type.textContent;
    const other = pane.getAllByTestId('schema-browser.typename').find((name) => name.textContent !== before);
    invariant(other, 'no type beside the one in the middle');
    await userEvent.click(other);
    await waitFor(() => expect(type.textContent).not.toBe(before), LOAD);
    await waitFor(
      () => expect(canvas.getAllByTestId('object-browser.type')[0].textContent).toBe(type.textContent),
      LOAD,
    );
  },
};

/** The schema beside the database is joined by relations, or by operations once its toggle is pressed. */
export const Layers: Story = {
  tags: TEST_ONLY,
  play: async ({ canvasElement }) => {
    const pane = within(await within(canvasElement).findByTestId('deck.companion', undefined, LOAD));
    const kinetic = await pane.findByTestId('explorer.layer.kinetic', undefined, LOAD);
    await waitFor(() => expect(pane.getByTestId('explorer.schema-companion.type')).toHaveTextContent('Person'), LOAD);
    // The picker shows the icon of the type, as the browser's does.
    await expect(pane.getByTestId('explorer.schema-companion.type').querySelector('svg')).not.toBeNull();
    await expect(pane.queryAllByText('Find people')).toHaveLength(0);
    await userEvent.click(kinetic);
    await waitFor(() => expect(pane.getAllByText('Find people').length).toBeGreaterThan(0), LOAD);
    await expect(kinetic).toHaveAttribute('aria-checked', 'true');
  },
};

export const Navigator: Story = {
  args: { view: 'navigator' },
};
