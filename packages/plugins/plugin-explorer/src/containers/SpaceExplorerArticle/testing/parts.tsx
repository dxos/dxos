//
// Copyright 2026 DXOS.org
//

import React, { Fragment, type MouseEvent, type PropsWithChildren, type ReactElement, type ReactNode } from 'react';

import * as Operation from '@dxos/compute/Operation';
import * as Avatar from '@dxos/react-ui/Avatar';
import * as Card from '@dxos/react-ui/Card';
import * as HoverCard from '@dxos/react-ui/HoverCard';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';

import { OperationDetail, OperationRow, type OperationRowProps, describeOperation, describeType } from '#components';

import {
  type AccessModel,
  type Actor,
  type ActorKind,
  type Held,
  type Holding,
  type Scope,
  type SystemName,
  findActor,
  findGroup,
  findResource,
  holdingsOf,
  isDataPermission,
  isReadPermission,
  membersOf,
} from './access.ts';
import { COMPANY_TYPES, FACETS } from './company.ts';
import { type Credential, type CredentialStatus } from './credentials.ts';
import * as Gateway from './Gateway.ts';
import { type Group } from './halo.ts';
import { type Mount, type Origin } from './mapping.ts';
import { MOUNTS } from './mounts.ts';
import { type Goto, gotoOf, nameOf } from './view.ts';

/** The colour each system is marked with wherever it is named. */
export const SYSTEM_HUES: Readonly<Record<string, Tag.TagHue>> = {
  directory: 'amber',
  github: 'violet',
  linear: 'indigo',
  slack: 'pink',
  crm: 'cyan',
  graph: 'emerald',
};

export const KIND_LABELS: Readonly<Record<ActorKind, string>> = {
  person: 'Person',
  agent: 'Agent',
  service: 'Service',
};

const KIND_ICONS: Readonly<Record<ActorKind, string | undefined>> = {
  person: undefined,
  agent: 'ph--robot--regular',
  service: 'ph--plugs-connected--regular',
};

const KIND_HUES: Readonly<Record<ActorKind, Avatar.RootProps['hue']>> = {
  person: 'sky',
  agent: 'violet',
  service: 'amber',
};

type ActorAvatarProps = {
  actor: Actor;
  size?: Avatar.RootProps['size'];
  /** Drawn as an outline, for one who reads some of a thing and not all of it. */
  partial?: boolean;
};

/** An actor's face: initials for a person, a glyph for an agent or a service. */
const ActorAvatar = ({ actor, size = 'md', partial }: ActorAvatarProps) => (
  <Avatar.Root
    size={size}
    fallback={actor.name}
    icon={KIND_ICONS[actor.kind]}
    hue={KIND_HUES[actor.kind]}
    hueVariant={partial ? 'surface' : 'fill'}
    variant={actor.kind === 'person' ? 'circle' : 'square'}
    label={actor.name}
    classNames={partial ? 'shrink-0 outline-dashed outline-1 -outline-offset-1 outline-separator' : 'shrink-0'}
    data-actor={actor.id}
    data-partial={partial ? '' : undefined}
  />
);

type DescribedProps = { card: ReactNode; children: ReactElement };

/** Opens a card on hover or focus of what it holds. */
const Described = ({ card, children }: DescribedProps) => (
  <HoverCard.Root positioning={{ placement: 'bottom-start' }}>
    <HoverCard.Trigger asChild>{children}</HoverCard.Trigger>
    {/* The surface is as wide as what opens it unless it is held to a width of its own. */}
    <HoverCard.Content arrow={false} classNames='w-80 min-w-0 max-w-80 p-0'>
      {card}
    </HoverCard.Content>
  </HoverCard.Root>
);

const HEAD = 'px-3 py-2';

const ROW_BUTTON = 'flex w-full min-w-0 items-center rounded-sm px-1 py-0.5 text-start hover:bg-hover-surface';

export type ActorCardProps = {
  actor: Actor;
  /** What is said of the actor where the card is opened. */
  note?: string;
};

