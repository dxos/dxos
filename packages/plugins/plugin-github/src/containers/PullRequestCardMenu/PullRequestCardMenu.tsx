//
// Copyright 2026 DXOS.org
//

import { useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Filter, Obj, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { log } from '@dxos/log';
import { createMenuAction, useMenuContribution } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { PullRequest } from '@dxos/types';

import { GitHubOperation, Walkthrough } from '#types';

import { useOpenObject } from '../../hooks/index.ts';
import { GitHubNamespace } from '../../namespace.ts';
import { newestWalkthrough } from '../../walkthrough/index.ts';

const WALKTHROUGH_ICON = 'ph--path--regular';
const OPEN_ICON = 'ph--arrow-square-out--regular';

export type PullRequestCardMenuProps = AppSurface.CardMenuData<PullRequest.PullRequest>;

/**
 * Adds "Open in Composer" and "Open walkthrough" or "Generate walkthrough" to a pull request card's menu, whichever
 * applies.
 *
 * Either way what opens is the pull request: the walkthrough is what its article renders, so a
 * generation that is still running does not leave the reader with nothing to open. A preview card
 * holds a pull request minted in memory from its URL, so the stored copy with the same
 * owner/repo/number is what the menu acts on — in the pull request's own space when it has one,
 * otherwise the space the user is working in.
 */
export const PullRequestCardMenu = ({ subject, menu }: PullRequestCardMenuProps) => {
  const { t } = UiHooks.useTranslation(GitHubNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const openObject = useOpenObject();
  const activeSpace = ToolkitHooks.useActiveSpace();
  const db = Obj.getDatabase(subject) ?? activeSpace?.db;
  const { owner, repo, number } = subject;

  const [stored] = useQuery(db, Filter.type(PullRequest.PullRequest, { owner, repo, number }));
  const walkthroughs = useQuery(
    db,
    stored ? Filter.type(Walkthrough.Walkthrough, { pullRequest: Ref.make(stored) }) : Filter.nothing(),
  );
  const walkthrough = useMemo(() => newestWalkthrough(walkthroughs), [walkthroughs]);

  // The stored copy, read from the database rather than the subscription, which is still empty for a moment after
  // mount; it is added only when none exists, so a quick click cannot store the pull request twice.
  const resolveStored = useCallback(async () => {
    if (!db) {
      return undefined;
    }
    const [existing] = stored
      ? [stored]
      : await db.query(Filter.type(PullRequest.PullRequest, { owner, repo, number })).run();
    return existing ?? db.add(PullRequest.make(toStoredFields(subject)));
  }, [db, stored, owner, repo, number, subject]);

  const generateWalkthrough = useCallback(async () => {
    const pullRequest = await resolveStored();
    if (!db || !pullRequest) {
      return;
    }
    const reference = PullRequest.reference(pullRequest);
    const toastId = `${GitHubNamespace.key}.walkthrough.${pullRequest.id}`;
    const { data, error } = await invokePromise(
      GitHubOperation.GenerateWalkthrough,
      { pullRequest: Ref.make(pullRequest) },
      { spaceId: db.spaceId },
    );
    if (error || !data?.walkthrough.target) {
      log.warn('walkthrough generation failed', { reference, error });
      await invokePromise(LayoutOperation.AddToast, {
        id: toastId,
        icon: 'ph--warning--regular',
        title: ['walkthrough-failed.title', { ns: GitHubNamespace.key }],
        description: reference,
      });
      return;
    }
    await invokePromise(LayoutOperation.AddToast, {
      id: toastId,
      icon: WALKTHROUGH_ICON,
      title: ['walkthrough-ready.title', { ns: GitHubNamespace.key }],
      description: reference,
      actionLabel: ['open-walkthrough.label', { ns: GitHubNamespace.key }],
      actionAlt: ['open-walkthrough.label', { ns: GitHubNamespace.key }],
      onAction: () => void openObject(pullRequest),
    });
  }, [db, resolveStored, invokePromise, openObject]);

  // A card minted in memory from a URL has no stored pull request to open, so opening it stores one first.
  const openInComposer = useCallback(async () => {
    const pullRequest = await resolveStored();
    if (pullRequest) {
      await openObject(pullRequest);
    }
  }, [resolveStored, openObject]);

  const items = useMemo(() => {
    if (!db) {
      return [];
    }
    return [
      createMenuAction('open-in-composer', () => void openInComposer(), {
        label: t('open-in-composer.label'),
        icon: OPEN_ICON,
      }),
      walkthrough && stored
        ? createMenuAction('open-walkthrough', () => void openObject(stored), {
            label: t('open-walkthrough.label'),
            icon: WALKTHROUGH_ICON,
          })
        : createMenuAction('generate-walkthrough', () => void generateWalkthrough(), {
            label: t('generate-walkthrough.label'),
            icon: WALKTHROUGH_ICON,
          }),
    ];
  }, [db, stored, walkthrough, openObject, openInComposer, generateWalkthrough, t]);

  useMenuContribution(menu, { id: `${GitHubNamespace.key}.walkthrough`, mode: 'additive', items });

  return null;
};

/** The fields of an in-memory pull request, copied into a new object the space can store. */
const toStoredFields = ({
  owner,
  repo,
  number,
  title,
  url,
  state,
  author,
  description,
  baseBranch,
  headBranch,
  additions,
  deletions,
}: PullRequest.PullRequest): Obj.MakeProps<typeof PullRequest.PullRequest> => ({
  owner,
  repo,
  number,
  title,
  url,
  state,
  author,
  description,
  baseBranch,
  headBranch,
  additions,
  deletions,
});
