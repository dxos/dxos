//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useRef, useState } from 'react';

import { Type } from '@dxos/echo';
import { Check } from '@dxos/permission';
import { Listbox } from '@dxos/react-ui-list';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tabs from '@dxos/react-ui/Tabs';

import { describeType } from '#components';

import {
  type AccessModel,
  type Holder,
  type Holding,
  ReadObject,
  check,
  explain,
  groupsOf,
  holdersOf,
  holdingOf,
  holdingsOf,
  requirementOf,
} from './access.ts';
import * as Gateway from './Gateway.ts';
import { type Explain } from './ItemView.tsx';
import { pathsFrom } from './membership.ts';
import {
  ActorCard,
  ActorRow,
  CredentialCard,
  GrantPill,
  GroupCard,
  GroupRow,
  Section,
  ServiceCard,
  ServicePill,
  Verdict,
  WorkspaceOperationRow,
  count,
  describeMembers,
  givenTo,
  resourceName,
  shortName,
  systemsOf,
} from './parts.tsx';
import { type Goto, type Reader, facetTargetOf, nameOf, workspaceObject } from './view.ts';
import { type Actor, type ActorKind, type Group } from './workspace.ts';

export type AccessTabProps = {
  model: AccessModel;
  /** The actor whose access is shown, which is the one the graph is viewed as. */
  actor?: Actor;
  onActorChange: (actor: string | undefined) => void;
  readers: Readonly<Record<string, readonly Reader[]>>;
  /** A question the other tab asked, answered at the head of the permissions. */
  explain?: Explain;
  /** The credential the other tab pointed at. */
  credential?: string;
  onGoto: (goto: Goto) => void;
};

type AnswerProps = {
  model: AccessModel;
  actor: Actor;
  result: Check.Result;
  /** Which of the checks refused, where more than one was made. */
  denial?: string;
  onGoto: (goto: Goto) => void;
};

/** The answer of a check: the grant that allows it, or a refusal that says why on hover. */
const Answer = ({ model, actor, result, denial = '', onGoto }: AnswerProps) => {
  if (Check.isAllowed(result)) {
    const [grant] = result.chain;
    const holding = grant && holdingOf(model, actor, grant);
    return (
      <Flex gap='xs' align='center' classNames='min-w-0' data-answer='allowed'>
        <Verdict allowed />
        {holding && <GrantPill model={model} holding={holding} onGoto={onGoto} />}
      </Flex>
    );
  }
  return (
    <Flex align='center' classNames='min-w-0' data-answer='denied'>
      <Verdict allowed={false} title={`Denied: ${denial}${Check.describeReason(result.reason)}`} />
    </Flex>
  );
};

const holderName = ({ id, group, actor }: Holder): string => group?.name ?? actor?.name ?? id;

const describeHolders = (model: AccessModel, resource: string): string => {
  const holders = holdersOf(model, resource);
  return holders.length > 0 ? `Given to ${holders.map(holderName).join(', ')}` : 'Given to nobody';
};

type ExplainedProps = Pick<AccessTabProps, 'model' | 'explain' | 'onGoto'> & { actor: Actor };

