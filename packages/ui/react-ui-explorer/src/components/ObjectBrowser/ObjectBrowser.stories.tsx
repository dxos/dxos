//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { Ref, Relation, Type } from '@dxos/echo';
import { random } from '@dxos/random';
import { type Space } from '@dxos/react-client/echo';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import * as Button from '@dxos/react-ui/Button';
import { Flex } from '@dxos/react-ui/Layout';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { Employer, HasRelationship, Milestone, Organization, Person, Task } from '@dxos/types';

import { translations } from '#translations';

import { NARROW_FRAME_TEST_ID, NarrowFrame } from '../../testing/index.ts';
import { createDatabaseSource } from './database-source.ts';
import { ObjectBrowser } from './ObjectBrowser.tsx';

const TYPES = [
  Organization.Organization,
  Person.Person,
  Task.Task,
  Milestone.Milestone,
  Employer.Employer,
  HasRelationship.HasRelationship,
];

/** Few enough that a slow machine indexes the space, anew for each story, well within the time a story has. */
const ORGANIZATION_COUNT = 8;

const PEOPLE_PER_ORGANIZATION = 5;

/** Organizations, their people, the people's tasks, and relations between them, each connected to the next. */
const seed = async ({ db }: Space) => {
  random.seed(7);
  const organizations = Array.from({ length: ORGANIZATION_COUNT }, () =>
    db.add(
      Organization.make({
        name: random.company.name(),
        description: random.lorem.sentence(),
        website: random.internet.url(),
      }),
    ),
  );
  const milestones = ['Alpha', 'Beta', 'Launch'].map((name) => db.add(Milestone.make({ name })));
  const people = organizations.flatMap((organization) =>
    Array.from({ length: PEOPLE_PER_ORGANIZATION }, () =>
      db.add(
        Person.make({
          fullName: random.person.fullName(),
          jobTitle: random.person.jobTitle(),
          emails: [{ label: 'work', value: random.internet.email() }],
          organization: Ref.make(organization),
        }),
      ),
    ),
  );
  people.forEach((person, index) => {
    if (index % 5 === 0) {
      const subtasks = ['Draft', 'Review'].map((title) => db.add(Task.make({ title: `${title} ${index}` })));
      db.add(
        Task.make({
          title: `Plan ${index}`,
          assignee: { contact: Ref.make(person) },
          milestone: Ref.make(milestones[index % milestones.length]),
          subtasks: subtasks.map((subtask) => Ref.make(subtask)),
        }),
      );
      db.add(
        Employer.make({
          [Relation.Source]: person,
          [Relation.Target]: organizations[(index + 1) % organizations.length],
          role: 'Advisor',
        }),
      );
      db.add(
        HasRelationship.make({
          [Relation.Source]: person,
          [Relation.Target]: people[(index + 7) % people.length],
          kind: 'friend',
        }),
      );
    }
  });
  await db.flush({ indexes: true, secondaryIndexes: true });
};

const DefaultStory = () => {
  const { space } = useClientStory();
  const source = useMemo(() => space && createDatabaseSource(space.db, TYPES), [space]);
  return source ? (
    <ObjectBrowser
      classNames='dx-base-surface h-full'
      source={source}
      typename={Type.getTypename(Organization.Organization)}
    />
  ) : (
    <Loading data={{ space: !!space }} />
  );
};

/** The browser in a pane as narrow as a companion, which shows its columns one at a time. */
const CompanionStory = () => {
  const { space } = useClientStory();
  const source = useMemo(() => space && createDatabaseSource(space.db, TYPES), [space]);
  return (
    <NarrowFrame>
      {source ? (
        <ObjectBrowser
          classNames='h-full'
          layout='column'
          source={source}
          typename={Type.getTypename(Organization.Organization)}
        />
      ) : (
        <Loading data={{ space: !!space }} />
      )}
    </NarrowFrame>
  );
};

/** A browser whose types come after it is shown, as those of a plugin that is turned on later do. */
const LateTypesStory = () => {
  const { space } = useClientStory();
  const [types, setTypes] = useState<Type.AnyEntity[]>([]);
  const source = useMemo(() => space && createDatabaseSource(space.db, types), [space, types]);
  return source ? (
    <Flex column classNames='h-full'>
      <Button.Root data-testid='late-types.add' onClick={() => setTypes(TYPES)}>
        Add types
      </Button.Root>
      <ObjectBrowser classNames='dx-base-surface grow' source={source} />
    </Flex>
  ) : (
    <Loading data={{ space: !!space }} />
  );
};

