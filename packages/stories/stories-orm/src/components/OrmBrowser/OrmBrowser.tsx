//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import { Filter, Obj, Order, Query } from '@dxos/echo';
import { SearchList } from '@dxos/react-ui-search';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { Organization, Person } from '@dxos/types';

import { type QueryRun } from '../../orm/index.ts';

const PAGE_SIZE = 50;

/** Runs an ECHO query against the mounted database. */
export type RunQuery = <T>(query: Query.Query<T>) => Promise<QueryRun<T>>;

export type OrmBrowserProps = {
  runQuery: RunQuery;
};

/** Runs `query` whenever it changes and keeps the latest answer; a slower earlier answer is dropped. */
const useProjectionQuery = <T,>(runQuery: RunQuery, query: Query.Query<T> | undefined) => {
  const [run, setRun] = useState<QueryRun<T>>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!query) {
      setRun(undefined);
      return;
    }
    let current = true;
    runQuery(query).then(
      (result) => {
        if (current) {
          setRun(result);
          setError(undefined);
        }
      },
      (cause) => current && setError(String(cause)),
    );
    return () => {
      current = false;
    };
  }, [runQuery, query]);
  return { run, error };
};

/** A mapped row carries its foreign key in meta; an object the space replicates carries none. */
const isReplicated = (object: Obj.Unknown) => Obj.getMeta(object).keys.length === 0;

const suffixOf = (object: Obj.Unknown, parts: (string | undefined)[]) =>
  [...parts, isReplicated(object) ? 'replicated' : undefined].filter(Boolean).join(' · ');

const formatCount = (value: number) => value.toLocaleString('en-US');

type QueryStatusProps = {
  run?: QueryRun<unknown>;
  error?: string;
};

/** Shows what the query cost: rows returned of rows matched, SQL time, the statement and SQLite's plan for it. */
const QueryStatus = ({ run, error }: QueryStatusProps) => {
  if (error) {
    return (
      <Layout.Flex classNames='p-2 text-sm text-fg-muted' role='alert'>
        {error}
      </Layout.Flex>
    );
  }
  if (!run) {
    return null;
  }
  return (
    <Layout.Flex column gap='xs' classNames='p-2 text-xs text-fg-muted' role='status'>
      <span data-testid='orm.status'>
        {formatCount(run.objects.length)} objects · {formatCount(run.total)} rows match · SQL {run.sqlMs.toFixed(1)} ms
        · map {run.mapMs.toFixed(1)} ms · {formatCount(run.resident)} objects in memory
      </span>
      <code className='truncate'>{run.sql}</code>
      <code className='truncate' data-testid='orm.plan'>
        {run.plan.join('; ')}
      </code>
    </Layout.Flex>
  );
};

/**
 * Master-detail browser over a mounted database: organizations on the left, the people who
 * reference the selected organization on the right. Every list is one ECHO query compiled to SQL.
 */
export const OrmBrowser = ({ runQuery }: OrmBrowserProps) => {
  const [organizationText, setOrganizationText] = useState('');
  const [personText, setPersonText] = useState('');
  const [selected, setSelected] = useState<Organization.Organization>();

  const organizationQuery = useMemo(() => {
    const base = Query.select(Filter.type(Organization.Organization));
    const filtered = organizationText ? base.select(Filter.text(organizationText)) : base;
    return filtered.orderBy(Order.property('name', 'asc')).limit(PAGE_SIZE);
  }, [organizationText]);
  const organizations = useProjectionQuery(runQuery, organizationQuery);

  const personQuery = useMemo(() => {
    if (!selected) {
      return undefined;
    }
    const base = Query.select(Filter.id(selected.id)).referencedBy(Person.Person, 'organization');
    const filtered = personText ? base.select(Filter.text(personText)) : base;
    return filtered.orderBy(Order.property('fullName', 'asc')).limit(PAGE_SIZE);
  }, [selected, personText]);
  const people = useProjectionQuery(runQuery, personQuery);

  return (
    <Layout.Grid cols={[1, 2]} grow classNames='divide-x divide-separator'>
      <SearchList.Root onSearch={setOrganizationText}>
        <Panel.Root>
          <Panel.Header>
            <SearchList.Input placeholder='Search organizations' autoFocus />
          </Panel.Header>
          <Panel.Body asChild>
            <SearchList.Content>
              <SearchList.Viewport classNames='h-full'>
                {organizations.run?.objects.map((organization) => (
                  <SearchList.Item
                    key={organization.id}
                    value={organization.id}
                    label={organization.name ?? organization.id}
                    icon='ph--building-office--regular'
                    suffix={suffixOf(organization, [organization.status])}
                    checked={organization.id === selected?.id}
                    onSelect={() => {
                      setSelected(organization);
                      setPersonText('');
                    }}
                  />
                ))}
                {organizations.run?.objects.length === 0 && <SearchList.Empty />}
              </SearchList.Viewport>
            </SearchList.Content>
          </Panel.Body>
          <Panel.Footer>
            <QueryStatus run={organizations.run} error={organizations.error} />
          </Panel.Footer>
        </Panel.Root>
      </SearchList.Root>

      <SearchList.Root key={selected?.id} onSearch={setPersonText}>
        <Panel.Root>
          <Panel.Header>
            <SearchList.Input
              placeholder={selected ? `Search people at ${selected.name}` : 'Select an organization'}
              disabled={!selected}
            />
          </Panel.Header>
          <Panel.Body asChild>
            <SearchList.Content>
              <SearchList.Viewport classNames='h-full'>
                {selected && (
                  <SearchList.Group
                    heading={[selected.name, selected.status, selected.website].filter(Boolean).join(' · ')}
                  >
                    {people.run?.objects.map((person) => (
                      <SearchList.Item
                        key={person.id}
                        value={person.id}
                        label={person.fullName ?? person.id}
                        icon='ph--user--regular'
                        suffix={suffixOf(person, [person.jobTitle, person.department, person.emails?.[0]?.value])}
                      />
                    ))}
                  </SearchList.Group>
                )}
                {selected && people.run?.objects.length === 0 && <SearchList.Empty />}
              </SearchList.Viewport>
            </SearchList.Content>
          </Panel.Body>
          <Panel.Footer>
            <QueryStatus run={people.run} error={people.error} />
          </Panel.Footer>
        </Panel.Root>
      </SearchList.Root>
    </Layout.Grid>
  );
};
