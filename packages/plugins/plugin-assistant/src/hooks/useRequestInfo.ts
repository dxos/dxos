//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Effect from 'effect/Effect';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import { SessionConfig } from '@dxos/ai';
import * as Hooks from '@dxos/app-framework/Hooks';
import { type AiContext, offeredTools } from '@dxos/assistant';
import type * as Agent from '@dxos/compute/Agent';
import { useObject } from '@dxos/echo-react';
import { log } from '@dxos/log';

import { AssistantCapabilities, type AssistantSurface } from '#types';

import type { RequestInfo } from '../components/ChatDetails/ChatDetails.tsx';
import { toToolDefinition } from '../components/ChatDetails/context-window.ts';
import { useActiveSkills } from './useSkillRegistry.ts';

export type UseRequestInfoProps = {
  chat: Agent.Session;
  context?: AiContext.Binder;
  chatModel?: AssistantSurface.ChatDetailsModel;
};

/**
 * What a chat's requests send beside its conversation, read from the settings and the tools themselves. It is
 * `undefined` while that loads, and for a chat run by an engine or an agent that does not say what it sends.
 */
export const useRequestInfo = ({ chat, context, chatModel }: UseRequestInfoProps): RequestInfo | undefined => {
  const settings = Hooks.useAtomCapability(AssistantCapabilities.Settings);
  const [codeModeRequest] = Hooks.useCapabilities(AssistantCapabilities.CodeModeRequest);
  const contributed = Hooks.useCapabilities(AssistantCapabilities.AgentTurnProducer).length > 0;
  const [session] = useObject(chat, 'session');
  const known = !contributed && SessionConfig.harnessOf(session) === SessionConfig.COMPOSER_HARNESS;
  const { codeMode, steps, supervisor, parallelThreads: threads } = settings;
  // A skill enabled or disabled changes the conversation's tools.
  const skills = useActiveSkills({ context });

  const infoAtom = useMemo(() => {
    const harness = offeredTools({ steps, supervisor, threads });
    const load = async (): Promise<RequestInfo | undefined> => {
      if (!known) {
        return undefined;
      }
      if (codeMode && codeModeRequest) {
        const { tools, instructionsBudget } = await codeModeRequest();
        return { tools: [...tools, ...harness].map(toToolDefinition), instructionsBudget };
      }
      const tools = await chatModel?.getTools?.();
      return tools && { tools: [...Object.values(tools), ...harness].map(toToolDefinition) };
    };
    return Atom.make(
      Effect.tryPromise(load).pipe(
        Effect.catch((error) => Effect.sync(() => log.warn('tool definitions unavailable', { error }))),
      ),
    );
  }, [known, codeMode, codeModeRequest, steps, supervisor, threads, chatModel, skills]);

  return AsyncResult.getOrElse(useAtomValue(infoAtom), () => undefined) ?? undefined;
};
