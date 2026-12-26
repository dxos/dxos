//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { type AgentService } from '@dxos/agent-runtime';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as Agent from '@dxos/compute/Agent';
import { Obj, Registry } from '@dxos/echo';

import { AssistantCapabilities } from '#types';

import { defaultPreset, providerForModel } from '../chat-model/presets.ts';
import { bindChatContext } from './chat-context.ts';
import { createChat } from './create-chat.ts';

/**
 * What the agent service leaves to its host about a session: where a new one comes from, what it holds before its first
 * turn, and the options its process runs with.
 */
export const makeSessionOptions = (
  manager: CapabilityManager.CapabilityManager,
  registry: Registry.Registry,
): Required<Pick<AgentService.Options, 'createSession' | 'prepareSession' | 'sessionOptions'>> => ({
  createSession: ({ about, name }) =>
    Effect.gen(function* () {
      const uri = about && Obj.getURI(about);
      const cache = Option.getOrUndefined(
        yield* Capabilities.getAtomValueOption(AssistantCapabilities.CompanionChatCache),
      );
      // The unsaved chat a companion panel already shows for the object, so the panel shows the turn.
      const shown = uri === undefined ? undefined : cache?.[uri];
      if (Obj.instanceOf(Agent.Session, shown) && Obj.getDatabase(shown) === undefined) {
        return shown;
      }
      const chat = yield* createChat({ name });
      if (uri !== undefined && cache !== undefined) {
        yield* Capabilities.updateAtomValue(AssistantCapabilities.CompanionChatCache, (current) => ({
          ...current,
          [uri]: chat,
        }));
      }
      return chat;
    }).pipe(Effect.provideService(Capability.Service, manager), Effect.orDie),

  prepareSession: (session, about) =>
    Effect.gen(function* () {
      // As the chat's own UI does before its first request: the process reads the model off the chat, so a chat without
      // one is stamped with the model its picker would show.
      const preset = chatPreset(manager);
      if (!session.session?.model && preset) {
        Obj.update(session, (session) => {
          session.session = { ...session.session, model: preset.model };
        });
      }
      if (about === undefined) {
        return;
      }
      yield* bindChatContext({ chat: session, subject: about });
      const state = yield* Capabilities.getAtomValueOption(AssistantCapabilities.State);
      if (Option.isSome(state) && Agent.getCompanionSubject(session)?.id === about.id) {
        yield* Capabilities.updateAtomValue(AssistantCapabilities.State, (current) => ({
          ...current,
          currentChat: { ...current.currentChat, [Obj.getURI(about)]: Obj.getURI(session) },
        }));
      }
    }).pipe(
      Effect.provideService(Capability.Service, manager),
      Effect.provideService(Registry.Service, registry),
      Effect.orDie,
    ),

  sessionOptions: (session) => {
    const preset = chatPreset(manager);
    // The model is the chat's, so the provider has to be the one that serves THAT model rather than whichever the
    // settings now name: a chat outlives a provider change.
    const model = session.session?.model ?? preset?.model;
    const provider = model ? providerForModel(model, preset?.provider) : preset?.provider;
    return { ...(provider ? { provider } : {}), location: Agent.sessionLocation(session) };
  },
});

/**
 * The preset a chat's UI would run with. Absent settings (a host with no assistant UI) leaves the model unset, which is
 * the agent process's own default.
 */
const chatPreset = (manager: CapabilityManager.CapabilityManager) => {
  const [settings] = manager.getAll(AssistantCapabilities.Settings);
  const [atoms] = manager.getAll(Capabilities.AtomRegistry);
  const values = settings && atoms?.get(settings);
  // The bundled sidecar's presence is what makes `built-in` rather than `ollama` the live provider.
  return (
    values && defaultPreset(values, { hasBuiltIn: manager.getAll(AssistantCapabilities.OllamaManager).length > 0 })
  );
};
