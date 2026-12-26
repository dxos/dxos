//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Stream from 'effect/Stream';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSpace from '@dxos/app-toolkit/AppSpace';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as NavigationOperation from '@dxos/app-toolkit/NavigationOperation';
import * as Operation from '@dxos/compute/Operation';
import { Filter } from '@dxos/echo';
import { Identity } from '@dxos/halo';
import { EID } from '@dxos/keys';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as HaloServices from '@dxos/plugin-client/HaloServices';
import { type Space, SpaceState } from '@dxos/react-client/echo';
import { ViewState } from '@dxos/react-ui-attention/types';
import { PullRequest, Repo } from '@dxos/types';

import { GitHubOperation } from '#types';

import { PULL_REQUEST_URL_PARAM } from '../constants.ts';
import { type PullRequestReference } from '../github-link.ts';
import { importFailureKey, importFailureStatus } from '../import-failure.ts';
import { GitHubNamespace } from '../namespace.ts';
import { type PullRequestLink, parsePullRequestLink } from '../pull-request-link.ts';
import * as PullRequestTarget from '../types/PullRequestTarget.ts';

/** How long a space may take to open before the link is resolved without it. */
const SPACE_TIMEOUT = '10 seconds';

/** How long boot may take to choose a workspace. */
const WORKSPACE_TIMEOUT = '30 seconds';

/**
 * Opens the pull request that `?githubPullRequest=<github.com URL>` names, importing it if no space holds it.
 * The browser extension that reroutes GitHub links (`@dxos/github-redirect-crx`) navigates here.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const capabilities = yield* Capability.Service;
    const operationService = yield* Capabilities.OperationInvoker;
    const client = yield* ClientCapabilities.Client;
    const manager = yield* Plugin.Service;

    // Resolves only once a workspace is chosen: on a cold boot, choosing one afterwards would navigate away
    // from the pull request.
    const awaitActiveSpace = Effect.gen(function* () {
      const layoutAtom = yield* Capability.get(AppCapabilities.Layout);
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      yield* Effect.callback<void>((resume) => {
        const unsubscribe = registry.subscribe(
          layoutAtom,
          ({ workspace }) => {
            if (AppSpace.getActiveSpaceId(workspace)) {
              resume(Effect.void);
            }
          },
          { immediate: true },
        );
        return Effect.sync(unsubscribe);
      }).pipe(Effect.timeoutOption(WORKSPACE_TIMEOUT));
      return AppSpace.getActiveSpace(client, capabilities) ?? AppSpace.getDefaultSpace(client);
    });

    const open = Effect.fnUntraced(function* (url: string, { reference, target }: PullRequestLink) {
      yield* Effect.promise(() => client.waitUntilInitialized());
      // Waits out onboarding, so the link still opens for someone who has yet to sign in.
      yield* Identity.identity.pipe(Stream.filter(Option.isSome), Stream.runHead, Effect.provide(HaloServices.layer));
      const active = yield* awaitActiveSpace;
      if (!active) {
        yield* toast({ title: 'import-pull-request-no-space.title', url });
        return;
      }

      // The operations register when the app goes idle, which a link opened at boot is ahead of.
      yield* manager.activate(ActivationEvents.Idle);

      const others = client.spaces.get().filter((space) => AppSpace.isVisibleSpace(space) && space.id !== active.id);
      const space = (yield* findSpace([active, ...others], reference)) ?? active;
      const { pullRequest: ref } = yield* Operation.invoke(
        GitHubOperation.ImportPullRequest,
        { reference: url },
        { spaceId: space.id },
      );
      const pullRequest = yield* Effect.promise(() => ref.load());

      const { targets } = yield* Operation.invoke(NavigationOperation.ResolveNavigationTargets, {
        query: { uri: EID.make({ spaceId: space.id, entityId: pullRequest.id }) },
      });
      yield* Operation.invoke(LayoutOperation.Open, {
        subject: [targets[0]?.path ?? GraphPath.getObjectPathFromObject(pullRequest)],
        workspace: GraphPath.getSpacePath(space.id),
        viewState: [ViewState.patch(PullRequestTarget.aspect, pullRequest.id, target)],
      });
    });

    const handler: AppCapabilities.NavigationHandler = Effect.fnUntraced(
      function* (url: URL) {
        const link = readLink(url);
        if (!link) {
          return;
        }
        removeLink();
        const parsed = parsePullRequestLink(link);
        if (!parsed) {
          log.warn('not a pull request link', { link });
          return;
        }

        // Detached because URL projection waits on every handler, and this one waits on GitHub.
        yield* Effect.forkDetach(
          open(link, parsed).pipe(
            // An operation's failure arrives as a defect, so the whole cause is read.
            Effect.catchCause((cause) => {
              const error = Cause.squash(cause);
              const status = importFailureStatus(error);
              log.warn('pull request link failed', { link, status, error });
              return toast({ title: importFailureKey(error), url: link, status });
            }),
          ),
        );
      },
      Effect.provideService(Capability.Service, capabilities),
      Effect.provideService(Operation.Service, operationService),
    );

    return Capability.contribute(AppCapabilities.NavigationHandler, handler);
  }),
);

/** The space to show the pull request in: one that holds it, else one that holds its repository. */
const findSpace = Effect.fnUntraced(function* (
  spaces: readonly Space[],
  { owner, repo, number }: PullRequestReference,
) {
  const matches = yield* Effect.forEach(
    spaces.filter((space) => space.state.get() !== SpaceState.SPACE_INACTIVE),
    (space) =>
      Effect.tryPromise(async () => {
        // With `lazySpaceOpen` a space stays closed until something opens it, and waiting alone never ends.
        if (space.state.get() === SpaceState.SPACE_CLOSED) {
          await space.open();
        }
        await space.waitUntilReady();
        const [pullRequests, repos] = await Promise.all([
          space.db.query(Filter.type(PullRequest.PullRequest, { owner, repo, number })).run(),
          space.db.query(Filter.type(Repo.Repo, { owner, name: repo })).run(),
        ]);
        return { space, pullRequest: pullRequests.length > 0, repo: repos.length > 0 };
      }).pipe(
        Effect.timeout(SPACE_TIMEOUT),
        // One broken space must not keep the others from being searched.
        Effect.catch((error) => {
          log.warn('space not searched for the pull request', { space: space.id, error });
          return Effect.succeed(undefined);
        }),
      ),
    { concurrency: 'unbounded' },
  );
  return (matches.find((match) => match?.pullRequest) ?? matches.find((match) => match?.repo))?.space;
});

