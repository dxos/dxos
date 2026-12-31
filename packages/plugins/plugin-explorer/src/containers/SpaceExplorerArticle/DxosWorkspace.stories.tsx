//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Person } from '@dxos/types';

import { translations } from '#translations';

import { DXOS_OPERATIONS } from './testing/dxos/dxos.ts';
import { DxosExplorer } from './testing/dxos/DxosExplorer.tsx';
import { FETCH_COMMAND } from './testing/dxos/snapshot.ts';
import { TYPES } from './testing/dxos/types.ts';

const meta = {
  title: 'plugins/plugin-explorer/containers/DxosWorkspace',
  component: DxosExplorer,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      // The ontology view shows the types that plugins contribute, which those given to the client alone are not.
      capabilities: [
        Capability.contribute(AppCapabilities.Schema, [...TYPES]),
        Capability.contribute(Capabilities.OperationHandler, DXOS_OPERATIONS),
      ],
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [...TYPES],
          onClientInitialized: ({ client }) => Effect.asVoid(initializeIdentity(client)),
        }),
        PreviewPlugin.make(),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
  argTypes: {
    source: { control: 'inline-radio', options: ['files', 'sample', 'none'] },
    as: { control: 'select', options: ['core-team', 'hub-admins', 'community'] },
    tab: { control: 'inline-radio', options: ['ontology', 'access'] },
  },
} satisfies Meta<typeof DxosExplorer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A test never reads the snapshot, so the stories of real rows are left out of a run. */
const REAL = ['!test'];

/** How long the story's identity, space and objects may take to be there. */
const LOAD = { timeout: 30_000 };

const PERSON = Type.getTypename(Person.Person);

/** Opens the browser on people, and chooses the one whose card reads so. */
const choosePerson = async (canvasElement: HTMLElement, name: RegExp) => {
  const canvas = within(canvasElement);
  const box = await waitFor(() => {
    const found = canvasElement.querySelector<HTMLElement>(
      `[data-testid="schema-diagram.entity"][data-typename="${PERSON}"]`,
    );
    invariant(found, 'no box for a person');
    return found;
  }, LOAD);
  await userEvent.click(within(box).getByTestId('schema-diagram.browse'));
  const [column] = await canvas.findAllByTestId('column-browser.column', undefined, LOAD);
  const cards = await within(column).findAllByTestId('object-card', undefined, LOAD);
  const card = cards.find((card) => name.test(card.textContent ?? ''));
  invariant(card, `no card reads ${name}`);
  await userEvent.click(card);
  await waitFor(() => expect(canvas.getByTestId('company.item.title')).toHaveTextContent(name), LOAD);
  return canvas;
};

/** The workspace with nothing withheld. */
export const Explorer: Story = {
  tags: REAL,
};

/** What a user who talks with the team in the open reads: the public things, with the hub account withheld. */
export const ExplorerAsCommunity: Story = {
  tags: REAL,
  args: { as: 'community' },
};

/** Who may do what, by the groups the code defines and the members the local file gives. */
export const Access: Story = {
  tags: REAL,
  args: { tab: 'access' },
};

/** How many persons each service gives, and how many of them have a match. */
export const People: Story = {
  tags: REAL,
  args: { people: true },
};

/** Where the script was not run, its command. */
export const NoSnapshot: Story = {
  args: { source: 'none' },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId('dxos.no-snapshot', undefined, LOAD)).toHaveTextContent(
      FETCH_COMMAND,
    );
  },
};

/** The same explorer on invented rows: a person all five services know, under the name the hub gives. */
export const Sample: Story = {
  args: { source: 'sample' },
  play: async ({ canvasElement }) => {
    const canvas = await choosePerson(canvasElement, /Nia Quillon/);
    const keys = within(canvas.getByTestId('company.item.keys'));
    for (const source of ['hub.dxos.network', 'github.com', 'linear.app', 'discord.com', 'posthog.com', 'email']) {
      await expect(keys.getByText(source)).toBeVisible();
    }
  },
};

/** A member of the community looks at a person who has an account, and gets neither it, the waitlist nor the address. */
export const SampleAsCommunity: Story = {
  args: { source: 'sample', as: 'community' },
  play: async ({ canvasElement }) => {
    const canvas = await choosePerson(canvasElement, /Tove Kask/);
    // The account and the place on the waitlist.
    await expect(canvas.getAllByTestId('company.item.withheld')).toHaveLength(2);
    await expect(canvas.getByTestId('company.item.keys')).not.toHaveTextContent('email');
    await expect(canvasElement).not.toHaveTextContent('tove@example.com');
  },
};

/** What a person wrote is one step from them, in the list and on the canvas, and opens from there. */
export const SampleMessages: Story = {
  args: { source: 'sample' },
  play: async ({ canvasElement }) => {
    const canvas = await choosePerson(canvasElement, /Tove Kask/);
    await expect(canvas.getByTestId('company.item.neighbours')).toHaveTextContent('Are the apples ripe?');
    const [message] = canvas
      .getAllByTestId('company.neighbour')
      .filter((neighbour) => neighbour.textContent?.includes('Are the apples ripe?'));
    await userEvent.click(message);
    await waitFor(
      () => expect(canvas.getByTestId('company.item.title')).toHaveTextContent('Are the apples ripe?'),
      LOAD,
    );
  },
};

/** A call that passes its check is reported, and is not sent. */
export const SampleOperations: Story = {
  args: { source: 'sample', as: 'hub-admins' },
  play: async ({ canvasElement }) => {
    const canvas = await choosePerson(canvasElement, /Nia Quillon/);
    const row = canvas.getByTestId('company.item.operations').querySelector<HTMLElement>('[data-operation="setPlan"]');
    invariant(row, 'no operation setPlan');
    await userEvent.click(within(row).getByTestId('company.item.operation.run'));
    await expect(await within(row).findByTestId('company.item.operation.outcome')).toHaveTextContent(
      'This demo does not send it',
    );
  },
};

export const SampleAccess: Story = {
  args: { source: 'sample', tab: 'access' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('company.access.section.groups', undefined, LOAD));
    for (const group of ['everyone', 'hub-admins', 'core-team', 'community']) {
      await waitFor(() => expect(canvasElement.querySelector(`[data-group="${group}"]`)).not.toBeNull(), LOAD);
    }
  },
};

export const SamplePeople: Story = {
  args: { source: 'sample', people: true },
  play: async ({ canvasElement }) => {
    const table = await within(canvasElement).findByTestId('dxos.people', undefined, LOAD);
    await expect(table.querySelector('[data-service="linear"]')).toHaveTextContent(/^Linear330/);
  },
};