/** The answer to the question the other tab asked: each check it comes to, made by the permission package. */
const Explained = ({ model, actor, explain: asked, onGoto }: ExplainedProps) => {
  if (!asked) {
    return null;
  }
  const { workspace } = model;
  const rows: { label: string; need: string; holders: string; result: Check.Result }[] = [];
  let title = '';
  if (asked.kind === 'facet') {
    const object = workspaceObject(model, asked.object);
    const target = object && facetTargetOf(object, asked.facet);
    title = `May ${actor.name} read the ${shortName(asked.facet)} facet of ${nameOf(model, asked.object)}?`;
    if (target) {
      rows.push({
        label: resourceName(workspace, target.resource),
        need: `/data/read/facet where .args.facet is ${shortName(asked.facet)}`,
        holders: describeHolders(model, target.resource),
        result: explain(model, actor, 'read', target),
      });
    }
  } else {
    title = `May ${actor.name} read ${shortName(asked.typename)} objects?`;
    for (const resource of workspace.resourcesOfType(asked.typename)) {
      rows.push({
        label: resourceName(workspace, resource),
        need: `/data/read/object where .args.type is ${shortName(asked.typename)}`,
        holders: describeHolders(model, resource),
        result: check(model, actor, requirementOf(ReadObject), { resource, type: asked.typename }),
      });
    }
  }
  return (
    <Section title='Asked' icon='ph--question--regular' note={title} testId='company.access.explained'>
      <ul className='flex flex-col gap-1 text-xs'>
        {rows.map(({ label, need, holders, result }) => (
          <li key={label} className='grid grid-cols-[9rem_minmax(0,1fr)] gap-x-2' title={`Needs ${need}. ${holders}`}>
            <span className='truncate'>{label}</span>
            <Answer model={model} actor={actor} result={result} onGoto={onGoto} />
            {Check.isDenied(result) && (
              <span className='col-start-2 truncate font-mono text-fg-subtle'>needs {need}</span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
};

type PermissionsProps = {
  model: AccessModel;
  holdings: readonly Holding[];
  onGoto: (goto: Goto) => void;
  testId?: string;
};

/** Grants as pills, those of each service together. */
const Permissions = ({ model, holdings, onGoto, testId = 'company.access.permissions' }: PermissionsProps) => (
  <div className='flex flex-col gap-2 text-xs' data-testid={testId}>
    {systemsOf(model.workspace, holdings).map((system) => (
      <div key={system} className='flex flex-col gap-1' data-system={system}>
        <h4 className='flex'>
          <ServicePill name={system} />
        </h4>
        <div className='flex flex-wrap gap-1'>
          {holdings
            .filter(({ scope }) => model.workspace.findResource(scope.resource)?.system === system)
            .map((holding) => (
              <GrantPill key={holding.grant.id} model={model} holding={holding} onGoto={onGoto} />
            ))}
        </div>
      </div>
    ))}
  </div>
);

type MatrixProps = Pick<AccessTabProps, 'model' | 'actor' | 'readers' | 'onActorChange'> & {
  kinds: readonly ActorKind[];
};

/** Who reads what: an actor on each row and a type in each column, filled where all is read and ringed where some is. */
const Matrix = ({ model, actor: selected, readers, onActorChange, kinds }: MatrixProps) => {
  const { objectTypes, actors } = model.workspace;
  const types = useMemo(
    () => objectTypes.map((type) => describeType(objectTypes, Type.getTypename(type))),
    [objectTypes],
  );
  return (
    <table className='text-xs' data-testid='company.access.matrix'>
      <thead>
        <tr>
          <th />
          {types.map(({ typename, name, icon, hue }) => (
            <th key={typename} className='w-7 py-1 text-center font-normal' title={name}>
              <Icon.Icon icon={icon ?? 'ph--cube--regular'} hue={hue} size='xs' />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {actors
          .filter(({ kind }) => kinds.includes(kind))
          .map((actor) => (
            <tr
              key={actor.id}
              className={actor.id === selected?.id ? 'bg-hover-surface' : undefined}
              onClick={() => onActorChange(actor.id)}
            >
              <td className='py-0.5 pe-3'>
                <div className='w-56'>
                  <ActorRow actor={actor} />
                </div>
              </td>
              {types.map(({ typename, name }) => {
                const reader = readers[typename]?.find((entry) => entry.actor.id === actor.id);
                const state = !reader ? 'none' : reader.visible === reader.total ? 'all' : 'some';
                return (
                  <td
                    key={typename}
                    className='w-7 text-center'
                    data-reads={state}
                    title={`${actor.name} reads ${reader ? `${reader.visible} of ${reader.total}` : 'no'} ${name} objects`}
                  >
                    <span
                      className={
                        state === 'all'
                          ? 'inline-block size-2 rounded-full bg-accent-bg'
                          : state === 'some'
                            ? 'inline-block size-2 rounded-full outline-dashed outline-1 outline-fg-subtle'
                            : 'inline-block size-0.5 rounded-full bg-separator'
                      }
                    />
                  </td>
                );
              })}
            </tr>
          ))}
      </tbody>
    </table>
  );
};

type ServicesProps = {
  model: AccessModel;
  actor?: Actor;
  onGoto: (goto: Goto) => void;
};

/** What each service lets be asked of it, what each call requires, and whether the chosen actor may make it. */
const Services = ({ model, actor, onGoto }: ServicesProps) => (
  <div
    className='grid grid-cols-[repeat(auto-fill,minmax(26rem,1fr))] items-start gap-2'
    data-testid='company.access.services'
  >
    {model.workspace.mounts.map((mount) => (
      <ServiceCard key={mount.name} mount={mount}>
        <ul className='flex flex-col gap-1 pt-1 text-xs'>
          {Gateway.operations(model.workspace, mount.source).map((operation) => {
            const resources = Gateway.resourcesOf(model, operation);
            const calls = actor ? resources.map(({ id }) => Gateway.explain(model, actor, operation, id)) : [];
            const permitted = calls.filter((call) => call.permitted);
            const shown = permitted[0] ?? calls[0];
            return (
              <li
                key={operation.name}
                className={actor ? 'grid grid-cols-[minmax(0,1fr)_3.5rem_13rem] items-center gap-x-2' : undefined}
                data-testid='company.access.operation'
                data-operation={operation.name}
                data-permitted={actor ? permitted.length > 0 : undefined}
              >
                <WorkspaceOperationRow operation={operation.operation} service={operation} />
                {actor && shown && (
                  <>
                    <span
                      className='truncate text-end text-fg-subtle'
                      title={`${permitted.length} of ${count(resources.length, operation.argument)}`}
                    >
                      {permitted.length} of {resources.length}
                    </span>
                    <Answer
                      model={model}
                      actor={actor}
                      result={shown.answer}
                      denial={
                        shown.requirements.every(({ result }) => Check.isAllowed(result))
                          ? `the call is allowed, the data is not (/data/${operation.effect}): `
                          : ''
                      }
                      onGoto={onGoto}
                    />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </ServiceCard>
    ))}
  </div>
);

const Vault = ({ model, focused }: { model: AccessModel; focused?: string }) => {
  const focusedRef = useRef<HTMLLIElement>(null);
  useEffect(() => focusedRef.current?.scrollIntoView({ block: 'nearest' }), [focused]);
  return (
    <ul className='flex flex-col gap-2' data-testid='company.access.vault'>
      {model.workspace.credentials.map((credential) => (
        <li
          key={credential.id}
          ref={credential.id === focused ? focusedRef : undefined}
          className={`rounded-sm outline outline-1 ${
            credential.id === focused ? 'outline-focus' : 'outline-separator-subtle'
          }`}
          data-testid='company.access.credential'
          data-credential={credential.id}
        >
          <CredentialCard credential={credential} />
        </li>
      ))}
    </ul>
  );
};

type Section = 'people' | 'agents' | 'groups' | 'services';

const SECTIONS: readonly { value: Section; label: string; icon: string; kinds: readonly ActorKind[] }[] = [
  { value: 'people', label: 'People', icon: 'ph--users--regular', kinds: ['person'] },
  { value: 'agents', label: 'Agents', icon: 'ph--robot--regular', kinds: ['agent', 'service'] },
  { value: 'groups', label: 'Groups', icon: 'ph--users-three--regular', kinds: [] },
  { value: 'services', label: 'Services', icon: 'ph--plugs--regular', kinds: [] },
];

const AGENT_HEADINGS: Readonly<Record<ActorKind, string>> = {
  person: 'People',
  agent: 'Agents',
  service: 'Service accounts',
};

const isSection = (value: string): value is Section => SECTIONS.some((section) => section.value === value);

const sectionOf = (actor?: Actor): Section => (actor && actor.kind !== 'person' ? 'agents' : 'people');

type ActorsProps = Pick<AccessTabProps, 'model' | 'actor' | 'onActorChange'> & { kinds: readonly ActorKind[] };

/** The actors of some kinds, one of which is the one the graph is viewed as. */
const Actors = ({ model, actor, onActorChange, kinds }: ActorsProps) => {
  const items = useMemo(
    () =>
      model.workspace.actors
        .filter(({ kind }) => kinds.includes(kind))
        .map(({ id, name, title }) => ({ value: id, label: name, description: title })),
    [model, kinds],
  );
  return (
    <Listbox.Root
      size='sm'
      items={items}
      value={actor && kinds.includes(actor.kind) ? actor.id : ''}
      onValueChange={onActorChange}
      onDeselect={() => onActorChange(undefined)}
    >
      <Listbox.Content aria-label='Actors' data-testid='company.access.actors'>
        {kinds.map((kind) => (
          <Listbox.ItemGroup key={kind}>
            {kinds.length > 1 && <Listbox.ItemGroupLabel>{AGENT_HEADINGS[kind]}</Listbox.ItemGroupLabel>}
            {model.workspace.actors
              .filter((entry) => entry.kind === kind)
              .map((entry) => (
                <Listbox.Item
                  key={entry.id}
                  id={entry.id}
                  classNames='px-2 [--dx-item-columns:minmax(0,1fr)]!'
                  data-testid='company.access.actor'
                >
                  <ActorRow actor={entry} />
                </Listbox.Item>
              ))}
          </Listbox.ItemGroup>
        ))}
      </Listbox.Content>
    </Listbox.Root>
  );
};

type GroupRowsProps = {
  model: AccessModel;
  groups: readonly Group[];
  /** Who is in the groups, for each of which its row says through which others. */
  member?: Actor;
  selected?: string;
  onSelect: (id: string) => void;
};

/** Groups as rows, of a member each with the groups it is held through. */
const GroupRows = ({ model, groups, member, selected, onSelect }: GroupRowsProps) => {
  const paths = useMemo(() => (member ? pathsFrom(model.workspace.groups, member.id) : undefined), [model, member]);
  return (
    <ul className='flex flex-col gap-0.5 text-xs'>
      {groups.map((group) => (
        <li key={group.id}>
          <GroupRow
            model={model}
            group={group}
            through={paths?.get(group.id)?.slice(0, -1)}
            selected={group.id === selected}
            onSelect={() => onSelect(group.id)}
          />
        </li>
      ))}
      {groups.length === 0 && <li className='text-fg-subtle'>A member of no group.</li>}
    </ul>
  );
};

type MembersProps = {
  model: AccessModel;
  members: readonly string[];
  onGroup: (id: string) => void;
  onActor: (actor: Actor) => void;
};

/** Groups and actors by id, each of which opens. */
const Members = ({ model, members, onGroup, onActor }: MembersProps) => (
  <ul className='flex flex-col gap-0.5 text-xs'>
    {members.map((id) => {
      const inner = model.workspace.findGroup(id);
      const actor = model.workspace.findActor(id);
      return (
        <li key={id}>
          {inner && (
            <GroupRow model={model} group={inner} testId='company.access.member-group' onSelect={() => onGroup(id)} />
          )}
          {actor && <ActorRow actor={actor} testId='company.access.member' onSelect={() => onActor(actor)} />}
        </li>
      );
    })}
  </ul>
);

/**
 * Who may do what, in four parts: the people, the agents and service accounts, the groups they are in, and the
 * services with the credentials the gateway calls them with.
 */
export const AccessTab = ({
  model,
  actor,
  onActorChange,
  readers,
  explain: asked,
  credential,
  onGoto,
}: AccessTabProps) => {
  const { workspace } = model;
  const [section, setSection] = useState<Section>(credential ? 'services' : sectionOf(actor));
  const [groupId, setGroupId] = useState<string>();
  useEffect(() => {
    if (actor) {
      setSection(sectionOf(actor));
    }
  }, [actor?.id]);
  useEffect(() => {
    if (credential) {
      setSection('services');
    }
  }, [credential]);

  const kinds = SECTIONS.find(({ value }) => value === section)?.kinds ?? [];
  const shown = actor && kinds.includes(actor.kind) ? actor : undefined;
  const holdings = useMemo(() => (shown ? holdingsOf(model, shown) : []), [model, shown]);
  const group = workspace.groups.find(({ id }) => id === groupId) ?? workspace.groups[0];
  const parents = workspace.groups.filter(({ members }) => group && members.includes(group.id));
  const given = useMemo(() => (group ? givenTo(model, group) : []), [model, group]);
  const inherited = useMemo(
    () => (group ? holdingsOf(model, group).filter(({ held }) => held.kind === 'group') : []),
    [model, group],
  );
  const openGroup = (id: string) => {
    setGroupId(id);
    setSection('groups');
  };
  const openActor = (entry: Actor) => {
    onActorChange(entry.id);
    setSection(sectionOf(entry));
  };

  return (
    <Tabs.Root
      orientation='horizontal'
      value={section}
      onValueChange={(value) => isSection(value) && setSection(value)}
      classNames='dx-base-surface flex h-full flex-col overflow-hidden'
      data-testid='company.access'
    >
      <Tabs.List classNames='shrink-0 border-b border-separator px-2 py-1'>
        {SECTIONS.map(({ value, label, icon }) => (
          <Tabs.Trigger key={value} value={value} data-testid={`company.access.section.${value}`}>
            <Icon.Icon icon={icon} size='sm' />
            <span>{label}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>

      {(section === 'people' || section === 'agents') && (
        <div className='grid grow grid-cols-[18rem_minmax(26rem,38rem)_minmax(0,1fr)] overflow-hidden'>
          <ScrollArea.Root orientation='vertical' classNames='h-full border-e border-separator'>
            <ScrollArea.Viewport classNames='px-2 py-1'>
              <Actors model={model} actor={actor} onActorChange={onActorChange} kinds={kinds} />
            </ScrollArea.Viewport>
          </ScrollArea.Root>

          <ScrollArea.Root orientation='vertical' classNames='h-full border-e border-separator'>
            <ScrollArea.Viewport>
              {shown && (
                <div className='border-b border-separator'>
                  <ActorCard actor={shown} />
                </div>
              )}
              {shown && <Explained model={model} actor={shown} explain={asked} onGoto={onGoto} />}
              {shown && (
                <Section
                  title='Groups'
                  icon='ph--users-three--regular'
                  note={`${groupsOf(workspace, shown).length} that ${shown.name} is in, directly or through another`}
                  testId='company.access.groups'
                >
                  <GroupRows model={model} groups={groupsOf(workspace, shown)} member={shown} onSelect={openGroup} />
                </Section>
              )}
              {shown && (
                <Section
                  title='Permissions'
                  icon='ph--shield-check--regular'
                  note={`${holdings.length} grants; each says how it is held`}
                >
                  <Permissions model={model} holdings={holdings} onGoto={onGoto} />
                </Section>
              )}
              <Section title='Who reads what' icon='ph--table--regular' note='filled: every object · ringed: some'>
                <Matrix model={model} actor={shown} readers={readers} onActorChange={onActorChange} kinds={kinds} />
              </Section>
            </ScrollArea.Viewport>
          </ScrollArea.Root>

          <ScrollArea.Root orientation='vertical' classNames='h-full'>
            <ScrollArea.Viewport classNames='max-w-[56rem]'>
              {shown ? (
                <Section
                  title='Operations'
                  icon='ph--plugs--regular'
                  note={`what ${shown.name} may call; the gateway checks each call`}
                >
                  <Services model={model} actor={shown} onGoto={onGoto} />
                </Section>
              ) : (
                <p className='px-3 py-2 text-xs text-fg-subtle'>
                  Choose one to see its groups, the grants it holds and the operations it may call.
                </p>
              )}
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </div>
      )}

      {section === 'groups' && (
        <div className='grid grow grid-cols-[minmax(24rem,34rem)_minmax(0,1fr)] overflow-hidden'>
          <ScrollArea.Root orientation='vertical' classNames='h-full border-e border-separator'>
            <ScrollArea.Viewport>
              <Section
                title='Groups'
                icon='ph--users-three--regular'
                note='owned by HALO; a group reaches a service by its grants'
                testId='company.access.groups'
              >
                <GroupRows model={model} groups={workspace.groups} selected={group?.id} onSelect={setGroupId} />
              </Section>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
          <ScrollArea.Root orientation='vertical' classNames='h-full'>
            <ScrollArea.Viewport classNames='max-w-[56rem]'>
              {group && (
                <>
                  <div className='border-b border-separator'>
                    <GroupCard group={group} />
                  </div>
                  <Section
                    title='Members'
                    icon='ph--users--regular'
                    note={describeMembers(workspace, group)}
                    testId='company.access.members'
                  >
                    <Members model={model} members={group.members} onGroup={setGroupId} onActor={openActor} />
                  </Section>
                  {parents.length > 0 && (
                    <Section title='Member of' icon='ph--users-three--regular' testId='company.access.parents'>
                      <Members
                        model={model}
                        members={parents.map(({ id }) => id)}
                        onGroup={setGroupId}
                        onActor={openActor}
                      />
                    </Section>
                  )}
                  <Section
                    title='Permissions'
                    icon='ph--shield-check--regular'
                    note='what was given to this group, which every member holds'
                    testId='company.access.given'
                  >
                    <Permissions model={model} holdings={given} onGoto={onGoto} />
                  </Section>
                  {inherited.length > 0 && (
                    <Section
                      title='Through other groups'
                      icon='ph--shield-check--regular'
                      note='what was given to a group this one is in'
                      testId='company.access.inherited'
                    >
                      <Permissions
                        model={model}
                        holdings={inherited}
                        onGoto={onGoto}
                        testId='company.access.permissions.inherited'
                      />
                    </Section>
                  )}
                </>
              )}
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </div>
      )}

      {section === 'services' && (
        <div className='grid grow grid-cols-[minmax(0,1fr)_minmax(22rem,30rem)] overflow-hidden'>
          <ScrollArea.Root orientation='vertical' classNames='h-full border-e border-separator'>
            <ScrollArea.Viewport>
              <Section title='Services' icon='ph--plugs--regular' note='what each lets be asked of it'>
                <Services model={model} onGoto={onGoto} />
              </Section>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
          <ScrollArea.Root orientation='vertical' classNames='h-full'>
            <ScrollArea.Viewport classNames='max-w-[56rem]'>
              <Section title='Credentials' icon='ph--vault--regular' note='the vault'>
                <p className='pb-2 text-xs text-fg-subtle' data-testid='company.access.vault-note'>
                  Held by the gateway and never shown to a person or an agent. Nobody is granted a credential: actors
                  are granted operations, and the gateway attaches the credential when it makes the call.
                </p>
                <Vault model={model} focused={credential} />
              </Section>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </div>
      )}
    </Tabs.Root>
  );
};
