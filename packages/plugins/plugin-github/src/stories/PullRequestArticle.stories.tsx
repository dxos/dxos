//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import React, { useEffect, useMemo } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Service from '@dxos/compute/Service';
import { type Database, DXN, Obj, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { useViewStateActions } from '@dxos/react-ui-attention';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { PullRequest, Task } from '@dxos/types';
import { findDiffLine } from '@dxos/ui-editor';

import { translations } from '#translations';
import { GitHubOperation, Walkthrough } from '#types';

import { PullRequestArticle } from '../containers/PullRequestArticle/PullRequestArticle.tsx';
import {
  APPROVAL_FIXTURES,
  FIXTURE_HEAD,
  FIXTURE_UPDATED_AT,
  PULL_REQUEST_13348_BODY,
  PULL_REQUEST_13348_RUNS,
} from '../testing/index.ts';
import PULL_REQUEST_13363_PATCH from '../testing/pull-request-13363.patch?raw';
import * as PullRequestTarget from '../types/PullRequestTarget.ts';

type Scenario = {
  state: PullRequest.State;
  ci: 'success' | 'failure';
  approval: keyof typeof APPROVAL_FIXTURES;
};

const DEFAULT_SCENARIO: Scenario = { state: 'open', ci: 'success', approval: 'none' };

/** Pull request number → where the fixture says it stands, since the handlers are shared by every story. */
const SCENARIOS = new Map<number, Scenario>([
  [1, { state: 'open', ci: 'success', approval: 'approved' }],
  [2, { state: 'open', ci: 'success', approval: 'outdated' }],
  [3, { state: 'open', ci: 'success', approval: 'changesRequested' }],
  [4, { state: 'open', ci: 'failure', approval: 'approved' }],
  [5, { state: 'merged', ci: 'success', approval: 'approved' }],
]);

/** The commit the {@link PushedWhileReading} story's diff was read at, which its head has left behind. */
const DIFF_COMMIT = 'c'.repeat(40);

const PUSHED_WHILE_READING = 6;
const READ_FAILS_AFTER_APPROVAL = 7;
const SLOW_FIRST_READ = 8;
const STORED_ONLY = 9;
const CHANGED_WHILE_OPEN = 10;
const HEAD_DISPUTED = 11;
const WALKTHROUGH_OF_OLDER_COMMIT = 12;
const PUSHED_REVIEWS_UNREAD = 13;

/** The commit the {@link WalkthroughOfOlderCommit} story's walkthrough narrates. */
const WALKTHROUGH_COMMIT = 'd'.repeat(40);

/** Stores another head for {@link HEAD_DISPUTED} without a newer time, which GitHub counts in seconds. */
let storeHead: (() => void) | undefined;

/** When GitHub last changed {@link CHANGED_WHILE_OPEN}, after the page first read it. */
const CHANGED_AT = '2026-12-27T21:00:00Z';

/** Stores the newer change of {@link CHANGED_WHILE_OPEN} in the pull request on screen, as the poll does. */
let storeChange: (() => void) | undefined;

/** Lets the reads the {@link SlowFirstRead} story holds back answer. */
const heldReads: (() => void)[] = [];

/** Called as a held read answers. */
const answered = fn();

/** Called for each read of {@link HEAD_DISPUTED} after another head was stored. */
const reread = fn();

/** Receives the commit of each approval a story submits. */
const submitted = fn<(commit: string | undefined) => void>();

/** What GitHub answers for a scenario. */
const status = ({ ci, approval: scenario, state }: Scenario) => {
  const total = PULL_REQUEST_13348_RUNS.length;
  const { verdicts } = APPROVAL_FIXTURES[scenario];
  const approval = PullRequest.getApproval({ headSha: FIXTURE_HEAD, reviews: APPROVAL_FIXTURES[scenario] });
  return {
    state,
    title: 'plugin-preview: open a card for a link no resolver can preview',
    body: PULL_REQUEST_13348_BODY,
    commit: FIXTURE_HEAD,
    ci,
    checks: { total, passed: ci === 'failure' ? total - 1 : total, failed: ci === 'failure' ? 1 : 0, pending: 0 },
    runs: PULL_REQUEST_13348_RUNS,
    review: approval?.state ?? ('none' as const),
    approvals: verdicts.filter(({ state }) => state === 'approved').length,
    approval,
    reviewed: true,
    updatedAt: FIXTURE_UPDATED_AT,
  };
};

/** Answers the article's GitHub reads from fixtures, so the story needs no connection or network. */
const handlers = OperationHandlerSet.make(
  Operation.withHandler(GitHubOperation.GetPullRequestStatus, ({ pullRequest }) => {
    if (pullRequest.target?.number === SLOW_FIRST_READ) {
      // What GitHub said before the approval and what it says after a push that followed it.
      return submitted.mock.calls.length > 0
        ? Effect.succeed(status({ ...DEFAULT_SCENARIO, approval: 'outdated' }))
        : Effect.promise(() => new Promise<void>((resolve) => heldReads.push(resolve))).pipe(
            Effect.map(() => {
              answered();
              return status({ ...DEFAULT_SCENARIO, approval: 'approved' });
            }),
          );
    }
    const { number } = pullRequest.target ?? {};
    if (number === STORED_ONLY || (number === READ_FAILS_AFTER_APPROVAL && submitted.mock.calls.length > 0)) {
      return Effect.die(new Error('GitHub cannot be reached.'));
    }
    // Reads fail once the heads differ, so what the page shows is not what a later read said.
    if (number === HEAD_DISPUTED) {
      return pullRequest.target?.headSha === FIXTURE_HEAD
        ? Effect.succeed(status({ ...DEFAULT_SCENARIO, approval: 'approved' }))
        : Effect.sync(() => reread()).pipe(Effect.andThen(Effect.die(new Error('GitHub cannot be reached.'))));
    }
    if (number === PUSHED_REVIEWS_UNREAD) {
      return Effect.succeed({
        ...status(DEFAULT_SCENARIO),
        commit: DIFF_COMMIT,
        approval: undefined,
        reviewed: false,
        updatedAt: CHANGED_AT,
      });
    }
    if (number === CHANGED_WHILE_OPEN) {
      return Effect.succeed(
        pullRequest.target?.updatedAt === CHANGED_AT
          ? { ...status({ ...DEFAULT_SCENARIO, approval: 'changesRequested' }), updatedAt: CHANGED_AT }
          : status({ ...DEFAULT_SCENARIO, approval: 'approved' }),
      );
    }
    return Effect.succeed(status(SCENARIOS.get(pullRequest.target?.number ?? 0) ?? DEFAULT_SCENARIO));
  }),
  Operation.withHandler(GitHubOperation.SyncPullRequest, () => Effect.succeed({ updated: [] })),
  Operation.withHandler(GitHubOperation.GetPullRequestDiff, ({ pullRequest }) =>
    Effect.succeed({
      diff: PULL_REQUEST_13363_PATCH,
      ...(pullRequest.target?.number === PUSHED_WHILE_READING ? { commit: DIFF_COMMIT } : {}),
    }),
  ),
  Operation.withHandler(GitHubOperation.SubmitPullRequestApproval, ({ commit }) =>
    Effect.sync(() => {
      submitted(commit);
      return { reviewId: 1, commented: false };
    }),
  ),
  Operation.withHandler(LayoutOperation.AddToast, () => Effect.void),
);

// The GitHub operations declare `CredentialsService`, so the invoker resolves one before the fixture
// handlers above run; none of them reads it. providers are snapshotted at boot, so this rides Startup.
const StoryCredentialsPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.githubStoryCredentials'), name: 'GitHub Story Credentials' }),
).pipe(
  Plugin.addModule({
    id: 'credentials',
    activatesOn: ActivationEvents.Startup,
    provides: [Capabilities.ServiceProvider],
    activate: () =>
      Effect.succeed([
        Capability.contribute(
          Capabilities.ServiceProvider,
          Service.provide(Credential.CredentialsService, {
            lifecycle: 'application',
            make: () =>
              Layer.succeed(Credential.CredentialsService, {
                queryCredentials: async () => [],
                getCredential: async () => {
                  throw new Error('The story has no credentials.');
                },
              }),
          }),
        ),
      ]),
  }),
  Plugin.make,
);