const meta = {
  title: 'ui/react-ui-explorer/ObjectBrowser',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withClientProvider({
      types: TYPES,
      createIdentity: true,
      createSpace: true,
      onCreateSpace: ({ space }) => seed(space),
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const TIMEOUT = { timeout: 20_000 };

type Canvas = { getAllByTestId: (id: string) => HTMLElement[] };

/** The columns on screen, as what each shows and how many. */
const readColumns = (canvas: Canvas) =>
  canvas.getAllByTestId('object-browser.column').map((column) => ({
    source: column.dataset.source,
    count: column.dataset.count,
  }));

/** Waits for the column to list something, then gives its first card. */
const findCard = async (canvas: Canvas, index: number) => {
  await waitFor(() => expect(canvas.getAllByTestId('object-browser.column').length).toBeGreaterThan(index), TIMEOUT);
  const [card] = await within(canvas.getAllByTestId('object-browser.column')[index]).findAllByTestId(
    'object-card',
    undefined,
    TIMEOUT,
  );
  return card;
};

const ORGANIZATIONS = `type:${Type.getTypename(Organization.Organization)}`;
const PEOPLE = `incoming:${Type.getTypename(Person.Person)}#organization`;

export const Default: Story = {};

/**
 * The article: columns side by side. Ends once the objects are listed: the objects of a story that ended before are
 * still being added in the next.
 */
export const Article: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await findCard(canvas, 0);
    await expect(readColumns(canvas)).toEqual([{ source: ORGANIZATIONS, count: String(ORGANIZATION_COUNT) }]);
  },
};

/** A search narrows the column, and its reset button lists everything again. */
export const SearchReset: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await findCard(canvas, 0);
    await expect(canvas.queryByTestId('object-browser.search.reset')).toBeNull();
    // The type selector is as wide as the search under it.
    const widthOf = (testId: string) => Math.round(canvas.getAllByTestId(testId)[0].getBoundingClientRect().width);
    await expect(widthOf('object-browser.type')).toBe(widthOf('object-browser.search'));

    // The test id is on the frame of the input.
    const input = within(canvas.getByTestId('object-browser.search')).getByRole('textbox');
    await userEvent.type(input, 'no organization has this text');
    await waitFor(() => expect(readColumns(canvas)[0].count).toBe('0'), TIMEOUT);

    await userEvent.click(canvas.getByTestId('object-browser.search.reset'));
    await expect(input).toHaveValue('');
    await waitFor(() => expect(readColumns(canvas)[0].count).toBe(String(ORGANIZATION_COUNT)), TIMEOUT);
    await expect(canvas.queryByTestId('object-browser.search.reset')).toBeNull();
  },
};

