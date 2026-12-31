//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { Type } from '@dxos/echo';
import { Check } from '@dxos/permission';
import { Listbox } from '@dxos/react-ui-list';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Tag from '@dxos/react-ui/Tag';

import { describeType } from '#components';

import {
  type AccessModel,
  type Actor,
  type ActorKind,
  type Holder,
  type Holding,
  ReadObject,
  type Resource,
  type SystemName,
  check,
  explain,
  findActor,
  findGroup,
  findResource,
  groupsOf,
  holdersOf,
  holdingOf,
  holdingsOf,
  membersOf,
  requirementOf,
} from './access.ts';
import { OBJECT_TYPES } from './company.ts';
import * as Gateway from './Gateway.ts';
import { type Group } from './halo.ts';
import { type Explain } from './ItemView.tsx';
import { pathsFrom } from './membership.ts';
import { MOUNTS } from './mounts.ts';
import {
  ActorAvatar,
  GrantPill,
  KIND_LABELS,
  OperationName,
  Section,
  ServiceCard,
  StatusTag,
  SYSTEM_LABELS,
  SystemGlyph,
  groupName,
  resourceName,
  shortName,
} from './parts.tsx';
import { type Goto, type Reader, companyObject, facetTargetOf, nameOf, resourcesOf } from './view.ts';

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
  unavailable?: boolean;
  /** Which of the checks refused, where more than one was made. */
  denial?: string;
  onGoto: (goto: Goto) => void;
};

