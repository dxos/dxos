//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import { type ComponentProps } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import { Sequence } from '@dxos/conductor';
import { Obj } from '@dxos/echo';
import { EID } from '@dxos/keys';
import * as SpaceSurface from '@dxos/plugin-space/SpaceSurface';
import * as Position from '@dxos/util/Position';

import { ChatContextPanel } from '#components';
import {
  AgentArticle,
  AgentProperties,
  ChatArticle,
  ChatCard,
  ChatCompanion,
  ChatDialog,
  IntegrationPrompt,
  ObjectCardSurface,
  PluginPrompt,
  PluginUrlPrompt,
  QuestionSurface,
  SessionProperties,
  SpaceAssistantSettings,
  SpaceHomePrompt,
  ThreadCard,
} from '#containers';
import { AssistantSurface } from '#types';

import { ASSISTANT_COMPANION_VARIANT, ASSISTANT_DIALOG, SPACE_SETTINGS_TYPE } from '../constants.ts';
import { AssistantNamespace } from '../namespace.ts';
import {
  AssistantSettingsSurface,
  InvocationsSurface,
  SpaceHomeSuggestionsSurface,
  TracePanelSurface,
  TriggerStatusSurface,
} from './AssistantSurfaces.tsx';

const isUnprovisionedAssistantCompanion = (data: { subject?: unknown; variant?: unknown }) =>
  data.subject == null && data.variant === ASSISTANT_COMPANION_VARIANT;

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'pluginSettings',
        filter: AppSurface.settings(AppSurface.Article, AssistantNamespace.key),
        component: AssistantSettingsSurface,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'spaceSettings',
        filter: AppSurface.literal(AppSurface.Article, SPACE_SETTINGS_TYPE),
        component: ToolkitHooks.unlessReadOnly(SpaceAssistantSettings),
      }),
      Surface.create({
        id: 'chatContext',
        filter: Surface.makeFilter(AssistantSurface.ChatDetails),
        component: ToolkitHooks.unlessReadOnly(ChatContextPanel),
        props: ({ data: { chat, db, context, chatModel } }) => ({ chat, db, context, chatModel }),
        position: Position.first,
      }),
      Surface.create({
        id: 'spaceHomePrompt',
        filter: Surface.makeFilter(SpaceSurface.SpaceHomePinBottom),
        component: ToolkitHooks.unlessReadOnly(SpaceHomePrompt),
        props: ({ data: { space } }) => ({ space }),
      }),
      Surface.create({
        id: 'spaceHomeSuggestions',
        filter: Surface.makeFilter(SpaceSurface.SpaceHomeContent),
        position: Position.last,
        component: ToolkitHooks.unlessReadOnly(SpaceHomeSuggestionsSurface),
        props: ({ data: { space } }) => ({ space }),
      }),
      Surface.create({
        id: 'chat',
        filter: AppSurface.object(
          AppSurface.Article,
          Agent.Session,
          (data) => data.variant !== ASSISTANT_COMPANION_VARIANT,
        ),
        component: ChatArticle,
        props: ({ role, ref, data: { subject, attendableId, nodeId } }) => ({
          role,
          subject,
          attendableId,
          nodeId,
          ref,
        }),
      }),
      Surface.create({
        id: 'agent',
        filter: AppSurface.object(AppSurface.Article, Agent.Agent),
        component: ToolkitHooks.unlessReadOnly(AgentArticle),
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'objectProperties',
        filter: AppSurface.object(AppSurface.ObjectProperties, Agent.Agent),
        component: ToolkitHooks.unlessReadOnly(AgentProperties),
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'sessionProperties',
        filter: AppSurface.object(AppSurface.ObjectProperties, Agent.Session),
        component: ToolkitHooks.unlessReadOnly(SessionProperties),
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'companionChat',
        filter: Surface.makeFilter(
          AppSurface.Article,
          (data) =>
            Obj.isObject(data.companionTo) &&
            (Obj.instanceOf(Agent.Session, data.subject) || isUnprovisionedAssistantCompanion(data)),
        ),
        component: ToolkitHooks.unlessReadOnly(ChatCompanion),
        props: ({ role, ref, data: { subject, attendableId, nodeId, companionTo } }) => ({
          role,
          // An unprovisioned companion's node carries `null`; the chat tree reads a missing chat as `undefined`.
          subject: subject ?? undefined,
          attendableId,
          nodeId,
          companionTo,
          ref,
        }),
      }),
      Surface.create({
        id: 'companionInvocations',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, 'invocations'),
          AppSurface.oneOf(
            AppSurface.companion(AppSurface.Article, Sequence.Sequence),
            AppSurface.companion(AppSurface.Article, Instructions.Instructions),
          ),
        ),
        component: ToolkitHooks.unlessReadOnly(InvocationsSurface),
        props: ({ role, data: { companionTo } }) => ({ role, companionTo }),
      }),
      Surface.create({
        id: ASSISTANT_DIALOG,
        filter: AppSurface.component<ComponentProps<typeof ChatDialog>>(AppSurface.Dialog, ASSISTANT_DIALOG),
        component: ToolkitHooks.unlessReadOnly(ChatDialog),
        props: ({ data: { props } }) => ({ ...props }),
      }),
      Surface.create({
        id: 'trace',
        filter: Surface.makeFilter(AppSurface.deckCompanion('trace')),
        component: ToolkitHooks.unlessReadOnly(TracePanelSurface),
      }),
      Surface.create({
        id: 'integrationPrompt',
        filter: Surface.makeFilter(AssistantSurface.ChatSurface, (data) => data.role === 'integration-prompt'),
        component: ToolkitHooks.unlessReadOnly(IntegrationPrompt),
        // `data.data` is model-supplied JSON, so every field is narrowed and blanks dropped.
        props: ({ data }) => ({
          service: nonBlank(data.data?.service),
          scopes: Array.isArray(data.data?.scopes)
            ? data.data.scopes.map(nonBlank).filter((scope): scope is string => scope !== undefined)
            : undefined,
          reason: nonBlank(data.data?.reason),
        }),
      }),
      Surface.create({
        id: 'pluginPrompt',
        filter: Surface.makeFilter(AssistantSurface.ChatSurface, (data) => data.role === 'plugin-prompt'),
        component: ToolkitHooks.unlessReadOnly(PluginPrompt),
        // `data.data` is model-supplied JSON (untyped); narrow `plugin` before use.
        props: ({ data }) => ({ plugin: typeof data.data?.plugin === 'string' ? data.data.plugin : undefined }),
      }),
      Surface.create({
        id: 'pluginUrlPrompt',
        filter: Surface.makeFilter(AssistantSurface.ChatSurface, (data) => data.role === 'plugin-url-prompt'),
        component: ToolkitHooks.unlessReadOnly(PluginUrlPrompt),
        // `data.data` is model-supplied JSON (untyped); narrow before use.
        props: ({ data }) => ({ url: nonBlank(data.data?.url), name: nonBlank(data.data?.name) }),
      }),
      // `<surface role='card' data='{"id":"echo://…"}'>`: the object as its card.
      Surface.create({
        id: 'objectCard',
        filter: Surface.makeFilter(
          AssistantSurface.ChatSurface,
          (data) => data.role === 'card' && EID.tryParse(nonBlank(data.data?.id) ?? '') !== undefined,
        ),
        component: ObjectCardSurface,
        props: ({ data }) => ({ id: nonBlank(data.data?.id) }),
      }),
      Surface.create({
        id: 'card.chat',
        filter: AppSurface.object(AppSurface.CardContent, Agent.Session),
        component: ChatCard,
        props: ({ role, data: { subject } }) => ({ role, subject }),
      }),
      Surface.create({
        id: 'threadCard',
        filter: Surface.makeFilter(AssistantSurface.ThreadCard),
        component: ThreadCard,
        props: ({ data }) => data,
      }),
      Surface.create({
        id: 'question',
        filter: Surface.makeFilter(AssistantSurface.ChatSurface, (data) => data.role === 'question'),
        component: QuestionSurface,
        // `data.data` is model-supplied JSON (untyped); narrow the ids before use.
        props: ({ data }) => ({ task: nonBlank(data.data?.task), question: nonBlank(data.data?.question) }),
      }),
      Surface.create({
        id: 'triggerStatus',
        filter: Surface.makeFilter(AppSurface.StatusIndicator),
        component: ToolkitHooks.unlessReadOnly(TriggerStatusSurface),
      }),
    ]),
  ),
);

/** A model-supplied string, or undefined when it is absent or blank. */
const nonBlank = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
