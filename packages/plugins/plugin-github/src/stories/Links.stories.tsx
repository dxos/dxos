//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo } from 'react';
import { expect, waitFor } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { ClientPlugin } from '@dxos/plugin-client/testing';
import * as PreviewCapabilities from '@dxos/plugin-preview/PreviewCapabilities';
import * as PreviewEvents from '@dxos/plugin-preview/PreviewEvents';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import {
  EditorPreviewProvider,
  type EditorPreviewProviderProps,
  useEditorPreview,
  useTextEditor,
} from '@dxos/react-ui-editor';
import { describePullRequest, describeUnknownPullRequest } from '@dxos/react-ui-task';
import * as Card from '@dxos/react-ui/Card';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Popover from '@dxos/react-ui/Popover';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import {
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
} from '@dxos/ui-editor';
import { trim } from '@dxos/util';

import * as GitHubPlugin from '#meta';

import { type PullRequestLinkWatcher, githubLinks } from '../extensions/index.ts';
import { APPROVAL_FIXTURES, FIXTURE_HEAD, FixtureLinkSourcePlugin } from '../testing/index.ts';

/** The popover's card is whatever `CardContent` surface the resolved object's type has — this plugin's, for a PR or issue. */
const PreviewCard = () => {
  const { target } = useEditorPreview('PreviewCard');
  if (!target?.object) {
    return null;
  }
  return (
    <Popover.Content
      classNames={[
        'origin-(--transform-origin)',
        'data-[state=open]:animate-popover-in',
        'data-[state=closed]:animate-popover-out',
      ]}
    >
      <Popover.Body>
        <Card.Root border={false} classNames='dx-card-popover'>
          <Card.Header>
            <Layout.Block>
              <Icon.Icon icon={Obj.getIcon(target.object)?.icon ?? 'ph--circle-dashed--regular'} />
            </Layout.Block>
            <Card.Title>{Obj.getLabel(target.object) ?? target.label}</Card.Title>
            <Popover.CloseTrigger asChild>
              <Card.Action system='close' />
            </Popover.CloseTrigger>
          </Card.Header>
          <Surface.Surface type={AppSurface.CardContent} data={{ subject: target.object }} limit={1} />
        </Card.Root>
      </Popover.Body>
    </Popover.Content>
  );
};

const REVIEWED = { headSha: FIXTURE_HEAD };
const UNANSWERED = { ...REVIEWED, reviews: APPROVAL_FIXTURES.none };

/** Pull request number → what the space stores of it; any other one is not stored, and claims no state. */
const STORED = new Map<number, Parameters<typeof describePullRequest>[0]>([
  [1, { state: 'open', ...UNANSWERED }],
  [2, { state: 'open', ...REVIEWED, reviews: APPROVAL_FIXTURES.approved }],
  [3, { state: 'open', ...REVIEWED, reviews: APPROVAL_FIXTURES.outdated }],
  [4, { state: 'open', ...REVIEWED, reviews: APPROVAL_FIXTURES.changesRequested }],
  [5, { state: 'merged', ...REVIEWED, reviews: APPROVAL_FIXTURES.approved }],
  [6, { state: 'draft', ...UNANSWERED }],
  [7, { state: 'closed', ...UNANSWERED }],
  [8, { state: 'open' }],
]);

const watchPullRequest: PullRequestLinkWatcher = ({ number }, onChange) => {
  const stored = STORED.get(number);
  onChange(stored ? describePullRequest(stored) : describeUnknownPullRequest());
  return () => {};
};

type StoryArgs = {
  text: string;
};

/**
 * The whole mechanism end to end: `githubLinks()` turns the URLs into anchor chips, the chips'
 * activation goes to the contributed `LinkResolver`s, and the resolved object's `CardContent`
 * surface renders the card.
 */
const DefaultStory = ({ text }: StoryArgs) => {
  const themeMode = UiHooks.useThemeMode();
  const resolvers = Hooks.useCapabilities(PreviewCapabilities.LinkResolver);
  const handleLookup = useCallback<NonNullable<EditorPreviewProviderProps['onLookup']>>(
    async (ref) => {
      for (const { match, resolve } of resolvers.flat()) {
        if (!match(ref.eid)) {
          continue;
        }
        const target = await EffectEx.runPromise(resolve(ref, {}));
        if (target) {
          return target;
        }
      }
      return undefined;
    },
    [resolvers],
  );
  const extensions = useMemo(
    () => [
      createThemeExtensions({ themeMode }),
      createBasicExtensions({ lineWrapping: true }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      githubLinks({ watchPullRequest }),
    ],
    [themeMode],
  );
  const { parentRef } = useTextEditor({ initialValue: text, extensions }, [extensions]);

  return (
    <EditorPreviewProvider onLookup={handleLookup}>
      <div ref={parentRef} className='dx-fill p-4 overflow-auto' />
      <PreviewCard />
    </EditorPreviewProvider>
  );
};

const meta = {
  title: 'plugins/plugin-github/stories/Links',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    // No PreviewPlugin: its popover module would answer the anchors too, through the deck's layout
    // operation, which has no handler here. The start event alone activates this plugin's resolver.
    withPluginManager({
      plugins: [...CorePlugins.make(), ClientPlugin.make({}), GitHubPlugin.make(), FixtureLinkSourcePlugin()],
      setupEvents: [PreviewEvents.Start],
    }),
  ],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    text: trim`
      # Repositories, pull requests and issues

      The drawer landed in [#13007](https://github.com/dxos/dxos/pull/13007), the Main port in
      [#13024](https://github.com/dxos/dxos/pull/13024) and [#13030](https://github.com/dxos/dxos/pull/13030).

      Issues too: [#1](https://github.com/dxos/dxos/issues/1), and [the repository](https://github.com/dxos/dxos)
      itself. A page below the repository is not an object: [the readme](https://github.com/dxos/dxos/blob/main/README.md).
    `,
  },
};

/** The pill's icon is the state; a second one after the number is the review, with who and when on hover. */
export const PullRequestStates: Story = {
  args: {
    text: [
      '# Pull request pills',
      ...[
        'Open',
        'Approved',
        'Approved, new commits since',
        'Changes requested',
        'Merged after approval',
        'Draft',
        'Closed',
        'Reviews not read yet',
      ].map((label, index) => `- ${label}: https://github.com/dxos/dxos/pull/${index + 1}`),
      '- Not read yet: https://github.com/dxos/dxos/pull/99',
    ].join('\n\n'),
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('dx-anchor')).toHaveLength(9), { timeout: 10_000 });
    const pills = [...canvasElement.querySelectorAll('dx-anchor')];
    await expect(pills.map((pill) => pill.querySelectorAll('dx-icon').length)).toEqual(Array(9).fill(2));
    // One digit each but the last, so nothing makes one of these pills wider than another.
    const widths = pills.slice(0, 8).map((pill) => pill.getBoundingClientRect().width);
    await expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.5);
    await expect(pills[4].querySelector('dx-icon')?.getAttribute('icon')).toBe('ph--git-merge--regular');
    await expect(pills[1].querySelector('dx-icon[title]')?.getAttribute('aria-label')).toMatch(/^Approved: dmaretskyi/);
  },
};