// Built inside the render function so each mount gets its own object.
type StoryArgs = {
  target?: PullRequestTarget.PullRequestTarget;
  /** Picks the fixture's scenario. */
  number?: number;
  /** Holds the pull request, for a story that needs what is stored about it. */
  db?: Database.Database;
};

const DefaultStory = ({ target, number = 13348, db }: StoryArgs) => {
  const pullRequest = useMemo(() => {
    const pullRequest = PullRequest.make({
      owner: 'dxos',
      repo: 'dxos',
      number,
      title: 'plugin-preview: open a card for a link no resolver can preview',
      url: `https://github.com/dxos/dxos/pull/${number}`,
      state: 'open',
      baseBranch: 'main',
      headBranch: 'dm/wonderful-thompson-njcels',
      ...(number === STORED_ONLY || number === PUSHED_REVIEWS_UNREAD
        ? { headSha: FIXTURE_HEAD, updatedAt: FIXTURE_UPDATED_AT, reviews: APPROVAL_FIXTURES.approved }
        : {}),
      ...(number === HEAD_DISPUTED || number === SLOW_FIRST_READ
        ? { headSha: FIXTURE_HEAD, updatedAt: FIXTURE_UPDATED_AT }
        : {}),
    });
    if (db) {
      db.add(pullRequest);
      db.add(
        Walkthrough.make({
          pullRequest: Ref.make(pullRequest),
          body: '# What changed\n\nA card opens for every link.',
          commit: WALKTHROUGH_COMMIT,
        }),
      );
    }
    return pullRequest;
  }, [number, db]);
  useEffect(() => {
    storeChange = () =>
      Obj.update(pullRequest, (pullRequest) => {
        pullRequest.updatedAt = CHANGED_AT;
      });
    storeHead = () =>
      Obj.update(pullRequest, (pullRequest) => {
        pullRequest.headSha = DIFF_COMMIT;
      });
  }, [pullRequest]);
  const { set } = useViewStateActions(PullRequestTarget.aspect, pullRequest.id);
  useEffect(() => {
    if (target) {
      set(target);
    }
  }, [set, target]);
  return <PullRequestArticle role='article' attendableId='story' subject={pullRequest} />;
};

