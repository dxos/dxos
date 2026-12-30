//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { type PropsWithChildren, useMemo } from 'react';

import * as ObjectCombobox from '@dxos/app-toolkit/ObjectCombobox';
import { type AiContext } from '@dxos/assistant';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import type * as Agent from '@dxos/compute/Agent';
import type * as Skill from '@dxos/compute/Skill';
import { type Database, Obj } from '@dxos/echo';
import { Listbox } from '@dxos/react-ui-list';
import * as Accordion from '@dxos/react-ui/Accordion';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Theme from '@dxos/react-ui/Theme';
import type * as Util from '@dxos/react-ui/Util';
import { type Message } from '@dxos/types';

import { getSkillId, useActiveSkills, useContextObjects, useSkillHandlers } from '#hooks';
import { type AssistantSurface } from '#types';

import { selectThread } from '../../chat-model/trajectory-view.ts';
import { AssistantNamespace } from '../../namespace.ts';
import {
  type ComputeContextWindowInput,
  type ContextWindowBreakdown,
  computeContextWindow,
  formatContextWindowSummary,
} from './context-window.ts';
import { ContextWindowGraphic } from './ContextWindowGraphic.tsx';
import { selectLastRequest } from './last-request.ts';

const DEFAULT_OBJECT_ICON = 'ph--cube--regular';

export type ChatDetailsSectionProps = Util.ThemedClassName<
  PropsWithChildren<{
    title: string;
    icon?: string;
    count?: string | number;
    defaultOpen?: boolean;
    testId?: string;
  }>
>;

export const ChatDetailsSection = ({
  classNames,
  icon,
  title,
  count,
  defaultOpen = true,
  testId,
  children,
}: ChatDetailsSectionProps) => (
  <Accordion.Root border={false} defaultValue={defaultOpen ? [SECTION] : []} classNames={classNames}>
    <Accordion.Item value={SECTION} data-testid={testId}>
      <Accordion.ItemTrigger icon={icon} classNames='text-sm text-fg-muted'>
        {title}
        {count !== undefined && <span className='ms-2 text-fg-subtle'>{count}</span>}
      </Accordion.ItemTrigger>
      <Accordion.ItemContent>{children}</Accordion.ItemContent>
    </Accordion.Item>
  </Accordion.Root>
);

const SECTION = 'section';

/** What the chat's requests send beside its conversation, as far as it is known. */
export type RequestInfo = Pick<ComputeContextWindowInput, 'tools' | 'instructionsBudget'>;

export type ChatContextSectionProps = {
  chat?: Agent.Session;
  db: Database.Database;
  context: AiContext.Binder;
  chatModel?: AssistantSurface.ChatDetailsModel;
  messages?: readonly Message.Message[];
  request?: RequestInfo;
};

/** What fills the model's context window for the last request of the chat (or of `messages`), kept up to date. */
export const useContextWindowBreakdown = ({
  chat,
  objects,
  skills,
  chatModel,
  messages,
  request,
}: {
  chat?: Agent.Session;
  objects: readonly Obj.Unknown[];
  skills: readonly Skill.Skill[];
  chatModel?: AssistantSurface.ChatDetailsModel;
  messages?: readonly Message.Message[];
  request?: RequestInfo;
}): ContextWindowBreakdown => {
  const breakdownAtom = useMemo(
    () =>
      Atom.make((get) => {
        const session = chat ? get(Obj.atom(chat)) : undefined;
        const instructionsDoc = session?.instructions ? get(Obj.atom(session.instructions)) : undefined;
        const instructionsBody = instructionsDoc?.text ? get(Obj.atom(instructionsDoc.text))?.content : undefined;
        const commandLines = (instructionsDoc?.commands ?? []).map(
          ({ sentinel, description, prompt }) =>
            `- \`${sentinel}\`${description ? ` (${description})` : ''}: ${prompt}`,
        );
        const instructions = [instructionsBody, ...commandLines].filter((line): line is string =>
          Boolean(line && line.trim()),
        );
        // Code mode states a form of the Skill Manager of its own, outside the budget.
        const stated =
          request?.instructionsBudget === undefined ? skills : skills.filter((skill) => !isSkillManager(skill));
        const skillInputs = stated.map((skill) => ({
          name: skill.name,
          description: skill.description,
          text: skill.instructions?.source ? get(Obj.atom(skill.instructions.source))?.content : undefined,
        }));
        const objectLines = objects.map((object) => {
          const snapshot = get(Obj.atom(object));
          const label = snapshot ? Obj.getLabel(snapshot) : Obj.getLabel(object);
          return `- ${Obj.getTypename(object)} ${Obj.getURI(object)}${label ? ` ${JSON.stringify(label)}` : ''}`;
        });
        const conversation = messages
          ? { messages }
          : chatModel
            ? toConversation(get(chatModel.trajectory), get(chatModel.messages), chatModel.threadId)
            : {};

        return computeContextWindow({
          model: session?.session?.model,
          instructions,
          skills: skillInputs,
          objects: objectLines,
          ...conversation,
          ...request,
        });
      }),
    [chat, objects, skills, chatModel, messages, request],
  );
  return useAtomValue(breakdownAtom);
};