/** Reports a link that could not be opened, with the way back to the page it was meant for. */
const toast = ({ title, url, status }: { title: string; url: string; status?: number }) =>
  Operation.invoke(LayoutOperation.AddToast, {
    id: `${GitHubNamespace.key}.open-pull-request-link`,
    icon: 'ph--warning--regular',
    title: [title, { ns: GitHubNamespace.key }],
    description: status ? `${url} — HTTP ${status}` : url,
    actionLabel: ['open-on-github.label', { ns: GitHubNamespace.key }],
    actionAlt: ['open-on-github.label', { ns: GitHubNamespace.key }],
    onAction: () => window.open(url, '_blank', 'noopener,noreferrer'),
  });

/**
 * The github.com URL the page was opened with. The extension's redirect rule cannot encode the link, so the fragment
 * that names a file arrives as this page's own.
 */
const readLink = (url: URL): string | undefined => {
  const link = url.searchParams.get(PULL_REQUEST_URL_PARAM);
  return link ? (link.includes('#') ? link : link + url.hash) : undefined;
};

/** Takes the link out of the address, so a reload or a Back does not open it again. */
const removeLink = () => {
  const current = new URL(window.location.href);
  current.searchParams.delete(PULL_REQUEST_URL_PARAM);
  history.replaceState(history.state, '', current.pathname + current.search);
};