/** All there is to say of who an actor is. */
export const ActorCard = ({ actor, note }: ActorCardProps) => {
  const lender = findActor(actor.actsFor);
  return (
    <Flex gap='sm' align='center' classNames={HEAD} data-testid='company.actor.card'>
      <ActorAvatar actor={actor} />
      <div className='min-w-0 grow'>
        <div className='truncate text-sm font-medium'>{actor.name}</div>
        <div className='truncate text-xs text-fg-subtle'>
          {KIND_LABELS[actor.kind]} · {actor.title}
          {lender ? ` · acts for ${lender.name}` : ''}
        </div>
        <div className='truncate font-mono text-xs text-fg-subtle'>{actor.principal}</div>
        {note && <div className='text-xs'>{note}</div>}
      </div>
    </Flex>
  );
};

export type ActorPillProps = ActorCardProps & {
  partial?: boolean;
  onSelect?: (event: MouseEvent) => void;
  testId?: string;
};

/** An actor as a face alone, whose card opens on hover or focus. */
export const ActorPill = ({ actor, note, partial, onSelect, testId }: ActorPillProps) => (
  <Described card={<ActorCard actor={actor} note={note} />}>
    <button className='flex rounded-full' data-testid={testId} onClick={onSelect}>
      <ActorAvatar actor={actor} size='xs' partial={partial} />
    </button>
  </Described>
);

export type ActorRowProps = {
  actor: Actor;
  /** Makes the row a control of its own, with the card on hover; a picker, whose item is the control, gives none. */
  onSelect?: () => void;
  testId?: string;
};

/** An actor in a list: the face beside the name and the title. */
export const ActorRow = ({ actor, onSelect, testId }: ActorRowProps) => {
  const content = (
    <span className='flex min-w-0 items-center gap-3 py-0.5' data-testid='company.actor.row'>
      <ActorAvatar actor={actor} />
      <span className='min-w-0'>
        <span className='block truncate'>{actor.name}</span>
        <span className='block truncate text-fg-subtle'>{actor.title}</span>
      </span>
    </span>
  );
  return onSelect ? (
    <Described card={<ActorCard actor={actor} />}>
      <button className={ROW_BUTTON} data-testid={testId} onClick={onSelect}>
        {content}
      </button>
    </Described>
  ) : (
    content
  );
};

/** A number of things by name. */
export const count = (total: number, one: string): string => `${total} ${one}${total === 1 ? '' : 's'}`;

const SYSTEMS: readonly SystemName[] = ['directory', 'github', 'linear', 'slack', 'crm', 'graph'];

/** The systems that hold a grant's resource, each once, in the order the mounts have. */
export const systemsOf = (holdings: readonly Holding[]): SystemName[] => {
  const reached = new Set(holdings.flatMap(({ scope }) => findResource(scope.resource)?.system ?? []));
  return SYSTEMS.filter((system) => reached.has(system));
};

/** How many people are in a group at any depth, and how many groups are its direct members. */
export const describeMembers = (group: Group): string => {
  const groups = group.members.filter(findGroup).length;
  const people = `${membersOf(group).length} ${membersOf(group).length === 1 ? 'person' : 'people'}`;
  return groups > 0 ? `${people} · ${count(groups, 'group')}` : people;
};

/** What a group was given itself, without what the groups it is in were. */
export const givenTo = (model: AccessModel, group: Group): Holding[] =>
  holdingsOf(model, group).filter(({ held }) => held.kind !== 'group');

/** All there is to say of what a group is. */
export const GroupCard = ({ group }: { group: Group }) => (
  <div className={HEAD} data-testid='company.group.card'>
    <div className='truncate text-sm font-medium' data-testid='company.access.group'>
      {group.name}
    </div>
    <div className='text-xs text-fg-subtle'>{group.description}</div>
    <div className='truncate font-mono text-xs text-fg-subtle'>{group.principal}</div>
  </div>
);

export type GroupRowProps = {
  model: AccessModel;
  group: Group;
  /** The groups between it and the member it is listed for. */
  through?: readonly string[];
  selected?: boolean;
  onSelect: () => void;
  testId?: string;
};

