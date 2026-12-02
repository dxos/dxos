//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';
import React, {
  type PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { ProcessManager, ServiceLink, ServiceRuntime } from '@dxos/compute-runtime';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import { useSpaces } from '@dxos/react-client/echo';

import {
  Detector,
  History,
  type HistoryEntry,
  Translator,
  localHostLayer,
  localProviders,
  remoteProviders,
} from '../testing/index.ts';

export type TranslateRequest = { text: string; language: string; route: ServiceRuntime.Route };

export type TranslateOutcome = {
  request: TranslateRequest;
  /** The translation, or why there is none. */
  result: { ok: true; text: string; by: string } | { ok: false; error: string };
  detected?: string;
};

export type ServiceMeshValue = {
  ready: boolean;
  busy: boolean;
  local: readonly ServiceBroker.ServiceInfo[];
  /** The remote host's services, as it reports them over rpc. */
  remote: readonly ServiceBroker.ServiceInfo[];
  outcome?: TranslateOutcome;
  history: readonly HistoryEntry[];
  /** What resolving a system service through the gateway returned. */
  system: Record<string, string>;
  translate: (request: TranslateRequest) => void;
  resolveSystem: (name: 'ProcessManager' | 'Database') => void;
};

const ServiceMeshContext = createContext<ServiceMeshValue | undefined>(undefined);

export const useServiceMesh = (): ServiceMeshValue => {
  const value = useContext(ServiceMeshContext);
  if (!value) {
    throw new Error('useServiceMesh must be used inside ServiceMeshProvider');
  }
  return value;
};

type Mesh = {
  local: ServiceRuntime.ServiceRuntime;
  remote: ServiceRuntime.ServiceRuntime;
  scope: Scope.Closeable;
};

/** Runs `effect` against the gateway, in a scope of its own. */
const withGateway = <A, E>(
  resolver: ServiceBroker.ServiceBroker,
  effect: Effect.Effect<A, E, ServiceBroker.ServiceBroker | Scope.Scope>,
) => effect.pipe(Effect.provideService(ServiceBroker.ServiceBroker, resolver), Effect.scoped);

const errorMessage = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);
  return error instanceof Error ? error.message : String(error);
};

/**
 * Two hosts of the same service runtime: a local one, and a remote one that models EDGE, joined by
 * an rpc link. The local host binds upstream, so its services run on remote ones where it has none.
 */