const meta = {
  title: 'plugins/plugin-github/stories/PullRequestArticle',
  render: (args, { loaded }) => <DefaultStory {...args} db={loaded.db} />,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      capabilities: [
        Capability.contribute(AppCapabilities.Translations, translations),
        Capability.contribute(Capabilities.OperationHandler, handlers),
      ],
      plugins: [...CorePlugins.make(), StoryCredentialsPlugin()],
    }),
  ],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The description reads at document width, inside the article's themed scroll area. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = await canvas.findByTestId('pull-request.body', {}, { timeout: 10_000 });
    await expect(body.closest('[data-scope="panel"][data-width="document"]')).not.toBeNull();
    await expect(body.closest('.dx-scroll-viewport')).not.toBeNull();
  },
};

/** dxos/dxos#13363, one file at a time: only CodeMirror's themed scroller scrolls, never its host. */
export const Files: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('pull-request.tab.files', {}, { timeout: 10_000 }));
    const files = await canvas.findByTestId('pull-request.files', {}, { timeout: 10_000 });
    await waitFor(() => expect(files.querySelector('.cm-editor')).not.toBeNull(), { timeout: 10_000 });
    const host = files.querySelector('.cm-editor')?.parentElement;
    await expect(host && getComputedStyle(host).overflowY).toBe('hidden');
  },
};