/** A group in a list: its name, who is in it, and how many services it was given something of. */
export const GroupRow = ({ model, group, through = [], selected, onSelect, testId }: GroupRowProps) => {
  const services = systemsOf(givenTo(model, group)).filter((system) => system !== 'graph').length;
  return (
    <Described card={<GroupCard group={group} />}>
      <button
        className={`${ROW_BUTTON} gap-x-3 ${selected ? 'bg-hover-surface' : ''}`}
        aria-pressed={selected}
        data-testid={testId}
        data-group={group.id}
        onClick={onSelect}
      >
        <Icon.Icon icon='ph--users-three--regular' size='xs' classNames='shrink-0 text-fg-subtle' />
        <span className='min-w-0 grow truncate'>
          {group.name}
          {through.length > 0 && (
            <span className='text-fg-subtle'> through {through.map(groupName).join(', in ')}</span>
          )}
        </span>
        <span className='w-36 shrink-0 text-end tabular-nums text-fg-subtle'>{describeMembers(group)}</span>
        <span
          className='w-16 shrink-0 text-end tabular-nums text-fg-subtle'
          data-testid='company.access.group.services'
        >
          {count(services, 'service')}
        </span>
      </button>
    </Described>
  );
};

const MOUNT_ICONS = new Map(MOUNTS.map(({ name, icon }) => [name, icon]));

/** What each system is called. */
const SYSTEM_LABELS: ReadonlyMap<string, string> = new Map([
  ...MOUNTS.map(({ name, label }) => [name, label] as const),
  ['graph', 'Graph'],
]);

type ServiceTagProps = { name: string; title?: string };

/** The look of a service's pill, bare where a card already holds it. */
const ServiceTag = ({ name, title }: ServiceTagProps) => (
  <Tag.Tag hue={SYSTEM_HUES[name] ?? 'neutral'} classNames='shrink-0 gap-1' data-origin={name} title={title}>
    <Icon.Icon icon={MOUNT_ICONS.get(name) ?? 'ph--graph--regular'} size='xs' classNames='shrink-0' />
    <span>{SYSTEM_LABELS.get(name) ?? name}</span>
  </Tag.Tag>
);

export type ServicePillProps = {
  name: string;
  /** What the service gave here, which its card says as well. */
  note?: string;
};

/** A service, or the graph itself, by its glyph and name; a service's card opens on hover or focus. */
export const ServicePill = ({ name, note }: ServicePillProps) => {
  const mount = MOUNTS.find((entry) => entry.name === name);
  return mount ? (
    <Described
      card={<ServiceCard mount={mount}>{note && <div className='break-words text-xs'>{note}</div>}</ServiceCard>}
    >
      <button className='flex shrink-0'>
        <ServiceTag name={name} />
      </button>
    </Described>
  ) : (
    <ServiceTag name={name} title={note} />
  );
};

/** Where a value came from: the graph, or a service, whose table and column its card gives. */
export const OriginPill = ({ origin }: { origin: Origin }) =>
  origin.kind === 'first-party' ? (
    <ServicePill name='graph' note='Written in the graph' />
  ) : (
    <ServicePill
      name={origin.mount}
      note={`From table ${origin.table}${origin.column ? `, column ${origin.column}` : ''}`}
    />
  );

const STATUS_HUES: Readonly<Record<Gateway.MountStatus | CredentialStatus, Tag.TagHue>> = {
  connected: 'success',
  active: 'success',
  expiring: 'warning',
  disconnected: 'error',
  expired: 'error',
  revoked: 'error',
};

export const StatusTag = ({ status }: { status: Gateway.MountStatus | CredentialStatus }) => (
  <Tag.Tag hue={STATUS_HUES[status]} classNames='shrink-0' data-status={status}>
    {status}
  </Tag.Tag>
);

export type ServiceCardProps = PropsWithChildren<{
  mount: Mount;
  /** Shows whether the mount can be read, which is no matter of who may read it. */
  status?: boolean;
  selected?: boolean;
  /** Makes the whole card a control. */
  onSelect?: () => void;
  testId?: string;
}>;

