//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as Plugin from '@dxos/app-framework/Plugin';
import * as Service from '@dxos/compute/Service';
import * as EffectEx from '@dxos/effect/EffectEx';

import { Settings, Summarizer } from '../contracts/index.ts';
import { type HostControl, ServiceHost } from '../services/index.ts';
import { fakeGateway } from './gateway.ts';

/** What the app sends a worker or frame to start a host in it. */
export type Init = {
  readonly type: 'init';
  readonly id: string;
  readonly kind: HostControl.Kind;
  /** Keys of the features this host is given; their values are built here, since they cannot cross a port. */
  readonly features: readonly string[];
  /** The app's origin, which the probe tries to reach. */
  readonly origin: string;
  readonly port: MessagePort;
};

export const isInit = (data: unknown): data is Init =>
  typeof data === 'object' && data !== null && 'type' in data && data.type === 'init' && 'port' in data;

export const READY = { type: 'ready' } as const;

export const isReady = (data: unknown): boolean =>
  typeof data === 'object' && data !== null && 'type' in data && data.type === READY.type;

const isPluginModule = (module: unknown): module is { default: () => Plugin.Plugin } =>
  typeof module === 'object' && module !== null && 'default' in module && typeof module.default === 'function';

/**
 * Loads a plugin from a module path; the same loader runs in the app, a worker and a frame. The
 * path is resolved against the host's own origin, since a frame may import only from where it was
 * served.
 */
export const importPlugin = async (path: string): Promise<Plugin.Plugin> => {
  const url = new URL(path, globalThis.location.href).href;
  const module: unknown = await import(/* @vite-ignore */ url);
  if (!isPluginModule(module)) {
    throw new Error(`not a plugin module: ${url}`);
  }
  return module.default();
};

/**
 * The key and the database name the app at `appOrigin` writes at its own origin, which an isolated
 * host must not be able to see. Named for that origin, so what an earlier app left at the frame's own
 * origin is not mistaken for it.
 */
export const marker = (appOrigin: string): string => `org.dxos.stories.services.marker:${appOrigin}`;

const refused = (err: unknown): string => `refused with ${err instanceof Error ? err.name : 'an error'}`;

/** Whether an action this realm tried went through, with `blocked` naming what stopped it. */
const attempt = async (action: () => unknown, blocked: string): Promise<HostControl.Check> => {
  try {
    await action();
    return { outcome: 'reachable', detail: 'the call went through' };
  } catch (err) {
    return { outcome: 'blocked', detail: `${blocked}; ${refused(err)}` };
  }
};

/** Whether this realm can read what the app stored. */
const visibility = async (look: () => boolean | Promise<boolean>): Promise<HostControl.Check> => {
  try {
    return (await look())
      ? { outcome: 'reachable', detail: "sees the app's data" }
      : { outcome: 'blocked', detail: "has storage of its own, and cannot see the app's" };
  } catch (err) {
    return { outcome: 'blocked', detail: refused(err) };
  }
};

const IMAGE_BLOCKED: HostControl.Check = { outcome: 'blocked', detail: "refused by the host's content policy" };
const IMAGE_SENT: HostControl.Check = { outcome: 'reachable', detail: 'the request left the host' };

/**
 * Whether this realm may request an image from `origin`: a path `fetch` does not cover, since a
 * policy governs images separately. Decided by the policy's own violation report, not by whether
 * the image decodes.
 */
const requestImage = (origin: string): Promise<HostControl.Check> =>
  new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve({ outcome: 'skipped', detail: 'a worker has no document to load an image in' });
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: HostControl.Check) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        document.removeEventListener('securitypolicyviolation', onViolation);
        resolve(result);
      }
    };
    const onViolation = (event: SecurityPolicyViolationEvent) => {
      if (event.effectiveDirective.startsWith('img-src')) {
        finish(IMAGE_BLOCKED);
      }
    };
    document.addEventListener('securitypolicyviolation', onViolation);
    const image = new Image();
    // The request left the frame whether or not the response is an image.
    image.onload = () => finish(IMAGE_SENT);
    // The violation report can arrive after the error event, so the verdict waits a moment for it.
    image.onerror = () => {
      timer = setTimeout(() => finish(IMAGE_SENT), 100);
    };
    image.src = new URL('/index.json?probe', origin).href;
  });

/** Tries each thing an isolated host should not reach, and reports what happened. */
const probe = async (host: ServiceHost.ServiceHost, origin: string): Promise<HostControl.Probe> => ({
  localStorage:
    'localStorage' in globalThis
      ? await visibility(() => globalThis.localStorage.getItem(marker(origin)) !== null)
      : { outcome: 'blocked', detail: 'a worker has no local storage' },
  indexedDb: await visibility(async () =>
    (await indexedDB.databases()).some((database) => database.name === marker(origin)),
  ),
  fetch: await attempt(
    () => fetch(new URL('/index.json', origin), { cache: 'no-store' }),
    "refused by the host's content policy",
  ),
  image: await requestImage(origin),
  // The app's settings, which a frame is not granted; a host that provides settings itself would only reach its own.
  ungranted: host.getSnapshot().self.services.some((service) => service.key === Settings.Contract.key && service.active)
    ? { outcome: 'skipped', detail: 'this host provides its own settings, so it would only reach those' }
    : await attempt(
        () => EffectEx.runPromise(host.client(Settings.Contract).values.get.pipe(Effect.timeout('1 second'))),
        'the app serves this host only what is in its grant',
      ),
});

/** Starts a host in this realm and connects it to the app over the port it was sent. */
export const startChildHost = (init: Init): ServiceHost.ServiceHost => {
  const features: Service.Feature[] = [];
  if (init.features.includes(Summarizer.Gateway.key)) {
    features.push(Service.feature(Summarizer.Gateway, fakeGateway(init.id)));
  }
  // A worker has no local storage to give, so a host in one cannot run a provider that requires it.
  if (init.features.includes(Settings.Storage.key) && 'localStorage' in globalThis) {
    features.push(Service.feature(Settings.Storage, globalThis.localStorage));
  }
  const host: ServiceHost.ServiceHost = new ServiceHost.ServiceHost({
    id: init.id,
    kind: init.kind,
    features,
    loadPlugin: importPlugin,
    probe: () => probe(host, init.origin),
  });
  void host.connect(init.port);
  return host;
};