/** A link to a line of a file opens on the Files tab, at that file and line; coming back to the file does not. */
export const LinkedLine: Story = {
  args: {
    target: {
      files: true,
      fileHash: '0d892251b5ba7d1083239ca1ae0cb7281d2b8f15d4cc4cdc8730ad61e09cae76',
      line: { side: 'after', line: 211 },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const files = await canvas.findByTestId('pull-request.files', {}, { timeout: 10_000 });
    await waitFor(
      async () => {
        const line = findDiffLine(files, { side: 'after', line: 211 });
        await expect(line?.textContent).toContain('opts?.activity');
        const viewport = line?.closest('.cm-scroller')?.getBoundingClientRect();
        const bounds = line?.getBoundingClientRect();
        await expect(viewport && bounds && bounds.top >= viewport.top && bounds.bottom <= viewport.bottom).toBe(true);
      },
      { timeout: 10_000 },
    );

    await userEvent.click(canvas.getByTestId('pull-request.toolbar.next-file'));
    await waitFor(() => expect(files.textContent).not.toContain('opts?.activity'), { timeout: 10_000 });
    await userEvent.click(canvas.getByTestId('pull-request.toolbar.previous-file'));
    await waitFor(() => expect(files.querySelector('.cm-diff-line')).not.toBeNull(), { timeout: 10_000 });
    await expect(files.querySelector('.cm-scroller')?.scrollTop).toBe(0);
  },
};

/** The header names the pull request by its number, beside the title and linked to its page on GitHub. */
export const LinkedNumber: Story = {
  play: async ({ canvasElement }) => {
    const number = await within(canvasElement).findByTestId('pull-request.status.number', {}, { timeout: 10_000 });
    await expect(number.textContent).toBe('#13348');
    await expect(number.getAttribute('href')).toBe('https://github.com/dxos/dxos/pull/13348');
  },
};

/** Waits for the approval tag, then checks what it says and whether the button to approve is offered. */
const expectApproval = async (canvasElement: HTMLElement, state: string, { canApprove }: { canApprove: boolean }) => {
  const canvas = within(canvasElement);
  const tag = await canvas.findByTestId('pull-request.approval', {}, { timeout: 10_000 });
  await expect(tag.dataset.approval).toBe(state);
  await expect(tag.getAttribute('aria-label')).toContain(state === 'changes_requested' ? 'wittjosiah' : 'dmaretskyi');
  await waitFor(() => expect(canvas.queryByTestId('pull-request.toolbar.approve') !== null).toBe(canApprove));
};

/** Once the head commit is approved nothing is left to approve, so the button is gone. */
export const Approved: Story = {
  args: { number: 1 },
  play: ({ canvasElement }) => expectApproval(canvasElement, 'approved', { canApprove: false }),
};

/** Commits came after the approval: it still shows, says so, and the button is back. */
export const ApprovedOutdated: Story = {
  args: { number: 2 },
  play: ({ canvasElement }) => expectApproval(canvasElement, 'outdated', { canApprove: true }),
};

/** One person's request for changes outweighs another's approval. */
export const ChangesRequested: Story = {
  args: { number: 3 },
  play: ({ canvasElement }) => expectApproval(canvasElement, 'changes_requested', { canApprove: true }),
};

/** An approval does not hide failing checks. */
export const ApprovedFailingChecks: Story = {
  args: { number: 4 },
  play: async ({ canvasElement }) => {
    await expectApproval(canvasElement, 'approved', { canApprove: false });
    await expect(within(canvasElement).getByTestId('pull-request.status.ci').textContent).toContain('CI failing');
  },
};

/** Nor does it hide that the pull request is merged. */
export const ApprovedMerged: Story = {
  args: { number: 5 },
  play: async ({ canvasElement }) => {
    await expectApproval(canvasElement, 'approved', { canApprove: false });
    await expect(within(canvasElement).getByTestId('pull-request.status.state').textContent).toBe('Merged');
  },
};

/** A push came after the files were opened: approving approves the commit whose diff is on screen. */
export const PushedWhileReading: Story = {
  args: { number: PUSHED_WHILE_READING },
  play: async ({ canvasElement }) => {
    submitted.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('pull-request.tab.files', {}, { timeout: 10_000 }));
    const files = await canvas.findByTestId('pull-request.files', {}, { timeout: 10_000 });
    await waitFor(() => expect(files.querySelector('.cm-editor')).not.toBeNull(), { timeout: 10_000 });
    await userEvent.click(canvas.getByTestId('pull-request.toolbar.approve'));
    await waitFor(() => expect(submitted).toHaveBeenCalledWith(DIFF_COMMIT));
  },
};

/** Nobody can tell which commit the files on screen are of, so there is nothing to approve, on the overview neither. */
export const FilesOfUnknownCommit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('pull-request.body', {}, { timeout: 10_000 });
    await waitFor(() => expect(canvas.getByTestId('pull-request.toolbar.approve')).toBeEnabled());
    await userEvent.click(canvas.getByTestId('pull-request.tab.files'));
    const files = await canvas.findByTestId('pull-request.files', {}, { timeout: 10_000 });
    await waitFor(() => expect(files.querySelector('.cm-editor')).not.toBeNull(), { timeout: 10_000 });
    await expect(canvas.getByTestId('pull-request.toolbar.approve')).toBeDisabled();
    await userEvent.click(canvas.getByTestId('pull-request.tab.overview'));
    await canvas.findByTestId('pull-request.body');
    await expect(canvas.getByTestId('pull-request.toolbar.approve')).toBeDisabled();
  },
};

