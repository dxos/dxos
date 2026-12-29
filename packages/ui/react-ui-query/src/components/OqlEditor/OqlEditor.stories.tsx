//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Result from 'effect/Result';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { expect, waitFor } from 'storybook/test';

import { type Database, Entity, Filter, Obj, Query, Ref, Relation, Scope, Tag } from '@dxos/echo';
import { OQL } from '@dxos/echo-query';
import { random } from '@dxos/random';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { type EditorController } from '@dxos/react-ui-editor';
import { JsonHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { createObjectFactory, createRelationFactory } from '@dxos/schema/testing';
import { Employer, HasConnection, HasRelationship, Organization, Person, Task } from '@dxos/types';

import { translations } from '#translations';

import { OqlEditor, type OqlResult } from './OqlEditor.tsx';

const TYPES = [
  Organization.Organization,
  Person.Person,
  Task.Task,
  Tag.Tag,
  Employer.Employer,
  HasConnection.HasConnection,
  HasRelationship.HasRelationship,
];

/** Short names a query can use in place of a full typename. */
const types: OQL.CompileOptions['types'] = (name) =>
  ({
    Organization: Organization.Organization,
    Person: Person.Person,
    Task: Task.Task,
    Employer: Employer.Employer,
    HasConnection: HasConnection.HasConnection,
    HasRelationship: HasRelationship.HasRelationship,
  })[name];

const PROJECTS = ['Ship OQL', 'Launch website', 'Close funding round'];

/**
 * The graph the queries run against: the generated organizations, people and relations other stories
 * use, with a task hierarchy and tags on top so every OQL extension has data to find.
 */
const seed = async (db: Database.Database) => {
  const createObjects = createObjectFactory(db, random);
  const createRelations = createRelationFactory(db, random);
  const objects = await createObjects([
    { type: Organization.Organization, count: 12 },
    { type: Person.Person, count: 30 },
  ]);
  await createRelations([
    { type: Employer.Employer, count: 24 },
    { type: HasConnection.HasConnection, count: 8, data: { kind: 'partner' } },
    { type: HasConnection.HasConnection, count: 6, data: { kind: 'investor' } },
    { type: HasRelationship.HasRelationship, count: 16, data: { kind: 'colleague' } },
  ]);

  const urgent = db.add(Tag.make({ label: 'Urgent', hue: 'red' }));
  const investor = db.add(Tag.make({ label: 'Investor', hue: 'indigo' }));
  const organizations = objects.filter(Obj.instanceOf(Organization.Organization));
  // The generator leaves the reference unset, and a path query needs people who point at an employer.
  objects.filter(Obj.instanceOf(Person.Person)).forEach((person, index) => {
    if (index % 3 !== 0) {
      Obj.update(person, (person) => {
        person.organization = Ref.make(organizations[index % organizations.length]);
      });
    }
  });
  organizations.forEach((organization, index) => {
    if (index % 3 === 0) {
      Obj.update(organization, (organization) => Obj.addTag(organization, investor));
    }
  });

  PROJECTS.forEach((title, projectIndex) => {
    const project = db.add(Task.make({ title, status: 'started', priority: 'high' }));
    ['Write the spec', 'Build it', 'Review and land'].forEach((step, stepIndex) => {
      const task = db.add(
        Task.make({ title: `${title}: ${step}`, status: stepIndex === 0 ? 'done' : 'todo', priority: 'medium' }),
      );
      // The `subtasks` field owns its targets, so this write also sets the parent of the task.
      Obj.update(project, (project) => {
        project.subtasks = [...(project.subtasks ?? []), Ref.make(task)];
      });
      if (stepIndex === projectIndex) {
        Obj.update(task, (task) => Obj.addTag(task, urgent));
      }
    });
  });

  await db.flush({ indexes: true });
};

const EXAMPLES: { label: string; query: string }[] = [
  {
    label: 'Filter',
    query: "SELECT o\nFROM /Organization o\nWHERE o.status IN SET('active', 'qualified')\nORDER BY o.name\nLIMIT 10",
  },
  {
    label: 'Reference',
    query:
      '-- People, selected through the organization they point at.\nSELECT p\nFROM /Person p, p.organization o\nWHERE o.status = $1',
  },
  {
    label: 'Relation',
    query: "SELECT p\nFROM /Organization o, o <-[Employer]- p\nWHERE o.status <> 'reject'",
  },
  {
    label: 'Relation objects',
    query: "SELECT r\nFROM /Organization a, a -[r:HasConnection]-> b\nWHERE r.kind = 'investor'",
  },
  {
    label: 'Hierarchy',
    query: "SELECT c\nFROM /Task t, CHILDREN(t) c\nWHERE t.title = 'Ship OQL' AND c.status = 'todo'",
  },
  {
    label: 'Tag',
    query: "SELECT t\nFROM /Task t\nWHERE HAS_TAG(t, 'urgent')",
  },
  {
    label: 'Subquery',
    query: "SELECT t\nFROM /Task t\nWHERE t.status IN (\n  SELECT u.status FROM /Task u WHERE HAS_TAG(u, 'urgent')\n)",
  },
  {
    label: 'Aggregate',
    query: 'SELECT o.status, COUNT(*) AS n\nFROM /Organization o\nGROUP BY o.status\nORDER BY n DESC',
  },
  {
    label: 'Union',
    query:
      "SELECT o FROM /Organization o WHERE HAS_TAG(o, 'investor')\nUNION\nSELECT t FROM /Task t WHERE t.priority = 'high'",
  },
  {
    label: 'Error',
    query:
      "-- Text search runs first, so it cannot follow a traversal.\nSELECT o\nFROM /Person p, p.organization o\nWHERE MATCHES(o, 'labs')",
  },
];

const EXAMPLE_OPTIONS = EXAMPLES.map(({ label }) => ({ value: label, label }));

/** One line for a result: an object, a relation with its ends, or an aggregate row. */
const describe = (value: unknown): { kind: string; text: string } => {
  if (Relation.isRelation(value)) {
    const source = Entity.getLabel(Relation.getSource(value));
    const target = Entity.getLabel(Relation.getTarget(value));
    return { kind: Entity.getTypename(value) ?? 'relation', text: `${source} → ${target}` };
  }
  if (Obj.isObject(value)) {
    return { kind: Obj.getTypename(value) ?? 'object', text: Obj.getLabel(value) ?? value.id };
  }
  return { kind: 'row', text: JSON.stringify(value) };
};

type DefaultStoryProps = { example?: number };

const DefaultStory = ({ example = 0 }: DefaultStoryProps) => {
  const { space } = useClientStory();
  const db = space?.db;
  const editorRef = useRef<EditorController>(null);
  const [result, setResult] = useState<OqlResult>();
  const [rows, setRows] = useState<unknown[]>([]);
  const [failure, setFailure] = useState<string>();

  const tagObjects = useTags(db);
  const options = useMemo<OQL.CompileOptions>(
    () => ({
      types,
      tags: Object.fromEntries(tagObjects.map((tag) => [Obj.getURI(tag).toString(), tag])),
      params: ['active'],
      scope: [Scope.space()],
    }),
    [tagObjects],
  );

  const initial = EXAMPLES[example].query;
  const [text, setText] = useState(initial);
  useEffect(() => setResult(OQL.toQuery(text, options)), [text, options]);

  useEffect(() => {
    if (!db || !result || Result.isFailure(result)) {
      setRows([]);
      return;
    }

    let cancelled = false;
    setFailure(undefined);
    db.query(result.success)
      .run()
      .then(
        (objects) => !cancelled && setRows(objects),
        (error) => !cancelled && setFailure(String(error)),
      );
    return () => {
      cancelled = true;
    };
  }, [db, result]);

  const handleSelect = useCallback((query: string) => {
    editorRef.current?.setText?.(query);
    setText(query);
  }, []);

  const items = useMemo(
    () =>
      rows.map((row, index) => {
        const { kind, text } = describe(row);
        return { value: String(index), label: text, description: kind };
      }),
    [rows],
  );

  const error = result && Result.isFailure(result) ? OQL.formatError(result.failure) : failure;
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
            <Select.Trigger placeholder='Example' aria-label='Example' data-testid='oql-example' />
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
          <div className='border border-separator rounded-sm p-2 min-h-32' data-testid='oql-editor'>
            <OqlEditor ref={editorRef} autoFocus value={initial} options={options} onChange={setText} />
          </div>

          {/* The highlighter is its own scroll area, so it takes the rest of the column and scrolls inside it. */}
          <JsonHighlighter
            data={result && Result.isSuccess(result) ? result.success.ast : undefined}
            classNames='text-xs dx-grow'
            testId='oql-json'
          />
        </div>

        <div className='flex flex-col gap-2 p-2 overflow-hidden'>
          <div
            className={error ? 'px-2 text-sm text-error-text' : 'px-2 text-sm text-description'}
            data-testid='oql-status'
          >
            {error ?? `${rows.length} results`}
          </div>

          <Listbox.Root items={items} selectionMode='none'>
            <Listbox.Viewport>
              <Listbox.Content gutter='none' aria-label='Results' data-testid='oql-results'>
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

/** The tags in the space, which `HAS_TAG` labels resolve against. */
const useTags = (db?: Database.Database): Tag.Tag[] => {
  const [tags, setTags] = useState<Tag.Tag[]>([]);
  useEffect(() => {
    if (!db) {
      return;
    }
    return db.query(Query.select(Filter.type(Tag.Tag))).subscribe((query) => setTags([...query.results]), {
      fire: true,
    });
  }, [db]);
  return tags;
};

const meta = {
  title: 'ui/react-ui-query/OqlEditor',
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

export const Relations: Story = { args: { example: 2 } };

export const Hierarchy: Story = {
  args: { example: 4 },
  play: async ({ canvasElement }) => {
    const status = () => canvasElement.querySelector('[data-testid="oql-status"]')?.textContent;
    // Each seeded project has three steps, and the first of them is done.
    await waitFor(() => expect(status()).toEqual('2 results'), { timeout: 10_000 });
  },
};

export const Aggregate: Story = { args: { example: 7 } };

export const Invalid: Story = {
  args: { example: 9 },
  play: async ({ canvasElement }) => {
    const status = () => canvasElement.querySelector('[data-testid="oql-status"]')?.textContent;
    // The status line exists only once the seeded space has loaded.
    await waitFor(() => expect(status()).toContain('MATCHES is allowed only on the first alias'), {
      timeout: 10_000,
    });
  },
};