/** A service as it looks wherever the story shows one: its glyph and name, its address, then what is said of it. */
export const ServiceCard = ({ mount, status = false, selected, onSelect, testId, children }: ServiceCardProps) => (
  <div
    className={`flex flex-col gap-1 rounded-md border bg-card-surface p-2 text-start ${
      selected ? 'border-accent-bg' : 'border-separator'
    } ${onSelect ? 'cursor-pointer hover:bg-hover-surface' : ''}`}
    role={onSelect ? 'button' : undefined}
    tabIndex={onSelect ? 0 : undefined}
    aria-pressed={onSelect ? !!selected : undefined}
    data-testid={testId}
    data-mount={mount.name}
    data-service={mount.name}
    onClick={onSelect}
    onKeyDown={(event) => {
      if (onSelect && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        onSelect();
      }
    }}
  >
    <div className='flex items-center gap-2'>
      <Icon.Icon icon={mount.icon} hue={SYSTEM_HUES[mount.name]} />
      <span className='grow truncate text-sm font-medium'>{mount.label}</span>
      {status && <StatusTag status={Gateway.status(mount)} />}
    </div>
    <div className='truncate text-xs text-fg-subtle'>{mount.source}</div>
    {children}
  </div>
);

/** The columns of every row of the item view, so that its sections line up: a name, a value, and the rail. */
export const ROWS = 'grid grid-cols-[7rem_minmax(5rem,1fr)_12rem] items-center gap-x-3 text-xs';

/** The last cell of a row: where the value came from, who reads it and whether the reader may write it, apart from the value. */
export const RAIL = 'flex min-w-0 items-center gap-1 self-stretch border-s border-separator py-0.5 ps-3';

export type SectionProps = PropsWithChildren<{
  title: string;
  icon?: string;
  /** Shown after the title, muted. */
  note?: ReactNode;
  testId?: string;
}>;

/** A titled block of a column. */
export const Section = ({ title, icon, note, testId, children }: SectionProps) => (
  <section className='border-b border-separator px-3 py-2' data-testid={testId}>
    <Flex gap='sm' align='center' classNames='pb-1'>
      {icon && <Icon.Icon icon={icon} classNames='text-fg-subtle' />}
      <h3 className='text-sm font-medium'>{title}</h3>
      {note !== undefined && <span className='truncate text-xs text-fg-subtle'>{note}</span>}
    </Flex>
    {children}
  </section>
);

/** The last part of a dotted name, which is what a reader calls a type or a facet. */
export const shortName = (name: string): string => name.slice(name.lastIndexOf('.') + 1);

export const groupName = (id: string): string => findGroup(id)?.name ?? id;

export const resourceName = (id: string): string => findResource(id)?.name ?? id;

/** How a grant is held, in words; there are groups and delegation, and nothing else. */
const describeHeld = (held: Held): string => {
  switch (held.kind) {
    case 'direct':
      return 'Directly';
    case 'group':
      return `Through group ${held.path.map(groupName).join(', in group ')}`;
    case 'delegation':
      return `Lent by ${findActor(held.by)?.name ?? held.by}${held.through ? `, out of group ${groupName(held.through)}` : ''}`;
  }
};

const describeScope = (model: AccessModel, scope: Scope): string => {
  switch (scope.kind) {
    case 'resource':
      return `Everything in ${resourceName(scope.resource)}`;
    case 'type':
      return `${shortName(scope.typename)} objects in ${resourceName(scope.resource)}`;
    case 'facet':
      return `The ${shortName(scope.facet)} facet in ${resourceName(scope.resource)}`;
    case 'object':
      return `${scope.facet ? `The ${shortName(scope.facet)} facet of ` : ''}${nameOf(model, scope.object)}`;
  }
};

/** A scope in as few words as tell it from the others of an actor. */
const scopeLabel = (model: AccessModel, scope: Scope): string => {
  switch (scope.kind) {
    case 'resource':
      return resourceName(scope.resource);
    case 'type':
      return shortName(scope.typename);
    case 'facet':
      return shortName(scope.facet);
    case 'object':
      return `${scope.facet ? `${shortName(scope.facet)} of ` : ''}${nameOf(model, scope.object)}`;
  }
};

/** The one glyph that stands for a permission, whatever it covers. */
const PERMISSION_ICON = 'ph--key--regular';

