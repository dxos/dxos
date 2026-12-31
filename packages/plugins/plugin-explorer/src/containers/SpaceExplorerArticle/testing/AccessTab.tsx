//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useEffect, useMemo, useRef } from 'react';

import { Type } from '@dxos/echo';
import { Check } from '@dxos/permission';
import { Listbox } from '@dxos/react-ui-list';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tag from '@dxos/react-ui/Tag';

import { describeType } from '#components';

import {
  type AccessModel,
  type Actor,
  type ActorKind,
  type Held,
  type Holding,
  ReadObject,
  type Scope,
  check,
  explain,
  findActor,
  findGroup,
  groupsOf,
  holdingsOf,
  holdingsOfGroup,
  requirementOf,
} from './access.ts';
import { OBJECT_TYPES } from './company.ts';
import * as Gateway from './Gateway.ts';
import { type Explain } from './ItemView.tsx';
import { MOUNTS } from './mounts.ts';
import { type Goto } from './OntologyTab.tsx';
import { ActorAvatar, KIND_LABELS, Section, StatusTag, SYSTEM_HUES, shortName } from './parts.tsx';
import { type Reader, companyObject, facetTargetOf, nameOf, resourcesOf, typeOfResource } from './view.ts';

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

const KINDS: readonly ActorKind[] = ['person', 'agent', 'service'];

const KIND_HEADINGS: Readonly<Record<ActorKind, string>> = {
  person: 'People',
  agent: 'Agents',
  service: 'Services',
};

const groupName = (id: string): string => findGroup(id)?.name ?? id;

/** How a grant is held, in words; there are groups and delegation, and nothing else. */
const describeHeld = (held: Held): string => {
  switch (held.kind) {
    case 'direct':
      return 'Directly';
    case 'group':
      return `Through group ${groupName(held.group)}`;
    case 'delegation':
      return `Lent by ${findActor(held.by)?.name ?? held.by}${held.through ? `, out of ${groupName(held.through)}` : ''}`;
  }
};

const describeScope = (model: AccessModel, scope: Scope): string => {
  switch (scope.kind) {
    case 'resource':
      return `everything in ${groupName(scope.group)}`;
    case 'type':
      return `${shortName(scope.typename)} objects in ${groupName(scope.group)}`;
    case 'facet':
      return `the ${shortName(scope.facet)} facet in ${groupName(scope.group)}`;
    case 'object':
      return `${scope.facet ? `the ${shortName(scope.facet)} facet of ` : ''}${nameOf(model, scope.object)}`;
  }
};

const gotoOf = (scope: Scope): Goto | undefined => {
  if (scope.kind === 'type') {
    return { typename: scope.typename };
  }
  if (scope.kind === 'object') {
    const object = companyObject(scope.object);
    return object && { typename: object.typename, id: object.id };
  }
  const typename = typeOfResource(scope.group);
  return typename === undefined ? undefined : { typename };
};

const SCOPE_ICONS: Readonly<Record<Scope['kind'], string>> = {
  resource: 'ph--folder--regular',
  type: 'ph--cube--regular',
  facet: 'ph--stack--regular',
  object: 'ph--dot-outline--regular',
};

/** The answer of a check in a line: the grant that allows it and how it is held, or why none does. */
const Answer = ({
  model,
  result,
  unavailable,
  denial = '',
}: {
  model: AccessModel;
  result: Check.Result;
  unavailable?: boolean;
  /** Which of the checks refused, where more than one was made. */
  denial?: string;
}) => {
  if (Check.isAllowed(result)) {
    const [grant] = result.chain;
    const info = grant && model.info.get(grant.id);
    return (
      <Flex gap='sm' align='center' classNames='min-w-0' data-answer='allowed'>
        <Tag.Tag hue='success' classNames='shrink-0'>
          allowed
        </Tag.Tag>
        {unavailable && (
          <Tag.Tag hue='error' classNames='shrink-0' title='The gateway has no credential the service still takes'>
            not callable
          </Tag.Tag>
        )}
        <span className='truncate text-fg-subtle' title={grant?.id}>
          {info ? `${describeHeld(info.held)}: ${describeScope(model, info.scope)}` : 'by a grant'}
        </span>
      </Flex>
    );
  }
  return (
    <Flex gap='sm' align='center' classNames='min-w-0' data-answer='denied'>
      <Tag.Tag hue='error' classNames='shrink-0'>
        denied
      </Tag.Tag>
      <span className='truncate text-fg-subtle'>
        {denial}
        {Check.describeReason(result.reason)}
      </span>
    </Flex>
  );
};