/** Goes from an organization to its people, and from one of them back to the organization by the row of the ref. */
export const Navigated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const organization = await findCard(canvas, 0);
    await expect(readColumns(canvas)).toEqual([{ source: ORGANIZATIONS, count: String(ORGANIZATION_COUNT) }]);
    const name = organization.querySelector('h1, h2, h3, [data-part="title"]')?.textContent;

    await userEvent.click(organization);
    await findCard(canvas, 1);

    // Another way to the same organization first, so that the people are picked rather than the default.
    const pick = async (option: RegExp) => {
      const column = canvas.getAllByTestId('object-browser.column')[1];
      await userEvent.click(within(column).getByTestId('object-browser.type'));
      await userEvent.click(await within(document.body).findByRole('option', { name: option }, TIMEOUT));
    };
    await pick(/Employer ← Person/);
    await waitFor(() => expect(readColumns(canvas)[1].source).toMatch(/^relation:/), TIMEOUT);
    await pick(/Person via Employer/);
    await waitFor(
      () =>
        expect(readColumns(canvas)).toEqual([
          { source: ORGANIZATIONS, count: String(ORGANIZATION_COUNT) },
          { source: PEOPLE, count: String(PEOPLE_PER_ORGANIZATION) },
        ]),
      TIMEOUT,
    );

    const person = await findCard(canvas, 1);
    await userEvent.click(person);
    await findCard(canvas, 2);
    const row = within(person)
      .getAllByTestId('object-card.ref')
      .find((row) => row.dataset.path === 'organization');
    await expect(row).toBeDefined();
    if (row) {
      await userEvent.click(row);
    }
    await waitFor(
      () => expect(readColumns(canvas).slice(2)).toEqual([{ source: 'ref:organization', count: '1' }]),
      TIMEOUT,
    );
    await expect(await findCard(canvas, 2)).toHaveTextContent(name ?? '');
    await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'), TIMEOUT);

    // Selected again, the row and then the card clear the selection, and the column each opened goes.
    const expectColumns = (count: number) => waitFor(() => expect(readColumns(canvas)).toHaveLength(count), TIMEOUT);
    if (row) {
      await userEvent.click(row);
      await expectColumns(2);
      await expect(row).toHaveAttribute('aria-selected', 'false');
    }
    await userEvent.click(person);
    await expectColumns(3);
    await userEvent.click(person);
    await expectColumns(2);

    // The story ends on the ref.
    if (row) {
      await userEvent.click(row);
      await expectColumns(3);
    }
  },
};

/** The search of a column takes no text until the column has a type, since what was typed would go when it gets one. */
export const LateTypes: Story = {
  render: LateTypesStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The test id is on the frame of the input.
    const findSearch = async () =>
      within(await canvas.findByTestId('object-browser.search', undefined, TIMEOUT)).getByRole('textbox', {
        hidden: true,
      });
    await expect(await findSearch()).toBeDisabled();
    await userEvent.click(canvas.getByTestId('late-types.add'));
    await waitFor(async () => expect(await findSearch()).toBeEnabled(), TIMEOUT);
  },
};

/** The companion: the same columns, each as wide as the pane, which scrolls to the one a selection opens. */
export const Companion: Story = {
  render: CompanionStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const organization = await findCard(canvas, 0);
    await expect(readColumns(canvas)).toEqual([{ source: ORGANIZATIONS, count: String(ORGANIZATION_COUNT) }]);
    const frame = canvas.getByTestId(NARROW_FRAME_TEST_ID).getBoundingClientRect();
    const viewport = canvas.getByTestId('object-browser');
    const widthOf = (column: HTMLElement) => Math.round(column.getBoundingClientRect().width);
    // Inside the frame's two borders.
    await expect(widthOf(canvas.getByTestId('object-browser.column'))).toBe(Math.round(frame.width - 2));

    // The selection opens a column as wide as the first, and the pane scrolls until it alone is shown.
    await userEvent.click(organization);
    await waitFor(() => expect(readColumns(canvas)).toHaveLength(2), TIMEOUT);
    const [first, second] = canvas.getAllByTestId('object-browser.column');
    await expect(widthOf(second)).toBe(widthOf(first));
    await waitFor(() => expect(Math.round(viewport.scrollLeft)).toBe(widthOf(first)), TIMEOUT);

    // A scroll that stops between two columns comes to rest on one of them.
    viewport.scrollTo({ left: widthOf(first) * 0.3 });
    await waitFor(() => expect(Math.round(viewport.scrollLeft) % widthOf(first)).toBe(0), TIMEOUT);

    // The buttons beside each column's type step between the columns, and are off at the end they would step past.
    const [firstBar, secondBar] = [first, second].map((column) => within(column));
    await expect(firstBar.getByTestId('object-browser.previous')).toBeDisabled();
    await expect(secondBar.getByTestId('object-browser.next')).toBeDisabled();
    viewport.scrollTo({ left: widthOf(first) });
    await waitFor(() => expect(Math.round(viewport.scrollLeft)).toBe(widthOf(first)), TIMEOUT);
    await userEvent.click(secondBar.getByTestId('object-browser.previous'));
    await waitFor(() => expect(Math.round(viewport.scrollLeft)).toBe(0), TIMEOUT);
    await userEvent.click(firstBar.getByTestId('object-browser.next'));
    await waitFor(() => expect(Math.round(viewport.scrollLeft)).toBe(widthOf(first)), TIMEOUT);
  },
};