const isSkillManager = (skill: Skill.Skill): boolean =>
  Obj.getMeta(skill).key?.replace(/^dxn:/, '') === SkillManagerSkill.key;

/** The thread's messages, the streamed ones the feed does not show yet included, split by its last request. */
const toConversation = (
  view: AssistantSurface.LaneView,
  streamed: readonly Message.Message[],
  thread: AssistantSurface.ChatDetailsModel['threadId'],
): Pick<ComputeContextWindowInput, 'messages' | 'laterMessages'> => {
  const stored = new Set(view.messages.map((message) => message.id));
  const merged = { ...view, messages: [...view.messages, ...streamed.filter((message) => !stored.has(message.id))] };
  const { messages, later } = selectLastRequest(selectThread(merged, thread), thread);
  return { messages, laterMessages: later };
};

export const ChatContextSection = ({ chat, db, context, chatModel, messages, request }: ChatContextSectionProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const { objects, onUpdateObject } = useContextObjects({ db, context });
  const activeSkills = useActiveSkills({ context });
  const { onUpdateSkill } = useSkillHandlers({ context });
  const skills = useMemo(() => [...activeSkills.values()], [activeSkills]);
  const breakdown = useContextWindowBreakdown({ chat, objects, skills, chatModel, messages, request });

  const contextItems = useMemo(
    () => [
      ...objects.map((object) => ({
        value: `object:${object.id}`,
        label: ObjectCombobox.objectLabel(object, t),
        icon: Obj.getIcon(object)?.icon ?? DEFAULT_OBJECT_ICON,
      })),
    ],
    [objects, t],
  );

  const skillItems = useMemo(
    () =>
      skills.map((skill) => ({ value: `skill:${getSkillId(skill)}`, label: skill.name, icon: 'ph--student--regular' })),
    [skills],
  );

  return (
    <>
      <ChatDetailsSection
        icon='ph--cube--regular'
        title={t('details.context.title')}
        count={contextItems.length}
        testId='assistant.details.context'
      >
        <Listbox.Root items={contextItems}>
          <Listbox.Content gutter='none'>
            {objects.map((object) => (
              <ContextRow
                key={object.id}
                id={`object:${object.id}`}
                removeLabel={t('remove-object.label')}
                onRemove={() => onUpdateObject(Obj.getURI(object), false)}
              />
            ))}
          </Listbox.Content>
        </Listbox.Root>
      </ChatDetailsSection>
      <ChatDetailsSection
        icon='ph--student--regular'
        title={t('details.skills.label')}
        count={skillItems.length}
        defaultOpen={false}
        testId='assistant.details.skills'
      >
        <Listbox.Root items={skillItems}>
          <Listbox.Content gutter='none'>
            {skills.map((skill: Skill.Skill) => (
              <ContextRow
                key={getSkillId(skill)}
                id={`skill:${getSkillId(skill)}`}
                removeLabel={t('remove-skill.label')}
                onRemove={() => onUpdateSkill(skill, false)}
              />
            ))}
          </Listbox.Content>
        </Listbox.Root>
      </ChatDetailsSection>
      <ChatDetailsSection
        icon='ph--chart-bar-horizontal--regular'
        title={t('details.context-window.title')}
        count={formatContextWindowSummary(breakdown)}
        testId='assistant.details.context-window'
      >
        <ContextWindowGraphic breakdown={breakdown} />
      </ChatDetailsSection>
    </>
  );
};

export type ChatContextPanelProps = {
  chat: Agent.Session;
  db?: Database.Database;
  context?: AiContext.Binder;
  chatModel?: AssistantSurface.ChatDetailsModel;
  messages?: readonly Message.Message[];
  /** What the chat's requests send beside its conversation; what is absent shows under `other`. */
  request?: RequestInfo;
};

export const ChatContextPanel = ({
  chat,
  db = Obj.getDatabase(chat),
  context,
  chatModel,
  messages,
  request,
}: ChatContextPanelProps) =>
  db && context ? (
    <ChatContextSection
      chat={chat}
      db={db}
      context={context}
      chatModel={chatModel}
      messages={messages}
      request={request}
    />
  ) : null;

type ContextRowProps = {
  id: string;
  removeLabel: Theme.Label;
  onRemove: () => void;
};

const ContextRow = ({ id, removeLabel, onRemove }: ContextRowProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  return (
    <Listbox.Item id={id} data-testid='assistant.details.context.item'>
      <Listbox.ItemIcon />
      <Listbox.ItemText />
      <Button.Root
        variant='ghost'
        icon='ph--x--regular'
        iconOnly
        label={Theme.toLocalizedString(removeLabel, t)}
        onClick={onRemove}
      />
    </Listbox.Item>
  );
};
