//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Database, Filter, Obj, Ref } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as Binding from '@dxos/plugin-connector/Binding';
import { ProgressMeter } from '@dxos/react-ui-components';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Tabs from '@dxos/react-ui/Tabs';
import { PullRequest } from '@dxos/types';
import { type DiffLineTarget } from '@dxos/ui-editor';

import { GitHubOperation, Walkthrough } from '#types';

import {
  CommentBand,
  LineCommentPopover,
  type PullRequestDetailsValues,
  PullRequestFiles,
  PullRequestOverview,
  PullRequestStatus,
  WalkthroughPlaceholder,
  WalkthroughView,
} from '../../components/index.ts';
import {
  useFollowTarget,
  usePullRequestDiff,
  usePullRequestFiles,
  usePullRequestTarget,
  useSyncPullRequest,
} from '../../hooks/index.ts';
import { GitHubNamespace } from '../../namespace.ts';
import { githubWriteConnection } from '../../operations/pull-request.ts';
import { REFRESH_INTERVAL_MS } from '../../operations/refresh.ts';
import { pullRequestUrl } from '../../pull-request.ts';
import { newestWalkthrough } from '../../walkthrough/index.ts';
import { pullRequestFailureKey } from './failure.ts';

const ciLabel: Record<GitHubOperation.CiState, string> = {
  success: 'ci-status.success.label',
  failure: 'ci-status.failure.label',
  pending: 'ci-status.pending.label',
  none: 'ci-status.none.label',
};

type Status = {
  state: PullRequest.State;
  body?: string;
  ci: GitHubOperation.CiState;
  checks: GitHubOperation.CheckCounts;
  runs: readonly GitHubOperation.CheckRun[];
  approval?: PullRequest.Approval;
  /** Whether this read saw the reviews. */
  reviewed: boolean;
  headSha?: string;
  updatedAt?: string;
};

type Tab = 'overview' | 'walkthrough' | 'files';

const TABS: readonly Tab[] = ['overview', 'walkthrough', 'files'];

/** Whether `left` is at least as new as `right`; an unknown time is taken as the newer, live answer's. */
const isNewer = (left: string | undefined, right: string | undefined): boolean =>
  !left || !right || Date.parse(left) >= Date.parse(right);

/** Whether two answers name different heads at one time, so neither can be called the newer. */
const isDisputed = (left: Pick<Status, 'headSha' | 'updatedAt'>, right: Pick<Status, 'headSha' | 'updatedAt'>) =>
  left.headSha !== undefined &&
  right.headSha !== undefined &&
  left.headSha !== right.headSha &&
  left.updatedAt !== undefined &&
  right.updatedAt !== undefined &&
  Date.parse(left.updatedAt) === Date.parse(right.updatedAt);

export type PullRequestArticleProps = AppSurface.ObjectArticleProps<PullRequest.PullRequest>;

/**
 * A pull request read as a review: its number, state and CI outcome above whatever narration the
 * space holds, with approving and commenting one click away. Everything GitHub-side goes through
 * the space's GitHub connection.
 *
 * The pull request is the subject rather than the walkthrough because one exists before the other
 * does: a pull request just imported has no narration yet, and generating it is an action ON the
 * pull request, not a different object to open.
 */