export const ServiceMeshProvider = ({ children }: PropsWithChildren) => {
  const [space] = useSpaces();
  const registry = useContext(RegistryContext);
  const [mesh, setMesh] = useState<Mesh>();
  // Set where the mesh is installed and cleared where it is torn down, so async completions never see a replaced mesh.
  const currentMesh = useRef<Mesh | undefined>(undefined);
  const [local, setLocal] = useState<readonly ServiceBroker.ServiceInfo[]>([]);
  const [remote, setRemote] = useState<readonly ServiceBroker.ServiceInfo[]>([]);
  const [outcome, setOutcome] = useState<TranslateOutcome>();
  const [history, setHistory] = useState<readonly HistoryEntry[]>([]);
  const [system, setSystem] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // Built in the effect so a StrictMode remount gets fresh hosts rather than disposed ones.
  useEffect(() => {
    if (!space) {
      return;
    }
    const scope = Effect.runSync(Scope.make());
    // A remount can land before this build finishes; only the current effect's mesh is kept.
    let current = true;
    void EffectEx.runPromise(
      Effect.gen(function* () {
        const [localLink, remoteLink] = ServiceLink.pair();
        // Added first, so it runs last: the links outlive the runtimes that use them.
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            localLink.close();
            remoteLink.close();
          }),
        );
        const remoteHost = yield* ServiceRuntime.make({ hostId: 'edge', providers: remoteProviders });
        yield* remoteHost.serve(remoteLink);

        const upstream = yield* ServiceRuntime.connect(localLink, { hostId: 'edge' });
        const host = yield* Layer.build(localHostLayer(registry));
        const localHost = yield* ServiceRuntime.make({
          hostId: 'local',
          providers: localProviders(space.db),
          host,
          upstream,
        });

        // Each panel reads its side of the gateway's services; the remote list arrives over rpc, as any other host would read it.
        yield* localHost.route('local').services.changes.pipe(
          Stream.runForEach((services) => Effect.sync(() => setLocal(services))),
          Effect.forkScoped,
        );
        yield* localHost.route('remote').services.changes.pipe(
          Stream.runForEach((services) => Effect.sync(() => setRemote(services))),
          Effect.forkScoped,
        );
        return { local: localHost, remote: remoteHost, scope };
      }).pipe(Scope.provide(scope)),
    ).then((next) => {
      if (current) {
        currentMesh.current = next;
        setMesh(next);
      }
    });

    return () => {
      current = false;
      currentMesh.current = undefined;
      setMesh(undefined);
      void EffectEx.runPromise(Scope.close(scope, Exit.void));
    };
  }, [space, registry]);

  const refreshHistory = useCallback(
    (runtime: ServiceRuntime.ServiceRuntime) =>
      EffectEx.runPromise(
        withGateway(
          runtime.resolver,
          Effect.gen(function* () {
            const history = yield* ServiceBroker.resolve(History, {});
            return yield* history.list;
          }),
        ),
      ),
    [],
  );

  // The space keeps the history across reloads, so a mounted mesh shows it before any translation.
  useEffect(() => {
    if (!mesh) {
      return;
    }
    // A read for a mesh the space has since replaced must not overwrite the current history.
    let current = true;
    void refreshHistory(mesh.local).then((next) => {
      if (current) {
        setHistory(next);
      }
    });
    return () => {
      current = false;
    };
  }, [mesh, refreshHistory]);

  const translate = useCallback(
    (request: TranslateRequest) => {
      if (!mesh) {
        return;
      }
      setBusy(true);
      const runtime = mesh.local;
      // The detector is always local, and always reaches the remote AI; the translator is wherever the route says.
      const detect = withGateway(
        runtime.resolver,
        Effect.gen(function* () {
          const detector = yield* ServiceBroker.resolve(Detector, {});
          return (yield* detector.detect({ text: request.text })).language;
        }),
      );
      const translation = withGateway(
        runtime.route(request.route),
        Effect.gen(function* () {
          const translator = yield* ServiceBroker.resolve(Translator, {});
          return yield* translator.translate({ text: request.text, language: request.language });
        }),
      );
      void EffectEx.runPromise(
        Effect.gen(function* () {
          const [detected, result] = yield* Effect.all([Effect.exit(detect), Effect.exit(translation)], {
            concurrency: 'unbounded',
          });
          const outcome: TranslateOutcome = {
            request,
            detected: Exit.isSuccess(detected) ? detected.value : undefined,
            result: Exit.isSuccess(result)
              ? { ok: true, ...result.value }
              : { ok: false, error: errorMessage(result.cause) },
          };
          if (outcome.result.ok) {
            const { text, by } = outcome.result;
            yield* withGateway(
              runtime.resolver,
              Effect.gen(function* () {
                const history = yield* ServiceBroker.resolve(History, {});
                yield* history.record({ source: request.text, text, language: request.language, by });
              }),
            ).pipe(Effect.ignore);
          }
          return outcome;
        }),
      )
        .then((next) => {
          if (currentMesh.current !== mesh) {
            return;
          }
          setOutcome(next);
          return refreshHistory(runtime).then((entries) => {
            if (currentMesh.current === mesh) {
              setHistory(entries);
            }
          });
        })
        .catch((error) => log.catch(error))
        .finally(() => setBusy(false));
    },
    [mesh, refreshHistory],
  );

  const resolveSystem = useCallback(
    (name: 'ProcessManager' | 'Database') => {
      if (!mesh) {
        return;
      }
      const describe =
        name === 'ProcessManager'
          ? ServiceBroker.resolve(ProcessManager.ProcessManagerService, {}).pipe(
              Effect.flatMap((manager) => manager.list()),
              Effect.map((processes) => `running, ${processes.length} processes`),
            )
          : ServiceBroker.resolve(Database.Service, {}).pipe(Effect.map(({ db }) => `space ${db.spaceId}`));
      void Effect.runPromiseExit(withGateway(mesh.local.resolver, describe)).then((exit) =>
        setSystem((previous) => ({
          ...previous,
          [name]: Exit.isSuccess(exit) ? exit.value : errorMessage(exit.cause),
        })),
      );
    },
    [mesh],
  );

  const value = useMemo<ServiceMeshValue>(
    () => ({
      ready: mesh !== undefined,
      busy,
      local,
      remote,
      outcome,
      history,
      system,
      translate,
      resolveSystem,
    }),
    [mesh, busy, local, remote, outcome, history, system, translate, resolveSystem],
  );

  return <ServiceMeshContext.Provider value={value}>{children}</ServiceMeshContext.Provider>;
};