type ExplainedProps = Pick<AccessTabProps, 'model' | 'explain'> & { actor: Actor };

/** The answer to the question the other tab asked: each check it comes to, made by the permission package. */
const Explained = ({ model, actor, explain: asked }: ExplainedProps) => {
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
      const group = findGroup(target.group);
      rows.push({
        label: groupName(target.group),
        need: `/data/read/facet where .args.facet is ${shortName(asked.facet)}`,
        holders: group ? `${group.members.length} members of ${group.name} hold it` : '',
        result: explain(model, actor, 'read', target),
      });
    }
  } else {
    title = `May ${actor.name} read ${shortName(asked.typename)} objects?`;
    for (const group of resourcesOf(asked.typename)) {
      rows.push({
        label: groupName(group),
        need: `/data/read/object where .args.type is ${shortName(asked.typename)}`,
        holders: `${findGroup(group)?.members.length ?? 0} members`,
        result: check(model, actor, requirementOf(ReadObject), { group, type: asked.typename }),
      });
    }
  }
  return (
    <Section title='Asked' icon='ph--question--regular' note={title} testId='company.access.explained'>
      <ul className='flex flex-col gap-1 text-xs'>
        {rows.map(({ label, need, holders, result }) => (
          <li key={label} className='grid grid-cols-[9rem_minmax(0,1fr)] gap-x-2' title={`${need}. ${holders}`}>
            <span className='truncate'>{label}</span>
            <Answer model={model} result={result} />
            <span />
            <span className='truncate font-mono text-fg-subtle'>needs {need}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
};

type PermissionsProps = { model: AccessModel; holdings: readonly Holding[]; onGoto: (goto: Goto) => void };

const Permissions = ({ model, holdings, onGoto }: PermissionsProps) => (
  <table className='w-full table-fixed text-xs' data-testid='company.access.permissions'>
    <thead className='text-start text-fg-subtle'>
      <tr>
        <th className='w-[32%] py-1 text-start font-normal'>Command</th>
        <th className='w-[38%] py-1 text-start font-normal'>Scope</th>
        <th className='py-1 text-start font-normal'>Held</th>
      </tr>
    </thead>
    <tbody>
      {holdings.map(({ grant, scope, definitions, held }) => {
        const goto = gotoOf(scope);
        return (
          <tr key={grant.id} className='border-t border-separator-subtle align-top' data-held={held.kind}>
            <td className='py-1 pe-2 font-mono'>
              {definitions.map(({ command }) => (
                <div key={command} className='truncate' title={command}>
                  {command}
                </div>
              ))}
            </td>
            <td className='py-1 pe-2'>
              <button
                className='flex w-full items-center gap-1 text-start hover:text-accent-text'
                data-testid='company.access.scope'
                data-scope={scope.kind}
                disabled={!goto}
                title='Show in the ontology'
                onClick={() => goto && onGoto(goto)}
              >
                <Icon.Icon icon={SCOPE_ICONS[scope.kind]} size='xs' classNames='shrink-0 text-fg-subtle' />
                <span className='truncate'>{describeScope(model, scope)}</span>
              </button>
            </td>
            <td className='py-1'>
              <div className='truncate' title={describeHeld(held)}>
                {describeHeld(held)}
              </div>
              {grant.expiresAt !== undefined && (
                <div className='text-fg-subtle'>until {new Date(grant.expiresAt).toISOString().slice(0, 10)}</div>
              )}
            </td>
          </tr>
        );
      })}
    </tbody>
  </table>
);

type MatrixProps = Pick<AccessTabProps, 'model' | 'actor' | 'readers' | 'onActorChange'>;

/** Who reads what: an actor on each row and a type in each column, filled where all is read and ringed where some is. */
const Matrix = ({ model, actor: selected, readers, onActorChange }: MatrixProps) => {
  const types = useMemo(() => OBJECT_TYPES.map((type) => describeType(OBJECT_TYPES, Type.getTypename(type))), []);
  return (
    <table className='w-full text-xs' data-testid='company.access.matrix'>
      <thead>
        <tr>
          <th />
          {types.map(({ typename, name, icon, hue }) => (
            <th key={typename} className='py-1 font-normal' title={name}>
              <Icon.Icon icon={icon ?? 'ph--cube--regular'} hue={hue} size='xs' />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {model.actors.map((actor) => (
          <tr
            key={actor.id}
            className={actor.id === selected?.id ? 'bg-hover-surface' : undefined}
            onClick={() => onActorChange(actor.id)}
          >
            <td className='max-w-0 truncate py-0.5 pe-2'>{actor.name}</td>
            {types.map(({ typename, name }) => {
              const reader = readers[typename]?.find((entry) => entry.actor.id === actor.id);
              const state = !reader ? 'none' : reader.visible === reader.total ? 'all' : 'some';
              return (
                <td
                  key={typename}
                  className='w-6 text-center'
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

type ServicesProps = { model: AccessModel; actor?: Actor };

/** What each service lets be asked of it, what each call requires, and whether the chosen actor may make it. */
const Services = ({ model, actor }: ServicesProps) => (
  <Flex column gap='sm' data-testid='company.access.services'>
    {MOUNTS.map((mount) => (
      <div key={mount.name} data-service={mount.name}>
        <Flex gap='sm' align='center' classNames='pb-1 text-xs'>
          <Icon.Icon icon={mount.icon} size='xs' />
          <span className='font-medium'>{mount.label}</span>
          <span className='grow truncate text-fg-subtle'>{mount.source}</span>
          <StatusTag status={Gateway.status(mount)} />
        </Flex>
        <ul className='flex flex-col gap-1 text-xs'>
          {Gateway.operations(mount.source).map((operation) => {
            const resources = Gateway.resourcesOf(model, operation);
            const calls = actor ? resources.map(({ id }) => Gateway.explain(model, actor, operation, id)) : [];
            const permitted = calls.filter((call) => call.permitted);
            const shown = permitted[0] ?? calls[0];
            return (
              <li
                key={operation.name}
                className='grid grid-cols-[10rem_minmax(0,1fr)] gap-x-2'
                data-testid='company.access.operation'
                data-operation={operation.name}
                data-permitted={actor ? permitted.length > 0 : undefined}
              >
                <Flex gap='xs' align='center' classNames='min-w-0'>
                  <Icon.Icon
                    icon={operation.effect === 'write' ? 'ph--pencil-simple--regular' : 'ph--eye--regular'}
                    size='xs'
                    classNames='shrink-0 text-fg-subtle'
                  />
                  <span className='truncate font-mono' title={operation.description}>
                    {operation.name}
                  </span>
                </Flex>
                <span className='truncate font-mono text-fg-subtle'>
                  {operation.requires.map(({ command }) => command).join(', ')} on .args.{operation.argument}
                </span>
                {shown && (
                  <>
                    <span className='text-fg-subtle'>
                      {permitted.length} of {resources.length} {operation.argument}
                      {resources.length === 1 ? '' : 's'}
                    </span>
                    <Answer
                      model={model}
                      result={shown.answer}
                      unavailable={shown.status === 'disconnected'}
                      denial={
                        shown.requirements.every(({ result }) => Check.isAllowed(result))
                          ? `the call is allowed, the data is not (/data/${operation.effect}): `
                          : ''
                      }
                    />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    ))}
  </Flex>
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

/**
 * Who may do what: the actors, the groups they are in, the grants they hold and how, what each service lets them
 * call, and the credentials the gateway makes those calls with.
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
  const items = useMemo(
    () => model.actors.map(({ id, name, title }) => ({ value: id, label: name, description: title })),
    [model],
  );
  const groups = actor ? groupsOf(actor) : model.groups;
  const holdings = useMemo(() => (actor ? holdingsOf(model, actor) : []), [model, actor]);
  const lender = findActor(actor?.actsFor);

  return (
    <div
      className='grid h-full grid-cols-[17rem_minmax(0,1fr)_minmax(0,1fr)] overflow-hidden'
      data-testid='company.access'
    >
      <ScrollArea.Root orientation='vertical' classNames='h-full border-e border-separator'>
        <ScrollArea.Viewport>
          <Listbox.Root
            size='sm'
            items={items}
            value={actor?.id ?? ''}
            onValueChange={onActorChange}
            onDeselect={() => onActorChange(undefined)}
          >
            <Listbox.Content aria-label='Actors' data-testid='company.access.actors'>
              {KINDS.map((kind) => (
                <Listbox.ItemGroup key={kind}>
                  <Listbox.ItemGroupLabel>{KIND_HEADINGS[kind]}</Listbox.ItemGroupLabel>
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
        </ScrollArea.Viewport>
      </ScrollArea.Root>

      <ScrollArea.Root orientation='vertical' classNames='h-full border-e border-separator'>
        <ScrollArea.Viewport>
          {actor && (
            <Flex gap='sm' align='center' classNames='border-b border-separator px-3 py-2'>
              <ActorAvatar actor={actor} size='md' />
              <div className='min-w-0 grow'>
                <div className='truncate text-sm font-medium'>{actor.name}</div>
                <div className='truncate text-xs text-fg-subtle'>
                  {KIND_LABELS[actor.kind]} · {actor.title}
                  {lender ? ` · acts for ${lender.name}` : ''}
                </div>
              </div>
              <span className='shrink-0 font-mono text-xs text-fg-subtle'>{actor.principal}</span>
            </Flex>
          )}
          {actor && <Explained model={model} actor={actor} explain={asked} />}
          <Section
            title='Groups'
            icon='ph--users-three--regular'
            note={actor ? `${groups.length} that ${actor.name} is a member of` : `all ${groups.length}`}
            testId='company.access.groups'
          >
            <ul className='flex flex-col gap-0.5 text-xs'>
              {groups.map((group) => (
                <li
                  key={group.id}
                  className='grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2'
                  title={`${group.basis}. Grants: ${holdingsOfGroup(model, group).length}`}
                  data-group={group.id}
                >
                  <span className='truncate'>{group.name}</span>
                  <span className='text-fg-subtle'>{group.members.length} members</span>
                  <Tag.Tag hue={SYSTEM_HUES[group.system] ?? 'neutral'}>{group.system}</Tag.Tag>
                </li>
              ))}
              {groups.length === 0 && <li className='text-fg-subtle'>A member of no group.</li>}
            </ul>
          </Section>
          <Section
            title='Permissions'
            icon='ph--shield-check--regular'
            note={
              actor ? `${holdings.length} grants, each held directly, through a group, or by delegation` : undefined
            }
          >
            {actor ? (
              <Permissions model={model} holdings={holdings} onGoto={onGoto} />
            ) : (
              <p className='text-xs text-fg-subtle'>Choose an actor to see the grants it holds and how.</p>
            )}
          </Section>
          <Section title='Who reads what' icon='ph--table--regular' note='filled: every object · ringed: some'>
            <Matrix model={model} actor={actor} readers={readers} onActorChange={onActorChange} />
          </Section>
        </ScrollArea.Viewport>
      </ScrollArea.Root>

      <ScrollArea.Root orientation='vertical' classNames='h-full'>
        <ScrollArea.Viewport>
          <Section
            title='Services'
            icon='ph--plugs--regular'
            note={
              actor
                ? `what ${actor.name} may call; the gateway checks each call`
                : 'each operation says what it requires of its caller'
            }
          >
            <Services model={model} actor={actor} />
          </Section>
          <Section title='Credentials' icon='ph--vault--regular' note='the vault'>
            <p className='pb-2 text-xs text-fg-subtle' data-testid='company.access.vault-note'>
              Held by the gateway and never shown to a person or an agent. Nobody is granted a credential: actors are
              granted operations, and the gateway attaches the credential when it makes the call.
            </p>
            <Vault focused={credential} />
          </Section>
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    </div>
  );
};