/** The answer of a check: the grant that allows it, or a refusal that says why on hover. */
const Answer = ({ model, actor, result, unavailable, denial = '', onGoto }: AnswerProps) => {
  if (Check.isAllowed(result)) {
    const [grant] = result.chain;
    const holding = grant && holdingOf(model, actor, grant);
    return (
      <Flex gap='xs' align='center' classNames='min-w-0' data-answer='allowed'>
        <Tag.Tag hue='success' classNames='shrink-0'>
          allowed
        </Tag.Tag>
        {unavailable && (
          <Tag.Tag hue='error' classNames='shrink-0' title='The gateway has no credential the service still takes'>
            not callable
          </Tag.Tag>
        )}
        {holding && <GrantPill model={model} holding={holding} onGoto={onGoto} />}
      </Flex>
    );
  }
  return (
    <Flex align='center' classNames='min-w-0' data-answer='denied'>
      <Tag.Tag hue='error' classNames='shrink-0' title={`${denial}${Check.describeReason(result.reason)}`}>
        denied
      </Tag.Tag>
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
  const rows: { label: string; need: string; holders: string; result: Check.Result }[] = [];
  let title = '';
  if (asked.kind === 'facet') {
    const object = companyObject(asked.object);
    const target = object && facetTargetOf(object, asked.facet);
    title = `May ${actor.name} read the ${shortName(asked.facet)} facet of ${nameOf(model, asked.object)}?`;
    if (target) {
      rows.push({
        label: resourceName(target.resource),
        need: `/data/read/facet where .args.facet is ${shortName(asked.facet)}`,
        holders: describeHolders(model, target.resource),
        result: explain(model, actor, 'read', target),
      });
    }
  } else {
    title = `May ${actor.name} read ${shortName(asked.typename)} objects?`;
    for (const resource of resourcesOf(asked.typename)) {
      rows.push({
        label: resourceName(resource),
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
    {systemsOf(holdings).map((system) => (
      <div key={system} className='flex flex-col gap-1' data-system={system}>
        <h4 className='flex items-center gap-1 text-fg-subtle'>
          <SystemGlyph system={system} />
          {SYSTEM_LABELS.get(system) ?? 'Graph'}
        </h4>
        <div className='flex flex-wrap gap-1'>
          {holdings
            .filter(({ scope }) => findResource(scope.resource)?.system === system)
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

const SYSTEMS: readonly SystemName[] = ['directory', 'github', 'linear', 'slack', 'crm', 'graph'];

/** Who reads what: an actor on each row and a type in each column, filled where all is read and ringed where some is. */
const Matrix = ({ model, actor: selected, readers, onActorChange, kinds }: MatrixProps) => {
  const types = useMemo(() => OBJECT_TYPES.map((type) => describeType(OBJECT_TYPES, Type.getTypename(type))), []);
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
        {model.actors
          .filter(({ kind }) => kinds.includes(kind))
          .map((actor) => (
            <tr
              key={actor.id}
              className={actor.id === selected?.id ? 'bg-hover-surface' : undefined}
              onClick={() => onActorChange(actor.id)}
            >
              <td className='py-0.5 pe-3'>
                <div className='w-40 truncate'>{actor.name}</div>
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

type HoldersProps = {
  model: AccessModel;
  resource: Resource;
  onGroup: (id: string) => void;
  onActor: (actor: Actor) => void;
};

/** A resource and who was given it: groups by name, and the actors that hold it alone. */
const Holders = ({ model, resource, onGroup, onActor }: HoldersProps) => (
  <li
    className='grid grid-cols-[10rem_minmax(0,1fr)] items-baseline gap-x-2 py-0.5'
    data-testid='company.access.resource'
    data-resource={resource.id}
  >
    <span className='truncate' title={resource.name}>
      {resource.name}
    </span>
    <span className='flex min-w-0 flex-wrap gap-1'>
      {holdersOf(model, resource.id).map((holder) => (
        <button
          key={holder.id}
          className='max-w-full'
          data-testid='company.access.holder'
          data-holder={holder.id}
          title={`${holderName(holder)} ${holder.writes ? 'reads and writes' : 'reads'} ${resource.name}`}
          onClick={() => (holder.actor ? onActor(holder.actor) : onGroup(holder.id))}
        >
          <Tag.Tag hue={holder.group ? 'indigo' : 'neutral'} classNames='max-w-full gap-1'>
            {holder.group && <Icon.Icon icon='ph--users-three--regular' size='xs' classNames='shrink-0' />}
            <span className='truncate'>{holderName(holder)}</span>
            {holder.writes && <Icon.Icon icon='ph--pencil-simple--regular' size='xs' classNames='shrink-0' />}
          </Tag.Tag>
        </button>
      ))}
    </span>
  </li>
);

type ServicesProps = {
  model: AccessModel;
  actor?: Actor;
  onGoto: (goto: Goto) => void;
  /** Shows under each service its resources with who was given each. */
  holders?: Pick<HoldersProps, 'onGroup' | 'onActor'>;
};

/** What each service lets be asked of it, what each call requires, and whether the chosen actor may make it. */
const Services = ({ model, actor, holders, onGoto }: ServicesProps) => (
  <div
    className='grid grid-cols-[repeat(auto-fill,minmax(26rem,1fr))] items-start gap-2'
    data-testid='company.access.services'
  >
    {MOUNTS.map((mount) => (
      <ServiceCard key={mount.name} mount={mount}>
        <ul className='flex flex-col gap-1 pt-1 text-xs'>
          {Gateway.operations(mount.source).map((operation) => {
            const resources = Gateway.resourcesOf(model, operation);
            const calls = actor ? resources.map(({ id }) => Gateway.explain(model, actor, operation, id)) : [];
            const permitted = calls.filter((call) => call.permitted);
            const shown = permitted[0] ?? calls[0];
            return (
              <li
                key={operation.name}
                className={
                  actor
                    ? 'grid grid-cols-[9.5rem_6rem_minmax(0,1fr)] items-center gap-x-2'
                    : 'flex min-w-0 items-center'
                }
                data-testid='company.access.operation'
                data-operation={operation.name}
                data-permitted={actor ? permitted.length > 0 : undefined}
              >
                <OperationName operation={operation} />
                {actor && shown && (
                  <>
                    <span className='truncate text-fg-subtle'>
                      {permitted.length} of {resources.length} {operation.argument}
                      {resources.length === 1 ? '' : 's'}
                    </span>
                    <Answer
                      model={model}
                      actor={actor}
                      result={shown.answer}
                      unavailable={shown.status === 'disconnected'}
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
        {holders && (
          <ul className='border-t border-separator pt-1 text-xs' data-testid='company.access.resources'>
            {model.resources
              .filter(({ system }) => system === mount.name)
              .map((resource) => (
                <Holders key={resource.id} model={model} resource={resource} {...holders} />
              ))}
          </ul>
        )}
      </ServiceCard>
    ))}
  </div>
);

const ownerName = (id: string): string => findActor(id)?.name ?? groupName(id);

/** A row of dots where a value would be, which is all there is of one here. */
const DOTS = '••••••••••••';

const Vault = ({ focused }: { focused?: string }) => {
  const focusedRef = useRef<HTMLLIElement>(null);
  useEffect(() => focusedRef.current?.scrollIntoView({ block: 'nearest' }), [focused]);
  return (
    <ul className='flex flex-col gap-2 text-xs' data-testid='company.access.vault'>
      {Gateway.credentials().map((credential) => {
        const mounts = Gateway.mountsOf(credential);
        const operations = Gateway.operations(credential.service);
        const facts: [string, ReactNode][] = [
          ['Service', credential.service],
          ['Scopes', credential.scopes.join(', ')],
          ['Owner', ownerName(credential.owner)],
          ['Created', credential.created],
          ['Rotated', credential.rotated ?? 'never'],
          ['Expires', credential.expires ?? 'never'],
          ['Last used', credential.lastUsed ?? 'never'],
          ['Mounts', mounts.length > 0 ? mounts.map(({ label }) => label).join(', ') : 'none reads through it'],
          ['Operations', mounts.length > 0 ? operations.map(({ name }) => name).join(', ') : 'none is called with it'],
        ];
        return (
          <li
            key={credential.id}
            ref={credential.id === focused ? focusedRef : undefined}
            className={
              credential.id === focused
                ? 'rounded-sm p-2 outline outline-1 outline-focus'
                : 'rounded-sm p-2 outline outline-1 outline-separator-subtle'
            }
            data-testid='company.access.credential'
            data-credential={credential.id}
          >
            <Flex gap='sm' align='center' classNames='pb-1'>
              <Icon.Icon icon='ph--key--regular' size='xs' classNames='text-fg-subtle' />
              <span className='truncate font-medium'>{credential.label}</span>
              <span className='grow text-fg-subtle'>{credential.kind}</span>
              <StatusTag status={credential.status} />
            </Flex>
            <Flex gap='sm' align='center' classNames='pb-1 text-fg-subtle'>
              <span aria-hidden className='tracking-widest'>
                {DOTS}
              </span>
              <span>ends in ··{credential.tail}</span>
            </Flex>
            <dl className='grid grid-cols-[5rem_minmax(0,1fr)] gap-x-2'>
              {facts.map(([name, value]) => (
                <React.Fragment key={name}>
                  <dt className='text-fg-subtle'>{name}</dt>
                  <dd className='truncate'>{value}</dd>
                </React.Fragment>
              ))}
            </dl>
          </li>
        );
      })}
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
      model.actors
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
            {model.actors
              .filter((entry) => entry.kind === kind)
              .map((entry) => (
                <Listbox.Item key={entry.id} id={entry.id} data-testid='company.access.actor'>
                  <Listbox.ItemIcon>
                    <ActorAvatar actor={entry} size='sm' />
                  </Listbox.ItemIcon>
                  <Listbox.ItemText />
                  <Listbox.ItemDescription />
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
  onSelect?: (id: string) => void;
};

/** The systems that hold a grant's resource, each once, in the order the mounts have. */
const systemsOf = (holdings: readonly Holding[]): SystemName[] => {
  const reached = new Set(holdings.flatMap(({ scope }) => findResource(scope.resource)?.system ?? []));
  return SYSTEMS.filter((system) => reached.has(system));
};

const count = (total: number, one: string): string => `${total} ${one}${total === 1 ? '' : 's'}`;

/** How many people are in a group at any depth, and how many groups are its direct members. */
const describeMembers = (group: Group): string => {
  const groups = group.members.filter(findGroup).length;
  const people = `${membersOf(group).length} ${membersOf(group).length === 1 ? 'person' : 'people'}`;
  return groups > 0 ? `${people} · ${count(groups, 'group')}` : people;
};

/** What a group was given itself, without what the groups it is in were. */
const givenTo = (model: AccessModel, group: Group): Holding[] =>
  holdingsOf(model, group).filter(({ held }) => held.kind !== 'group');

/** Groups as rows: the name, who is in it, and how many services it was given something of. */
const GroupRows = ({ model, groups, member, selected, onSelect }: GroupRowsProps) => {
  const paths = useMemo(() => (member ? pathsFrom(model.groups, member.id) : undefined), [model, member]);
  return (
    <ul className='flex flex-col gap-0.5 text-xs'>
      {groups.map((group) => {
        const through = paths?.get(group.id)?.slice(0, -1) ?? [];
        return (
          <li key={group.id} data-group={group.id}>
            <button
              className={`grid w-full grid-cols-[minmax(0,1fr)_9rem_5rem] items-center gap-x-3 rounded-sm px-1 py-0.5 text-start hover:bg-hover-surface ${
                group.id === selected ? 'bg-hover-surface' : ''
              }`}
              title={group.description}
              aria-pressed={group.id === selected}
              onClick={() => onSelect?.(group.id)}
            >
              <span className='truncate'>
                {group.name}
                {through.length > 0 && (
                  <span className='text-fg-subtle'> through {through.map(groupName).join(', in ')}</span>
                )}
              </span>
              <span className='text-end tabular-nums text-fg-subtle'>{describeMembers(group)}</span>
              <span className='text-end tabular-nums text-fg-subtle' data-testid='company.access.group.services'>
                {count(systemsOf(givenTo(model, group)).filter((system) => system !== 'graph').length, 'service')}
              </span>
            </button>
          </li>
        );
      })}
      {groups.length === 0 && <li className='text-fg-subtle'>A member of no group.</li>}
    </ul>
  );
};

type MembersProps = { members: readonly string[]; onGroup: (id: string) => void; onActor: (actor: Actor) => void };

const MEMBER = 'flex w-full items-center gap-2 rounded-sm px-1 py-0.5 text-start hover:bg-hover-surface';

/** Groups and actors by id, each of which opens. */
const Members = ({ members, onGroup, onActor }: MembersProps) => (
  <ul className='grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-1 text-xs'>
    {members.map((id) => {
      const inner = findGroup(id);
      const actor = findActor(id);
      return (
        <li key={id}>
          {inner && (
            <button
              className={MEMBER}
              title={inner.description}
              data-testid='company.access.member-group'
              data-group={id}
              onClick={() => onGroup(id)}
            >
              <Icon.Icon icon='ph--users-three--regular' classNames='shrink-0 text-fg-subtle' />
              <span className='min-w-0'>
                <span className='block truncate'>{inner.name}</span>
                <span className='block truncate text-fg-subtle'>Group · {describeMembers(inner)}</span>
              </span>
            </button>
          )}
          {actor && (
            <button className={MEMBER} data-testid='company.access.member' onClick={() => onActor(actor)}>
              <ActorAvatar actor={actor} size='sm' />
              <span className='min-w-0'>
                <span className='block truncate'>{actor.name}</span>
                <span className='block truncate text-fg-subtle'>{actor.title}</span>
              </span>
            </button>
          )}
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
  const lender = findActor(shown?.actsFor);
  const group = model.groups.find(({ id }) => id === groupId) ?? model.groups[0];
  const parents = model.groups.filter(({ members }) => group && members.includes(group.id));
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
                <Flex gap='sm' align='center' classNames='border-b border-separator px-3 py-2'>
                  <ActorAvatar actor={shown} size='md' />
                  <div className='min-w-0 grow'>
                    <div className='truncate text-sm font-medium'>{shown.name}</div>
                    <div className='truncate text-xs text-fg-subtle'>
                      {KIND_LABELS[shown.kind]} · {shown.title}
                      {lender ? ` · acts for ${lender.name}` : ''}
                    </div>
                  </div>
                  <span className='shrink-0 font-mono text-xs text-fg-subtle'>{shown.principal}</span>
                </Flex>
              )}
              {shown && <Explained model={model} actor={shown} explain={asked} onGoto={onGoto} />}
              {shown && (
                <Section
                  title='Groups'
                  icon='ph--users-three--regular'
                  note={`${groupsOf(shown).length} that ${shown.name} is in, directly or through another`}
                  testId='company.access.groups'
                >
                  <GroupRows model={model} groups={groupsOf(shown)} member={shown} onSelect={openGroup} />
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
                <GroupRows model={model} groups={model.groups} selected={group?.id} onSelect={setGroupId} />
              </Section>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
          <ScrollArea.Root orientation='vertical' classNames='h-full'>
            <ScrollArea.Viewport classNames='max-w-[56rem]'>
              {group && (
                <>
                  <Flex gap='sm' align='center' classNames='border-b border-separator px-3 py-2'>
                    <div className='min-w-0 grow'>
                      <div className='truncate text-sm font-medium' data-testid='company.access.group'>
                        {group.name}
                      </div>
                      <div className='truncate text-xs text-fg-subtle'>{group.description}</div>
                    </div>
                    <span className='shrink-0 font-mono text-xs text-fg-subtle'>{group.principal}</span>
                  </Flex>
                  <Section
                    title='Members'
                    icon='ph--users--regular'
                    note={describeMembers(group)}
                    testId='company.access.members'
                  >
                    <Members members={group.members} onGroup={setGroupId} onActor={openActor} />
                  </Section>
                  {parents.length > 0 && (
                    <Section title='Member of' icon='ph--users-three--regular' testId='company.access.parents'>
                      <Members members={parents.map(({ id }) => id)} onGroup={setGroupId} onActor={openActor} />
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
              <Section
                title='Services'
                icon='ph--plugs--regular'
                note='what each requires of its caller, and who was given each resource'
              >
                <Services model={model} onGoto={onGoto} holders={{ onGroup: openGroup, onActor: openActor }} />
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
                <Vault focused={credential} />
              </Section>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </div>
      )}
    </Tabs.Root>
  );
};
