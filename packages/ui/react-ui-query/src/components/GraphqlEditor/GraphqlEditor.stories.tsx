//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Result from 'effect/Result';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { expect, waitFor } from 'storybook/test';

import * as Graphql from '@dxos/echo-graphql';
import * as EffectEx from '@dxos/effect/EffectEx';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { type EditorController } from '@dxos/react-ui-editor';
import { JsonHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Employer, HasConnection, HasRelationship, Organization, Person, Task } from '@dxos/types';

import { translations } from '#translations';

import { TYPES, seed } from '../../testing/graph-fixture.ts';
import { GraphqlEditor } from './GraphqlEditor.tsx';

/** The types the schema exposes: the seeded graph without its tags, which are labels and not entities to list. */
const schema = Graphql.makeSchema({
  types: [
    Organization.Organization,
    Person.Person,
    Task.Task,
    Employer.Employer,
    HasConnection.HasConnection,
    HasRelationship.HasRelationship,
  ],
});

const EXAMPLES: { label: string; query: string }[] = [
  {
    label: 'Filter',
    query:
      '{\n  organization(\n    where: { status: { in: ["active", "qualified"] } }\n    orderBy: [{ field: name }]\n    limit: 10\n  ) {\n    name\n    status\n  }\n}',
  },
  {
    label: 'Reference',
    query:
      '# Each person with the organization its reference points at.\n{\n  person(orderBy: [{ field: fullName }], limit: 10) {\n    fullName\n    organization {\n      name\n    }\n  }\n}',
  },
  {
    label: 'Referrers',
    query:
      '# The other way: the people whose reference points at each organization.\n{\n  organization(limit: 5) {\n    name\n    personByOrganization {\n      fullName\n    }\n  }\n}',
  },
  {
    label: 'Relation',
    query:
      '# Relations are entities: each has a source, a target and its own properties.\n{\n  hasConnection(where: { kind: { eq: "investor" } }) {\n    kind\n    source {\n      name\n    }\n    target {\n      name\n    }\n  }\n}',
  },
  {
    label: 'Relations of an object',
    query:
      '{\n  organization(limit: 5) {\n    name\n    hasConnection {\n      kind\n      target {\n        name\n      }\n    }\n  }\n}',
  },
  {
    label: 'Nested list',
    query:
      '{\n  task(where: { status: { eq: "started" } }) {\n    title\n    subtasks {\n      title\n      status\n    }\n  }\n}',
  },
  {
    label: 'Several roots',
    query:
      '{\n  done: task(where: { status: { eq: "done" } }) {\n    title\n  }\n  investors: hasConnection(where: { kind: { eq: "investor" } }) {\n    id\n  }\n}',
  },
  {
    label: 'Error',
    query: '# The schema has no such field.\n{\n  person {\n    surname\n  }\n}',
  },
];

const EXAMPLE_OPTIONS = EXAMPLES.map(({ label }) => ({ value: label, label }));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The first text a row selects, which names it as a label names an object. */
const titleOf = (row: unknown): string | undefined =>
  isRecord(row) ? Object.values(row).find((value): value is string => typeof value === 'string') : undefined;

/**
 * One line for a result row, as the OQL story has: a relation by its ends, anything else by its first text,
 * over the root field it came from and what else the query selected.
 */
const describe = (key: string, row: unknown): { kind: string; text: string } => {
  if (!isRecord(row)) {
    return { kind: key, text: JSON.stringify(row) };
  }
  const [source, target] = [titleOf(row.source), titleOf(row.target)];
  if (source !== undefined && target !== undefined) {
    const { source: _source, target: _target, ...rest } = row;
    return {
      kind: Object.keys(rest).length > 0 ? `${key} ${JSON.stringify(rest)}` : key,
      text: `${source} → ${target}`,
    };
  }
  const title = Object.entries(row).find(([, value]) => typeof value === 'string');
  const rest = Object.fromEntries(Object.entries(row).filter(([name]) => name !== title?.[0]));
  return {
    kind: Object.keys(rest).length > 0 ? `${key} ${JSON.stringify(rest)}` : key,
    text: titleOf(row) ?? JSON.stringify(row),
  };
};

type DefaultStoryProps = { example?: number };

