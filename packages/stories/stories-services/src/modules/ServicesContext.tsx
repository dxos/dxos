//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import React, {
  type PropsWithChildren,
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

import type * as Service from '@dxos/compute/Service';

import { Settings, Summarizer } from '../contracts/index.ts';
import * as HostController from '../hosts/HostController.ts';
import preferencesMemoryPluginUrl from '../plugins/preferences-memory-plugin.ts?module-url';
import preferencesPluginUrl from '../plugins/preferences-plugin.ts?module-url';
import settingsPluginUrl from '../plugins/settings-plugin.ts?module-url';
import summarizerPluginUrl from '../plugins/summarizer-plugin.ts?module-url';
import { type HostControl, type ServiceHost } from '../services/index.ts';

/** Module paths of the story's provider plugins; the same path installs a plugin into any host. */
export const PLUGIN_URLS = {
  settings: new URL(settingsPluginUrl).pathname,
  summarizer: new URL(summarizerPluginUrl).pathname,
  preferences: new URL(preferencesPluginUrl).pathname,
  preferencesMemory: new URL(preferencesMemoryPluginUrl).pathname,
} as const;

export type ServicesContextValue = {
  readonly controller: HostController.HostController;
  /** The consumer's clients: built once, and never rebuilt when a provider moves. */
  readonly settings: Settings.Client;
  readonly summarizer: Summarizer.Client;
  /** Why the settings plugin could not be installed when the story started, if it could not. */
  readonly startupError?: string;
  /** Installs the settings plugin again after a failed start. */
  readonly retry: () => void;
};

const ServicesContext = createContext<ServicesContextValue | undefined>(undefined);

/** Owns the app host for the story, with the settings plugin installed as the app would have it. */
export const ServicesProvider = ({ children }: PropsWithChildren) => {
  const [value, setValue] = useState<ServicesContextValue>();

  // Built in the effect, not in render: a development remount disposes the first host, and a
  // disposed host cannot be given back to the tree.
  useEffect(() => {
    const controller = new HostController.HostController();
    let disposed = false;
    const install = () => {
      setValue((current) => (current ? { ...current, startupError: undefined } : current));
      controller.install(HostController.APP_HOST, PLUGIN_URLS.settings).catch((err) => {
        if (!disposed) {
          const startupError = err instanceof Error ? err.message : String(err);
          setValue((current) => (current ? { ...current, startupError } : current));
        }
      });
    };
    setValue({
      controller,
      settings: controller.app.client(Settings.Contract),
      summarizer: controller.app.client(Summarizer.Contract),
      retry: install,
    });
    install();
    return () => {
      disposed = true;
      void controller.dispose();
    };
  }, []);

  return value ? <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider> : null;
};

export const useServices = (): ServicesContextValue => {
  const value = useContext(ServicesContext);
  if (!value) {
    throw new Error('ServicesProvider is missing');
  }
  return value;
};

/** The app host's view of every host, binding and call. */
export const useSnapshot = (): ServiceHost.Snapshot => {
  const { controller } = useServices();
  return useSyncExternalStore(controller.app.subscribe, controller.app.getSnapshot);
};

/** The latest value of a service property, or `undefined` while no host provides it. */
export const useProperty = <A,>(property: Service.Property<A>): A | undefined => {
  const [value, setValue] = useState<A>();
  useEffect(() => {
    const fiber = Effect.runFork(
      Stream.runForEach(property.changes, (next) => Effect.sync(() => setValue(next))).pipe(Effect.ignore),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [property]);
  return value;
};

/** The last segment of a tag's key, which is how the modules name a tag. */
export const shortName = (key: string): string => key.split('.').pop() ?? key;

/** The catalog record of the provider a binding points at, from whichever host has it. */
export const boundRecord = (snapshot: ServiceHost.Snapshot, key: string): HostControl.ServiceRecord | undefined => {
  const binding = snapshot.bindings[key];
  const host = [snapshot.self, ...snapshot.peers].find((candidate) => candidate.id === binding?.hostId);
  return host?.services.find((service) => service.key === key);
};

/** A short label for where a contract is bound, as the modules show it. */
export const bindingLabel = (binding: ServiceHost.Binding | undefined): string =>
  binding === undefined ? 'no provider' : `${binding.kind} → ${binding.hostId}`;