export const PullRequestArticle = ({ role, attendableId, subject: pullRequest }: PullRequestArticleProps) => {
  const { t } = UiHooks.useTranslation(GitHubNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const [subject] = useObject(pullRequest);
  const db = Obj.getDatabase(pullRequest);
  const spaceId = db?.spaceId;

  const walkthroughs = useQuery(db, Filter.type(Walkthrough.Walkthrough, { pullRequest: Ref.make(pullRequest) }));
  const walkthrough = useMemo(() => newestWalkthrough(walkthroughs), [walkthroughs]);
  // Watched by key rather than tied to `generating`, so a run started elsewhere shows here too.
  const walkthroughProgress = ToolkitHooks.useProgressMonitor(
    GitHubOperation.createWalkthroughProgressKey(pullRequest),
  );
  // Present only when plugin-progress is loaded; it is what lets the meter cancel or dismiss a run.
  const progressRegistry = Hooks.useOptionalCapability(AppCapabilities.ProgressRegistry);

  const [status, setStatus] = useState<Status>();
  // The stored pull request moves on after the live read (a poll, an approval made here), so whichever is
  // newer counts. Reviews are compared with the head shown, so an approval of an older one reads as outdated.
  const live =
    status && isNewer(status.updatedAt, subject.updatedAt) && !isDisputed(status, subject) ? status : undefined;
  const { state } = live ?? subject;
  const commit = live?.headSha ?? subject.headSha;
  const approval = live?.reviewed
    ? live.approval
    : PullRequest.getApproval({ reviews: subject.reviews, headSha: commit });
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [composing, setComposing] = useState(false);
  const [comment, setComment] = useState('');
  // Set when the composer was opened from a diff line; the comment then goes on that line.
  const [lineTarget, setLineTarget] = useState<{ target: DiffLineTarget; commit: string }>();
  // The diff line's own button, which the composer is positioned at: the anchor is a DOM node
  // CodeMirror owns, so it is held in a ref rather than state and never re-renders the article.
  const lineAnchorRef = useRef<HTMLElement | null>(null);

  const openLineComment = useCallback((target: DiffLineTarget, anchor: HTMLElement, commit: string) => {
    lineAnchorRef.current = anchor;
    // The commit travels with the target: a regeneration or push between opening the composer and
    // posting would otherwise pair the NEW commit with line numbers read from the old diff, which
    // GitHub either rejects or anchors to the wrong line.
    setLineTarget({ target, commit });
    setComposing(true);
  }, []);

  const handleWalkthroughLineComment = useCallback(
    (target: DiffLineTarget, anchor: HTMLElement) => walkthrough && openLineComment(target, anchor, walkthrough.commit),
    [walkthrough, openLineComment],
  );

  /** The toolbar's composer is about the pull request, so it drops whatever line was targeted. */
  const handleToggleComposer = useCallback(() => {
    setLineTarget(undefined);
    lineAnchorRef.current = null;
    setComposing((value) => value === false || lineTarget !== undefined);
  }, [lineTarget]);

  const handleCloseComposer = useCallback(() => {
    setComposing(false);
    setLineTarget(undefined);
    lineAnchorRef.current = null;
  }, []);

  const pullRequestRef = useMemo(() => Ref.make(pullRequest), [pullRequest]);
  const reference = PullRequest.reference(pullRequest);

  // The diff is only read once the files tab is first opened: most visits never look at it.
  const diff = usePullRequestDiff(pullRequestRef, spaceId, tab === 'files');
  const files = usePullRequestFiles(diff.diff, `${GitHubNamespace.key}.reviewed.${reference}`);
  const { file, select, step, setReviewed } = files;

  // An approval names the commit of the change on screen, or of the one last on screen when back on the
  // overview; it is unknown while the files load.
  const reading =
    tab === 'files' && diff.diff !== undefined ? diff : tab === 'walkthrough' && walkthrough ? walkthrough : undefined;
  const [lastRead, setLastRead] = useState<{ commit?: string }>();
  const isReading = reading !== undefined;
  const readingCommit = reading?.commit;
  useEffect(() => {
    if (isReading) {
      setLastRead({ commit: readingCommit });
    }
  }, [isReading, readingCommit]);
  const approvalCommit = reading ? reading.commit : tab === 'files' ? undefined : lastRead ? lastRead.commit : commit;

  // A link into the changes opens the files tab at once, then its file and line when the diff has loaded.
  const target = usePullRequestTarget(pullRequest.id);
  const targetLine = useFollowTarget(target, files.files, tab === 'files' ? file?.path : undefined, select);
  useEffect(() => {
    if (target) {
      setTab('files');
    }
  }, [target]);

  const handleFilesLineComment = useCallback(
    (target: DiffLineTarget, anchor: HTMLElement) => diff.commit && openLineComment(target, anchor, diff.commit),
    [diff.commit, openLineComment],
  );

  /** Checking a file off moves on to the next one, the way a reader works down the list. */
  const handleToggleReviewed = useCallback(() => {
    if (!file) {
      return;
    }
    const reviewed = !files.reviewed.has(file.path);
    setReviewed(file.path, reviewed);
    if (reviewed) {
      step(1);
    }
  }, [file, files.reviewed, setReviewed, step]);

  const sync = useSyncPullRequest(pullRequest);
  // Reads are numbered as they start, and one that ends after a later one has been shown is dropped.
  const readsRef = useRef({ started: 0, shown: 0 });
  const refreshStatus = useCallback(async () => {
    const read = ++readsRef.current.started;
    const { data, error } = await invokePromise(
      GitHubOperation.GetPullRequestStatus,
      { pullRequest: pullRequestRef },
      { spaceId },
    );
    if (error) {
      log.warn('pull request status failed', { error });
    }
    if (read < readsRef.current.shown) {
      return;
    }
    readsRef.current.shown = read;
    if (error) {
      // What an earlier read confirmed may no longer hold.
      setStatus((status) => status && { ...status, reviewed: false });
    }
    if (data) {
      setStatus({
        state: data.state,
        body: data.body,
        ci: data.ci,
        checks: data.checks,
        runs: data.runs,
        approval: data.approval,
        reviewed: data.reviewed,
        headSha: data.commit,
        updatedAt: data.updatedAt,
      });
      if (isNewer(data.updatedAt, pullRequest.updatedAt)) {
        sync();
      }
    }
  }, [invokePromise, pullRequest, pullRequestRef, spaceId, sync]);

  // Read again while the page is open, so that a withdrawn approval does not stay on it.
  useEffect(() => {
    void refreshStatus();
    const timer = setInterval(() => void refreshStatus(), REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refreshStatus]);

  const overtaken = status !== undefined && live === undefined;
  useEffect(() => {
    if (overtaken) {
      void refreshStatus();
    }
  }, [overtaken, refreshStatus]);

  const toast = useCallback(
    (id: string, title: string, success: boolean, description?: string) =>
      invokePromise(LayoutOperation.AddToast, {
        id: `${GitHubNamespace.key}.${id}`,
        icon: success ? 'ph--check-circle--regular' : 'ph--warning--regular',
        title: [title, { ns: GitHubNamespace.key }],
        ...(description ? { description } : {}),
      }),
    [invokePromise],
  );

  /**
   * A rejected credential is the one failure the user can fix, so it names the fix and links to the
   * connection; any other failure shows the raw error under the action's own title.
   */
  const failureToast = useCallback(
    async (id: string, fallbackKey: string, error: Error) => {
      const key = pullRequestFailureKey(error, fallbackKey);
      if (key === fallbackKey || !db) {
        return toast(id, key, false, error.message);
      }

      const connection = (
        await EffectEx.runPromise(
          githubWriteConnection().pipe(
            Effect.provide(Database.layer(db)),
            Effect.orElseSucceed(() => undefined),
          ),
        )
      )?.connection;
      return invokePromise(LayoutOperation.AddToast, {
        id: `${GitHubNamespace.key}.${id}`,
        icon: 'ph--warning--regular',
        title: [key, { ns: GitHubNamespace.key }],
        ...(connection
          ? {
              actionLabel: ['open-github-connection.label', { ns: GitHubNamespace.key }],
              actionAlt: ['open-github-connection.label', { ns: GitHubNamespace.key }],
              onAction: () =>
                void invokePromise(LayoutOperation.Open, {
                  subject: [Binding.connectionSubject(db.spaceId, connection.id)],
                  navigation: 'immediate',
                }),
            }
          : {}),
      });
    },
    [db, invokePromise, toast],
  );

  const handleApprove = useCallback(async () => {
    if (!approvalCommit) {
      return;
    }
    setBusy(true);
    const { data, error } = await invokePromise(
      GitHubOperation.SubmitPullRequestApproval,
      { pullRequest: pullRequestRef, commit: approvalCommit },
      { spaceId },
    );
    setBusy(false);
    if (error) {
      log.warn('approve failed', { error });
      await failureToast('approve', 'approve-pull-request-error.title', error);
      return;
    }
    // A read under way began before the approval, so it does not know of it.
    readsRef.current.shown = readsRef.current.started;
    await toast(
      'approve',
      data?.commented ? 'approve-pull-request-commented.title' : 'approve-pull-request-success.title',
      true,
    );
    void refreshStatus();
  }, [invokePromise, pullRequestRef, approvalCommit, spaceId, toast, failureToast, refreshStatus]);

  /** `force` is what makes the toolbar's entry a REgeneration: the same head would otherwise no-op. */
  const handleGenerate = useCallback(async () => {
    setTab('walkthrough');
    setGenerating(true);
    const { error } = await invokePromise(
      GitHubOperation.GenerateWalkthrough,
      { pullRequest: pullRequestRef, force: walkthrough !== undefined },
      { spaceId },
    );

    setGenerating(false);
    if (error) {
      log.warn('walkthrough generation failed', { error });
      await failureToast('walkthrough', 'walkthrough-failed.title', error);
      return;
    }
    await toast('walkthrough', 'walkthrough-ready.title', true);
  }, [invokePromise, pullRequestRef, spaceId, walkthrough, toast, failureToast]);

  const handleCopyLink = useCallback(async () => {
    if (!subject.url) {
      return;
    }

    try {
      await navigator.clipboard.writeText(subject.url);
    } catch (error) {
      // Denied permission, or a document that is not focused; either way the link is not on the
      // clipboard and the success toast would be a lie.
      log.warn('copy link failed', { error });
      await toast('copy-link', 'copy-link-error.title', false);
      return;
    }
    await toast('copy-link', 'copy-link-success.title', true);
  }, [subject.url, toast]);

  const handleComment = useCallback(async () => {
    const text = comment.trim();
    if (!text) {
      return;
    }
    setBusy(true);
    const { error } = lineTarget
      ? await invokePromise(
          GitHubOperation.AddPullRequestReviewComment,
          {
            pullRequest: pullRequestRef,
            body: text,
            commit: lineTarget.commit,
            path: lineTarget.target.file,
            line: lineTarget.target.line,
            side: lineTarget.target.side === 'before' ? ('LEFT' as const) : ('RIGHT' as const),
          },
          { spaceId },
        )
      : await invokePromise(
          GitHubOperation.AddPullRequestComment,
          { pullRequest: pullRequestRef, body: text },
          { spaceId },
        );
    setBusy(false);
    if (error) {
      log.warn('comment failed', { error });
      await failureToast('comment', 'comment-error.title', error);
      return;
    }
    setComment('');
    handleCloseComposer();
    await toast('comment', 'comment-success.title', true);
  }, [comment, lineTarget, invokePromise, pullRequestRef, spaceId, toast, failureToast, handleCloseComposer]);

  // The tablist only needs the `Tabs.Root` context, which wraps the whole panel.
  const tabs = useMemo(
    () => (
      <Tabs.List>
        {TABS.map((value) => (
          <Tabs.Trigger key={value} value={value} data-testid={`pull-request.tab.${value}`}>
            {t(`${value}-tab.label`)}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    ),
    [t],
  );

  const fileReviewed = file !== undefined && files.reviewed.has(file.path);
  const menuActions = useMenuBuilder(() => {
    const builder = MenuBuilder.make()
      .action(
        'tabs',
        {
          variant: 'custom',
          label: ['views.label', { ns: GitHubNamespace.key }],
          render: () => tabs,
        },
        () => {},
      )
      // The one spacer: everything after it sits at the trailing edge.
      .spacer();

    if (tab === 'files') {
      builder
        .action(
          'previousFile',
          {
            label: ['previous-file.label', { ns: GitHubNamespace.key }],
            icon: 'ph--caret-up--regular',
            disabled: !file,
            disposition: 'toolbar',
            testId: 'pull-request.toolbar.previous-file',
          },
          () => step(-1),
        )
        .action(
          'nextFile',
          {
            label: ['next-file.label', { ns: GitHubNamespace.key }],
            icon: 'ph--caret-down--regular',
            disabled: !file,
            disposition: 'toolbar',
            testId: 'pull-request.toolbar.next-file',
          },
          () => step(1),
        )
        .action(
          'reviewed',
          {
            label: ['file-reviewed.label', { ns: GitHubNamespace.key }],
            icon: fileReviewed ? 'ph--check-square--fill' : 'ph--square--regular',
            iconOnly: false,
            disabled: !file,
            disposition: 'toolbar',
            testId: 'pull-request.toolbar.reviewed',
          },
          () => handleToggleReviewed(),
        )
        .gap();
    }

    // Nothing is left to approve once the head commit is approved; a newer commit brings the button back.
    if (approval?.state !== 'approved') {
      builder.action(
        'approve',
        {
          label: ['approve-pull-request.label', { ns: GitHubNamespace.key }],
          icon: 'ph--check-circle--regular',
          variant: 'primary',
          iconOnly: false,
          disabled: busy || !approvalCommit || state === 'merged' || state === 'closed',
          disposition: 'toolbar',
          testId: 'pull-request.toolbar.approve',
        },
        () => void handleApprove(),
      );
    }

    return builder
      .action(
        'comment',
        {
          label: ['comment-pull-request.label', { ns: GitHubNamespace.key }],
          icon: 'ph--chat-text--regular',
          disabled: busy,
          disposition: 'toolbar',
          testId: 'pull-request.toolbar.comment',
        },
        () => handleToggleComposer(),
      )
      .gap()
      .action(
        'generateWalkthrough',
        {
          label: [
            walkthrough ? 'regenerate-walkthrough.label' : 'generate-walkthrough.label',
            { ns: GitHubNamespace.key },
          ],
          icon: 'ph--path--regular',
          disabled: generating,
          disposition: 'toolbar',
          testId: 'pull-request.toolbar.generate-walkthrough',
        },
        () => void handleGenerate(),
      )
      .action(
        'openOnGitHub',
        {
          label: ['open-on-github.label', { ns: GitHubNamespace.key }],
          icon: 'ph--arrow-square-out--regular',
          disabled: !subject.url,
          disposition: 'toolbar',
          testId: 'pull-request.toolbar.open-on-github',
        },
        () => subject.url && window.open(subject.url, '_blank', 'noopener,noreferrer'),
      )
      .action(
        'copyLink',
        {
          label: ['copy-link.label', { ns: GitHubNamespace.key }],
          icon: 'ph--link--regular',
          disabled: !subject.url,
          disposition: 'toolbar',
          testId: 'pull-request.toolbar.copy-link',
        },
        () => void handleCopyLink(),
      )
      .build();
  }, [
    tabs,
    tab,
    file,
    fileReviewed,
    step,
    handleToggleReviewed,
    busy,
    generating,
    walkthrough,
    subject.url,
    state,
    approval?.state,
    approvalCommit,
    handleApprove,
    handleGenerate,
    handleCopyLink,
    handleToggleComposer,
  ]);

  const details = useMemo<PullRequestDetailsValues>(
    () => ({
      reference,
      state,
      checks: status
        ? `${t(ciLabel[status.ci])}${status.checks.total > 0 ? ` ${status.checks.passed}/${status.checks.total}` : ''}`
        : t('ci-status.unknown.label'),
      branches:
        subject.headBranch &&
        (subject.baseBranch ? `${subject.headBranch} → ${subject.baseBranch}` : subject.headBranch),
    }),
    [reference, state, status, subject.headBranch, subject.baseBranch, t],
  );

  const composerProps = {
    value: comment,
    busy,
    onValueChange: setComment,
    onSubmit: () => void handleComment(),
    onCancel: handleCloseComposer,
  };

  return (
    <Tabs.Root
      asChild
      orientation='horizontal'
      value={tab}
      onValueChange={(value) => setTab(TABS.find((candidate) => candidate === value) ?? 'overview')}
    >
      <Panel.Root role={role}>
        <Panel.Header>
          {/* `alwaysActive`: the tablist is navigation, not an attention-gated action, and a disabled
              Next toolbar disables every item in it. */}
          <ActionToolbar {...menuActions} attendableId={attendableId} alwaysActive />
        </Panel.Header>
        <Panel.Body asChild>
          <Layout.Flex column>
            <PullRequestStatus
              repository={`${subject.owner}/${subject.repo}`}
              number={subject.number}
              url={subject.url ?? pullRequestUrl(subject)}
              title={subject.title}
              state={state}
              approval={approval}
              reviewed={live?.reviewed || subject.reviews !== undefined}
              ci={status && { state: status.ci, checks: status.checks }}
            />
            {composing && !lineTarget && <CommentBand {...composerProps} />}
            <LineCommentPopover
              {...composerProps}
              open={composing && !!lineTarget}
              anchorRef={lineAnchorRef}
              target={lineTarget?.target}
            />
            {/* Rendered by hand rather than through `Tabs.Panel`, so each tab's editor exists only while
              the tab is shown and is built against a visible, measured element. */}
            {tab === 'overview' && (
              <PullRequestOverview body={status?.body ?? subject.description} details={details} runs={status?.runs} />
            )}
            {tab === 'walkthrough' &&
              (walkthrough ? (
                <WalkthroughView value={walkthrough.body} sidebar='full' onLineComment={handleWalkthroughLineComment} />
              ) : (
                <WalkthroughPlaceholder generating={generating} onGenerate={() => void handleGenerate()} />
              ))}
            {tab === 'files' && (
              <PullRequestFiles
                tree={files.tree}
                file={file}
                line={targetLine}
                reviewed={files.reviewed}
                total={files.files.length}
                error={diff.error && t('files-error.message')}
                onSelect={files.select}
                onReviewedChange={setReviewed}
                onLineComment={diff.commit ? handleFilesLineComment : undefined}
              />
            )}
          </Layout.Flex>
        </Panel.Body>
        <Panel.Footer classNames='border-t border-separator-subtle'>
          <ProgressMeter
            state={
              walkthroughProgress?.status === 'running' || walkthroughProgress?.status === 'error'
                ? walkthroughProgress
                : undefined
            }
            onCancel={
              progressRegistry && walkthroughProgress
                ? () => progressRegistry.cancel(walkthroughProgress.name)
                : undefined
            }
          />
        </Panel.Footer>
      </Panel.Root>
    </Tabs.Root>
  );
};