/** The look of a permission's pill, bare where it is required and nobody holds it yet. */
const PermissionTag = ({ label }: { label: string }) => (
  <Tag.Tag hue='neutral' classNames='min-w-0 max-w-full gap-1' title={label}>
    <Icon.Icon icon={PERMISSION_ICON} size='xs' classNames='shrink-0' />
    <span className='truncate'>{label}</span>
  </Tag.Tag>
);

type GrantCardProps = { model: AccessModel; holding: Holding };

/** All there is to say of one grant: its commands, what they are on, how it is held and until when. */
export const GrantCard = ({ model, holding: { grant, scope, definitions, held } }: GrantCardProps) => {
  const system = findResource(scope.resource)?.system;
  const facts: [string, ReactNode][] = [
    [
      'Allows',
      definitions.map(({ command }) => (
        <div key={command} className='font-mono'>
          {command}
        </div>
      )),
    ],
    ['Held', describeHeld(held)],
    ...(grant.expiresAt !== undefined
      ? [['Until', new Date(grant.expiresAt).toISOString().slice(0, 10)] satisfies [string, ReactNode]]
      : []),
  ];
  return (
    <Card.Root border={false} data-testid='company.access.grant'>
      <Card.Header>
        <Card.Title lines={2} classNames='grow text-sm'>
          {describeScope(model, scope)}
        </Card.Title>
        {system && system !== 'graph' && <ServiceTag name={system} />}
      </Card.Header>
      <Card.Body>
        <dl className='grid grid-cols-[3rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs'>
          {facts.map(([name, value]) => (
            <Fragment key={name}>
              <dt className='text-fg-subtle'>{name}</dt>
              <dd className='break-words'>{value}</dd>
            </Fragment>
          ))}
        </dl>
      </Card.Body>
    </Card.Root>
  );
};

/** What a grant lets its holder do, in a word; one of service calls alone gives no data. */
const verbOf = ({ definitions }: Holding): 'read' | 'write' | 'call' =>
  !definitions.every(isReadPermission) ? 'write' : definitions.some(isDataPermission) ? 'read' : 'call';

export type GrantPillProps = GrantCardProps & { onGoto: (goto: Goto) => void };

/** One grant as a pill, whose card opens on hover or focus and which leads to what it covers. */
export const GrantPill = ({ model, holding, onGoto }: GrantPillProps) => {
  const { scope, held } = holding;
  const verb = verbOf(holding);
  const goto = gotoOf(scope);
  return (
    <HoverCard.Root positioning={{ placement: 'bottom-start' }}>
      <HoverCard.Trigger asChild>
        <button
          // Not disabled where it leads nowhere, since a disabled button opens no card.
          aria-disabled={!goto}
          className='flex min-w-0 max-w-full'
          data-testid='company.access.scope'
          data-scope={scope.kind}
          data-held={held.kind}
          data-verb={verb}
          onClick={() => goto && onGoto(goto)}
        >
          <PermissionTag label={`${verb} · ${scopeLabel(model, scope)}`} />
        </button>
      </HoverCard.Trigger>
      <HoverCard.Content arrow={false} classNames='w-80 p-0'>
        <GrantCard model={model} holding={holding} />
      </HoverCard.Content>
    </HoverCard.Root>
  );
};

export type VerdictProps = { allowed: boolean; title?: string };

/** The answer to a check as a plain mark, so that it is not taken for a permission. */
export const Verdict = ({ allowed, title = allowed ? 'Allowed' : 'Denied' }: VerdictProps) => (
  <span className='flex shrink-0' role='img' aria-label={title} title={title}>
    <Icon.Icon
      icon={allowed ? 'ph--check--regular' : 'ph--x--regular'}
      size='xs'
      classNames={allowed ? 'text-success-text' : 'text-error-text'}
    />
  </span>
);

export type CompanyOperationRowProps = Pick<OperationRowProps, 'filled'> & {
  operation: Operation.Definition.Any;
  /** The service operation it is; absent where no service stands behind it. */
  service?: Gateway.ServiceOperation;
};