const DefaultStory = ({ example = 0 }: DefaultStoryProps) => {
  const { space } = useClientStory();
  const db = space?.db;
  const editorRef = useRef<EditorController>(null);
  const [data, setData] = useState<Record<string, unknown>>();
  const [failure, setFailure] = useState<string>();

  const initial = EXAMPLES[example].query;
  const [text, setText] = useState(initial);
  const compiled = useMemo(
    () => (Result.isSuccess(schema) ? Graphql.compile(schema.success, text) : undefined),
    [text],
  );

  useEffect(() => {
    if (!db || !compiled || Result.isFailure(compiled) || Result.isFailure(schema)) {
      setData(undefined);
      return;
    }

    let cancelled = false;
    setFailure(undefined);
    void EffectEx.runPromise(Graphql.execute(schema.success, db, text)).then((result) => {
      if (!cancelled) {
        // The executor builds each object on a null prototype, which the highlighter prints as null.
        setData(result.data ? JSON.parse(JSON.stringify(result.data)) : undefined);
        setFailure(result.errors?.map((error) => error.message).join('; '));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [db, compiled, text]);

  const handleSelect = useCallback((query: string) => {
    editorRef.current?.setText?.(query);
    setText(query);
  }, []);

  const diagnose = useCallback((text: string) => {
    const result = Result.isSuccess(schema) ? Graphql.compile(schema.success, text) : undefined;
    const error = result && Result.isFailure(result) ? result.failure : undefined;
    return text.trim().length > 0 && error?.location ? { ...error.location, message: error.message } : undefined;
  }, []);

  /** The ECHO query behind each root field, under the key its result has. */
  const queries = useMemo(
    () =>
      compiled && Result.isSuccess(compiled)
        ? Object.fromEntries(compiled.success.map(({ key, query }) => [key, query.ast]))
        : undefined,
    [compiled],
  );

  /** The rows of every root field, in the order the query names them. */
  const items = useMemo(
    () =>
      Object.entries(data ?? {})
        .flatMap(([key, rows]) => (Array.isArray(rows) ? rows : []).map((row) => describe(key, row)))
        .map(({ kind, text }, index) => ({ value: String(index), label: text, description: kind })),
    [data],
  );

  const error = Result.isFailure(schema)
    ? schema.failure.message
    : compiled && Result.isFailure(compiled)
      ? Graphql.formatError(compiled.failure)
      : failure;
  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Select.Root
            items={EXAMPLE_OPTIONS}
            defaultValue={[EXAMPLES[example].label]}
            onValueChange={({ value: [label] }) => {
              const selected = EXAMPLES.find((candidate) => candidate.label === label);
              if (selected) {
                handleSelect(selected.query);
              }
            }}
          >
            <Select.Trigger placeholder='Example' aria-label='Example' data-testid='graphql-example' />
            <Select.Content>
              {EXAMPLE_OPTIONS.map((item) => (
                <Select.Item key={item.value} item={item} />
              ))}
            </Select.Content>
          </Select.Root>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body classNames='grid grid-cols-2 grid-rows-[minmax(0,1fr)] divide-x divide-separator overflow-hidden'>
        <div className='flex flex-col gap-2 p-2 overflow-hidden'>
          <div className='border border-separator rounded-sm p-2 min-h-32' data-testid='graphql-editor'>
            <GraphqlEditor ref={editorRef} autoFocus value={initial} diagnose={diagnose} onChange={setText} />
          </div>

          {/* The highlighter is its own scroll area, so it takes the rest of the column and scrolls inside it. */}
          <JsonHighlighter data={queries} classNames='text-xs dx-grow' testId='graphql-json' />
        </div>

        <div className='flex flex-col gap-2 p-2 overflow-hidden'>
          <div
            className={error ? 'px-2 text-sm text-error-text' : 'px-2 text-sm text-description'}
            data-testid='graphql-status'
          >
            {error ?? `${items.length} results`}
          </div>

          <Listbox.Root items={items} selectionMode='none'>
            <Listbox.Viewport>
              <Listbox.Content gutter='none' aria-label='Results' data-testid='graphql-results'>
                {items.map((item) => (
                  <Listbox.Item key={item.value} item={item} />
                ))}
              </Listbox.Content>
            </Listbox.Viewport>
          </Listbox.Root>
        </div>
      </Panel.Body>
    </Panel.Root>
  );
};

const meta = {
  title: 'ui/react-ui-query/GraphqlEditor',
  render: (args: DefaultStoryProps) => <DefaultStory {...args} />,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withClientProvider({
      types: TYPES,
      createIdentity: true,
      createSpace: true,
      onCreateSpace: async ({ space }) => {
        await seed(space.db);
      },
    }),
  ],
  parameters: {
    translations,
  },
} satisfies Meta<DefaultStoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Relations: Story = { args: { example: 3 } };

export const NestedList: Story = {
  args: { example: 5 },
  play: async ({ canvasElement }) => {
    const status = () => canvasElement.querySelector('[data-testid="graphql-status"]')?.textContent;
    // The status line exists only once the seeded space has loaded; each of the three projects is started.
    await waitFor(() => expect(status()).toEqual('3 results'), { timeout: 10_000 });
  },
};

export const Invalid: Story = {
  args: { example: 7 },
  play: async ({ canvasElement }) => {
    const status = () => canvasElement.querySelector('[data-testid="graphql-status"]')?.textContent;
    await waitFor(() => expect(status()).toContain('Cannot query field "surname" on type "Person"'), {
      timeout: 10_000,
    });
  },
};