/** Approving from a walkthrough, or from the overview after it, approves the commit the walkthrough narrates. */
export const WalkthroughOfOlderCommit: Story = {
  args: { number: WALKTHROUGH_OF_OLDER_COMMIT },
  loaders: [
    async () => {
      const builder = await new EchoTestBuilder().open();
      return builder.createDatabase({ types: [PullRequest.PullRequest, Task.Task, Walkthrough.Walkthrough] });
    },
  ],
  play: async ({ canvasElement }) => {
    submitted.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('pull-request.tab.walkthrough', {}, { timeout: 10_000 }));
    await canvas.findByText('A card opens for every link.', {}, { timeout: 10_000 });
    await userEvent.click(canvas.getByTestId('pull-request.toolbar.approve'));
    await waitFor(() => expect(submitted.mock.calls).toEqual([[WALKTHROUGH_COMMIT]]));

    await userEvent.click(canvas.getByTestId('pull-request.tab.overview'));
    await canvas.findByTestId('pull-request.body');
    await waitFor(() => expect(canvas.getByTestId('pull-request.toolbar.approve')).toBeEnabled());
    await userEvent.click(canvas.getByTestId('pull-request.toolbar.approve'));
    await waitFor(() => expect(submitted.mock.calls).toEqual([[WALKTHROUGH_COMMIT], [WALKTHROUGH_COMMIT]]));
  },
};

/** An approval sent from here is not shown as one while GitHub cannot be read back. */
export const ApprovedUnread: Story = {
  args: { number: READ_FAILS_AFTER_APPROVAL },
  play: async ({ canvasElement }) => {
    submitted.mockClear();
    const approve = await within(canvasElement).findByTestId('pull-request.toolbar.approve', {}, { timeout: 10_000 });
    // The page approves the commit it has read, so the read has to be there.
    await within(canvasElement).findByTestId('pull-request.body', {}, { timeout: 10_000 });
    await userEvent.click(approve);
    await waitFor(() => expect(submitted).toHaveBeenCalled());
    await waitFor(() => expect(within(canvasElement).getByTestId('pull-request.toolbar.approve')).toBeEnabled());
    await expect(within(canvasElement).queryByTestId('pull-request.approval')).toBeNull();
  },
};

/** An approval that was stored shows while GitHub cannot be read. */
export const StoredOnly: Story = {
  args: { number: STORED_ONLY },
  play: ({ canvasElement }) => expectApproval(canvasElement, 'approved', { canApprove: false }),
};

/** The read brings a pushed commit but no reviews: the stored approval is of the commit before it. */
export const PushedReviewsUnread: Story = {
  args: { number: PUSHED_REVIEWS_UNREAD },
  play: async ({ canvasElement }) => {
    // The stored approval shows until the read answers.
    const ci = await within(canvasElement).findByTestId('pull-request.status.ci', {}, { timeout: 10_000 });
    await waitFor(() => expect(ci.textContent).toContain('CI passing'), { timeout: 10_000 });
    await expectApproval(canvasElement, 'outdated', { canApprove: true });
  },
};

/** The poll stores a newer change than the page has read, so the page reads again and its approval goes. */
export const ChangedWhileOpen: Story = {
  args: { number: CHANGED_WHILE_OPEN },
  play: async ({ canvasElement }) => {
    await expectApproval(canvasElement, 'approved', { canApprove: false });
    storeChange?.();
    await waitFor(() =>
      expect(within(canvasElement).getByTestId('pull-request.approval').dataset.approval).toBe('changes_requested'),
    );
  },
};

/** Another head is stored with the time of the one that was read: neither is newer, so the page reads again. */
export const HeadDisputed: Story = {
  args: { number: HEAD_DISPUTED },
  play: async ({ canvasElement }) => {
    reread.mockClear();
    await expectApproval(canvasElement, 'approved', { canApprove: false });
    storeHead?.();
    await waitFor(() => expect(within(canvasElement).queryByTestId('pull-request.approval')).toBeNull());
    await expect(within(canvasElement).getByTestId('pull-request.toolbar.approve')).toBeInTheDocument();
    await waitFor(() => expect(reread).toHaveBeenCalled());
  },
};

/** A read that began before an approval was sent and answers after a later one changes nothing. */
export const SlowFirstRead: Story = {
  args: { number: SLOW_FIRST_READ },
  play: async ({ canvasElement }) => {
    submitted.mockClear();
    answered.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('pull-request.toolbar.approve', {}, { timeout: 10_000 }));
    await expectApproval(canvasElement, 'outdated', { canApprove: true });
    heldReads.splice(0).forEach((release) => release());
    await waitFor(() => expect(answered).toHaveBeenCalled());
    // Long enough for the late answer to render, were it taken.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await expectApproval(canvasElement, 'outdated', { canApprove: true });
  },
};
