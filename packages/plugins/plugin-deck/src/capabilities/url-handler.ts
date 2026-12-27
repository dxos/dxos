//
// Copyright 2025 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as LinkAction from '@dxos/app-toolkit/LinkAction';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import { isTauri } from '@dxos/util';

import { DeckCapabilities, DeckOperation } from '#types';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    // Invoked rather than called: the operation declares the services its handler needs and the
    // invoker supplies them, so what comes back needs nothing from this module's context.
    const operations = yield* Capabilities.OperationInvoker;
    const project = (url?: URL) => operations.invoke(DeckOperation.HandleExternalUrl, { url: url?.href });

    // Install before handleNavigation()/state-sync push entries on top of the sentinel.
    const sentinelKey = installLeaveTrap();

    // The sentinel keeps the landing URL, link action included; `onCurrentEntryChange` handles it.
    const onPopState = () => {
      if (sentinelKey && window.navigation?.currentEntry?.key === sentinelKey) {
        return;
      }
      void EffectEx.runAndForwardErrors(project());
    };

    // Landing on the sentinel means a Back is about to leave Composer; confirm and act on it.
    // The guard stops our own back()/forward() from re-entering.
    let handlingSentinel = false;
    const onCurrentEntryChange = () => {
      const current = window.navigation.currentEntry;
      if (handlingSentinel || !current || current.key !== sentinelKey) {
        return;
      }
      handlingSentinel = true;
      queueMicrotask(() => {
        if (window.confirm('Leave Composer?')) {
          history.back(); // Past the sentinel to the prior page.
        } else {
          history.forward(); // Back to where the user was.
        }
        setTimeout(() => {
          handlingSentinel = false;
        });
      });
    };

    window.addEventListener('popstate', onPopState);
    if ('navigation' in window) {
      window.navigation.addEventListener('currententrychange', onCurrentEntryChange);
    }
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        window.removeEventListener('popstate', onPopState);
        if ('navigation' in window) {
          window.navigation.removeEventListener('currententrychange', onCurrentEntryChange);
        }
      }),
    );

    // Tauri deep link support.
    let launch: Effect.Effect<void> = Effect.void;
    if (isTauri()) {
      yield* Effect.gen(function* () {
        const { getCurrent, onOpenUrl } = yield* Effect.promise(() => import('@tauri-apps/plugin-deep-link'));

        // A link opened after launch supersedes the launch URLs.
        let opened = false;
        const unlistenDeepLink = yield* Effect.promise(() =>
          onOpenUrl((urls) => {
            opened ||= urls.some((urlString) => !isRedirectPath(deepLinkPath(new URL(urlString))));
            for (const urlString of urls) {
              void EffectEx.runAndForwardErrors(handleDeepLink(urlString, project));
            }
          }),
        );
        yield* Effect.addFinalizer(() => Effect.sync(unlistenDeepLink));

        const launchUrls = yield* Effect.promise(() => getCurrent());
        if (launchUrls && launchUrls.length > 0) {
          log('app launched with deep links', {
            paths: launchUrls.map((urlString) => deepLinkPath(new URL(urlString))),
          });
          launch = Effect.suspend(() =>
            opened
              ? Effect.void
              : Effect.forEach(
                  launchUrls,
                  (urlString) => Effect.suspend(() => (opened ? Effect.void : handleDeepLink(urlString, project))),
                  { discard: true },
                ),
          ).pipe(
            Effect.catchCause((cause) =>
              Effect.sync(() => log.warn('launch deep link failed', { error: Cause.pretty(cause) })),
            ),
          );
        }
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.sync(() => log.warn('failed to initialize deep link listener', { error: Cause.pretty(cause) })),
        ),
      );
    }

    const registry = yield* Capabilities.AtomRegistry;
    const ephemeralAtom = yield* DeckCapabilities.EphemeralState;
    const restored = Effect.sync(() => registry.set(ephemeralAtom, { ...registry.get(ephemeralAtom), restored: true }));

    // Forked because this module sits on the startup pass: the restore can wait for late-arriving
    // URL keys, and awaiting it here would hold the whole pass, and the boot loader with it.
    yield* Effect.forkScoped(launch.pipe(Effect.andThen(project()), Effect.ensuring(restored)));

    return [];
  }),
);