/** The plugin's row of an operation, with the plugin's card on hover, which here says the service and the permission too. */
export const CompanyOperationRow = ({ operation, service, filled }: CompanyOperationRowProps) => {
  const description = describeOperation(operation);
  const requirements = Operation.getRequirements(operation);
  return (
    <OperationRow
      operation={description}
      filled={filled}
      card={
        <OperationDetail
          operation={description}
          service={service && <ServiceTag name={service.mount} />}
          permissions={
            requirements.length > 0 &&
            requirements.map(({ command, subject }) => (
              <PermissionTag key={command} label={`${command} · ${subject ?? 'anything'}`} />
            ))
          }
        />
      }
    />
  );
};

const ownerName = (id: string): string => findActor(id)?.name ?? groupName(id);

/** A row of dots where a value would be, which is all there is of one here. */
const DOTS = '••••••••••••';

const CredentialHead = ({ credential }: { credential: Credential }) => (
  <>
    <Icon.Icon icon='ph--vault--regular' size='xs' classNames='shrink-0 text-fg-subtle' />
    <span className='min-w-0 grow truncate'>{credential.label}</span>
    <StatusTag status={credential.status} />
  </>
);

export type CredentialRowProps = { credential: Credential; onSelect: () => void; testId?: string };

/** A credential as a line: its name and whether it still works. */
export const CredentialRow = ({ credential, onSelect, testId }: CredentialRowProps) => (
  <Described card={<CredentialCard credential={credential} />}>
    <button className={`${ROW_BUTTON} gap-1.5 text-xs`} data-testid={testId} onClick={onSelect}>
      <CredentialHead credential={credential} />
    </button>
  </Described>
);

/** All that is known of a credential, which is everything but its value. */
export const CredentialCard = ({ credential }: { credential: Credential }) => {
  const mounts = Gateway.mountsOf(credential);
  const facts: [string, ReactNode][] = [
    ['Service', credential.service],
    ['Kind', credential.kind],
    ['Scopes', credential.scopes.join(', ')],
    ['Owner', ownerName(credential.owner)],
    ['Created', credential.created],
    ['Rotated', credential.rotated ?? 'never'],
    ['Expires', credential.expires ?? 'never'],
    ['Last used', credential.lastUsed ?? 'never'],
    [
      'Mounts',
      mounts.length > 0 ? mounts.map(({ name }) => <ServiceTag key={name} name={name} />) : 'none reads through it',
    ],
    [
      'Operations',
      mounts.length > 0
        ? Gateway.operations(credential.service)
            .map(({ name }) => name)
            .join(', ')
        : 'none is called with it',
    ],
  ];
  return (
    <div className='p-2 text-xs'>
      <Flex gap='sm' align='center' classNames='pb-1 font-medium'>
        <CredentialHead credential={credential} />
      </Flex>
      <Flex gap='sm' align='center' classNames='pb-1 text-fg-subtle'>
        <span aria-hidden className='tracking-widest'>
          {DOTS}
        </span>
        <span>ends in ··{credential.tail}</span>
      </Flex>
      <dl className='grid grid-cols-[5rem_minmax(0,1fr)] gap-x-2'>
        {facts.map(([name, value]) => (
          <Fragment key={name}>
            <dt className='text-fg-subtle'>{name}</dt>
            <dd className='truncate'>{value}</dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
};

/** An object of the ontology as a line: the glyph of its type and its title. */
export const ObjectRow = ({ typename, title }: { typename: string; title: string }) => {
  const { icon, hue, name } = describeType(COMPANY_TYPES, typename);
  return (
    <span className='flex min-w-0 grow items-center gap-1.5 text-xs' title={`${name}: ${title}`}>
      <Icon.Icon icon={icon ?? 'ph--cube--regular'} hue={hue} size='xs' classNames='shrink-0' />
      <span className='truncate'>{title}</span>
    </span>
  );
};

/** A facet as a line: what a reader calls it, and its id. */
export const FacetRow = ({ id }: { id: string }) => (
  <span className='flex min-w-0 grow items-center gap-2 text-xs' title={id}>
    <span className='shrink-0 font-medium'>{FACETS.find((facet) => facet.id === id)?.label ?? shortName(id)}</span>
    <span className='truncate text-fg-subtle'>{id}</span>
  </span>
);
