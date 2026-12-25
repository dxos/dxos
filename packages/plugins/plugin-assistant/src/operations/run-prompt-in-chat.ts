//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import { Principal } from '@dxos/permission';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { ContentBlock } from '@dxos/types';

import { AssistantCapabilities, AssistantEvents, AssistantOperation } from '#types';

import { defaultPreset, providerForModel } from '../chat-model/index.ts';
import { ChatNotSpecifiedError } from '../errors.ts';

const handler: Operation.WithHandler<typeof AssistantOperation.RunPromptInChat> =
  AssistantOperation.RunPromptInChat.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({
        chat: chatProp,
        companionTo,
        prompt,
        context,
        disposition,
        thread,
        wait,
        withhold,
      }) {
        // Activation first: the state and session providers this reads come from lazy modules that
        // otherwise activate only once the assistant UI has been opened, so a caller arriving through
        // an operation alone (an agent) would find them missing.
        const pluginManager = yield* Effect.serviceOption(Plugin.Service);
        yield* Option.match(pluginManager, {
          onNone: () => Effect.void,
          onSome: (manager) => manager.activate(AssistantEvents.Start),
        });
        const companion =
          chatProp === undefined && companionTo !== undefined
            ? yield* Operation.invoke(AssistantOperation.EnsureCompanionChat, { companionTo })
            : undefined;
        const chat = chatProp ?? companion?.chat;
        if (chat === undefined) {
          return yield* Effect.fail(new ChatNotSpecifiedError());
        }
        // As the companion's own submit does: a transient chat is persisted under its subject before
        // the first request, so the agent process can resolve a durable conversation feed and space.
        const db = companionTo !== undefined ? Obj.getDatabase(companionTo) : undefined;
        if (companionTo !== undefined && db && !Obj.getDatabase(chat)) {
          Agent.linkCompanion({ session: chat, subject: companionTo });
          yield* Operation.invoke(SpaceOperation.AddObject, { object: chat }, { spaceId: db.spaceId });
          yield* Operation.invoke(AssistantOperation.SetCurrentChat, { companionTo, chat });
          yield* Effect.promise(() => db.flush());
        }
        const preset = yield* chatPreset;
        // As the chat's own UI does before its first request: the process reads the model off the
        // chat, so a chat without one is stamped with the model its picker would show.
        if (!chat.session?.model && preset) {
          Obj.update(chat, (chat) => {
            chat.session = { ...chat.session, model: preset.model };
          });
        }
        // The model is the chat's, so the provider has to be the one that serves THAT model rather
        // than whichever the settings now name — a chat outlives a provider change.
        const model = chat.session?.model ?? preset?.model;
        const location = Agent.sessionLocation(chat);
        yield* Agent.open(chat, {
          provider: model ? providerForModel(model, preset?.provider) : preset?.provider,
          location,
          ...(withhold ? { authority: { principal: Principal.make(Obj.getURI(chat)), grants: [], withhold } } : {}),
        });
        // A plain string is submitted as-is so the default path keeps its existing shape; a stated
        // disposition or context needs the block form, which is the only place it can be carried.
        yield* Agent.submitPrompt(
          chat,
          disposition === undefined && context === undefined
            ? prompt
            : [
                ...(context === undefined ? [] : [ContentBlock.Text.make({ text: context, disposition: 'synthetic' })]),
                ContentBlock.Text.make({ text: prompt, disposition }),
              ],
          thread && { thread },
        );
        if (wait) {
          yield* Agent.waitForCompletion(chat);
        }
      }),
    ),
  );

/**
 * The preset the chat's UI would run with. Absent settings (a host with no assistant UI) leaves the
 * model unset, which is the agent process's own default.
 */
const chatPreset = Effect.gen(function* () {
  const settings = yield* Capabilities.getAtomValueOption(AssistantCapabilities.Settings);
  // The bundled sidecar's presence is what makes `built-in` rather than `ollama` the live provider.
  const ollama = yield* Capability.getOption(AssistantCapabilities.OllamaManager);
  return Option.match(settings, {
    onNone: () => undefined,
    onSome: (settings) => defaultPreset(settings, { hasBuiltIn: Option.isSome(ollama) }),
  });
});

export default handler;