/**
 * sessionStorage key holding the sentinel history entry's key. The entry is identified by its
 * (reload-stable) Navigation API key rather than by entry state, because the deck overwrites
 * history state via replaceState during URL sync — which would erase a state marker. sessionStorage
 * survives reloads within the tab and the deck never touches it.
 */
const SENTINEL_STORAGE_KEY = 'dxos.composer.deck.leaveTrap.sentinelKey';

/**
 * Insert a "sentinel" history entry beneath the app's working entries, so a Back-press that would
 * leave Composer instead lands on the sentinel — where `onCurrentEntryChange` confirms the exit. A
 * cross-document back is uncancelable and `beforeunload` cannot distinguish reload from leave, so
 * this same-document floor is required; reload fires no traversal and is never trapped. Requires the
 * Navigation API (Chromium); no-op otherwise. Idempotent across reloads via the sessionStorage-held
 * entry key, so the sentinel is not duplicated. Returns the sentinel entry's key, or undefined.
 */
const installLeaveTrap = (): string | undefined => {
  if (!('navigation' in window)) {
    return undefined;
  }
  const saved = sessionStorage.getItem(SENTINEL_STORAGE_KEY);
  if (saved && window.navigation.entries().some((entry) => entry.key === saved)) {
    // The sentinel survived (reload, or the user returned to Composer after leaving). If we are
    // sitting ON it — e.g. the user left via the sentinel then came back Forward onto it — push a
    // working entry above so the user is above the floor again and the trap re-arms.
    if (window.navigation.currentEntry?.key === saved) {
      history.pushState(null, '', window.location.pathname + window.location.search);
    }
    return saved;
  }
  // history.length > 1 (not navigation.canGoBack, which is false for a cross-origin prior entry)
  // means there is somewhere to leave to; otherwise Back can't exit and no sentinel is needed.
  const key = window.navigation.currentEntry?.key;
  if (key && window.history.length > 1) {
    // Record the current (landing) entry as the sentinel, then push the working entry above it.
    sessionStorage.setItem(SENTINEL_STORAGE_KEY, key);
    history.pushState(null, '', window.location.pathname + window.location.search);
    return key;
  }
  return undefined;
};

/**
 * The app path a deep link names. For custom schemes (e.g., composer://a/b/c), new URL() treats the
 * first segment as the hostname, so the path is rebuilt from hostname + pathname.
 */
const deepLinkPath = (url: URL): string =>
  url.protocol !== 'https:' && url.protocol !== 'http:' && url.hostname
    ? '/' + url.hostname + url.pathname
    : url.pathname;

/** Check if a path is a redirect path handled elsewhere (e.g., OAuth). */
const isRedirectPath = (pathname: string): boolean => pathname.startsWith('/redirect/');

/** Handle a deep link URL string. Merges query params into window.location and navigates. */
const handleDeepLink = Effect.fn(function* (urlString: string, navigate: (url?: URL) => Effect.Effect<void, any>) {
  const deepLinkUrl = new URL(urlString);
  const fullPath = deepLinkPath(deepLinkUrl);
  // Without the query, which can carry invitation codes and an email address.
  log('deep link received', { path: fullPath });

  if (isRedirectPath(fullPath)) {
    return;
  }

  // Merge deep link query params into the current window URL so handlers can read them; an earlier
  // link's action is not this link's.
  const current = LinkAction.withoutAction(new URL(window.location.href));
  if (deepLinkUrl.search) {
    deepLinkUrl.searchParams.forEach((value, key) => current.searchParams.set(key, value));
  }
  current.pathname = fullPath;
  history.replaceState(null, '', current.pathname + current.search);

  yield* navigate(current);
});
