//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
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
import { Organization, Person, PullRequest } from '@dxos/types';

import { translations } from '#translations';

import { ACTORS } from './testing/access.ts';
import { COMPANY_TYPES } from './testing/company.ts';
import { CompanyExplorer } from './testing/CompanyExplorer.tsx';
import { COMPANY_OPERATIONS } from './testing/handlers.ts';
import { MappingView } from './testing/MappingView.tsx';
import { MOUNTS } from './testing/mounts.ts';

const meta = {
  title: 'plugins/plugin-explorer/containers/CompanyOntology',
  component: CompanyExplorer,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      // The ontology view shows the types that plugins contribute, which those given to the client alone are not.
      capabilities: [
        Capability.contribute(AppCapabilities.Schema, [...COMPANY_TYPES]),
        Capability.contribute(Capabilities.OperationHandler, COMPANY_OPERATIONS),
      ],
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [...COMPANY_TYPES],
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
    actor: { control: 'select', options: ACTORS.map(({ id }) => id) },
    tab: { control: 'inline-radio', options: ['ontology', 'access'] },
    mount: { control: 'select', options: MOUNTS.map(({ name }) => name) },
  },
} satisfies Meta<typeof CompanyExplorer>;

export default meta;

type Story = StoryObj<typeof meta>;
type Play = NonNullable<Story['play']>;

/** How long the story's identity, space and objects may take to be there. */
const LOAD = { timeout: 30_000 };

const ORGANIZATION = Type.getTypename(Organization.Organization);
const PERSON = Type.getTypename(Person.Person);
const PULL_REQUEST = Type.getTypename(PullRequest.PullRequest);

/** Opens the browser on a type from its box in the ontology, and gives what the plays do in its columns. */
const browse = async (canvasElement: HTMLElement, typename: string) => {
  const canvas = within(canvasElement);
  const box = await waitFor(() => {
    const found = canvasElement.querySelector<HTMLElement>(
      `[data-testid="schema-diagram.entity"][data-typename="${typename}"]`,
    );
    invariant(found, `no box for ${typename}`);
    return found;
  }, LOAD);
  await userEvent.click(within(box).getByTestId('schema-diagram.browse'));

  const columnAt = async (index: number) => {
    await waitFor(() => expect(canvas.getAllByTestId('column-browser.column').length).toBeGreaterThan(index), LOAD);
    return canvas.getAllByTestId('column-browser.column')[index];
  };
  return {
    canvas,
    columnAt,
    /** Shows in a column what a picker option leads to. */
    show: async (index: number, option: RegExp) => {
      await userEvent.click(within(await columnAt(index)).getByTestId('column-browser.type'));
      await userEvent.click(await within(document.body).findByRole('option', { name: option }, LOAD));
    },
    /** Chooses the card of a column that reads so; the first where no text is given. */
    open: async (index: number, text?: RegExp) => {
      const cards = await within(await columnAt(index)).findAllByTestId('object-card', undefined, LOAD);
      const card = text ? cards.find((card) => text.test(card.textContent ?? '')) : cards[0];
      invariant(card, `no card reads ${text}`);
      await userEvent.click(card);
    },
  };
};

/** Chooses the person whose card reads so in the browser, which fills the item view under the title. */
const choosePerson =
  (card: RegExp, title: RegExp = card): Play =>
  async ({ canvasElement }) => {
    const { canvas, open } = await browse(canvasElement, PERSON);
    await open(0, card);
    await waitFor(() => expect(canvas.getByTestId('company.item.title')).toHaveTextContent(title), LOAD);
    await waitFor(() => expect(canvas.getAllByTestId('company.neighbour').length).toBeGreaterThan(0), LOAD);
  };

/**
 * The whole of it with nothing withheld: the mounts, the browser on one person, and that person's fields, facets and
 * keys with where each came from, above the objects one step away.
 */
export const Explorer: Story = {
  play: choosePerson(/Omar Haddad/),
};

/**
 * A person two systems disagree on: the CRM has another job title for him than the directory, and two Slack accounts
 * name him as their owner. Each shows the value in use and the one that is not, with where both came from.
 */
export const Conflicts: Story = {
  play: async (context) => {
    await choosePerson(/Dario Kessler/)(context);
    const open = async (name: string) => {
      const conflict = context.canvasElement.querySelector<HTMLElement>(
        `[data-testid="company.item.conflict"][data-conflict="${name}"]`,
      );
      invariant(conflict, `no conflict on ${name}`);
      await userEvent.click(within(conflict).getByTestId('company.item.conflict.toggle'));
      return within(conflict).findByTestId('company.item.conflict.values');
    };
    const title = await open('jobTitle');
    await expect(title).toHaveTextContent(/in useHead of SalesDirectory/);
    await expect(title).toHaveTextContent(/not usedVP Sales, AmericasCRM/);
    const profile = await open('slackProfile');
    await expect(profile).toHaveTextContent(/in usedario/);
    await expect(profile).toHaveTextContent(/not useddkessler/);
  },
};

/** A person only GitHub knows: a facet and a key and no field, called by the name the facet has. */
export const FacetOnly: Story = {
  play: choosePerson(/idrisb/, /Idris Bekele/),
};

/** The thirteen types and the one relation, each with the systems that feed it and the faces of those who read it. */
export const Ontology: Story = {};

/** An engineer's view: compensation withheld, and of the deals and notes only those of the pipeline all staff read. */
export const OntologyAsEngineer: Story = {
  args: { actor: 'emp_omar' },
};

/** The group that reads compensation, which has no seat in the issue tracker or on GitHub. */
export const OntologyAsPeopleOperations: Story = {
  args: { actor: 'emp_petra' },
};

/** One mount chosen: what its tables become, and the credential the gateway reads it with, which has expired. */
export const Mount: Story = {
  args: { mount: 'crm' },
};

/** From a pull request to its author: the login GitHub gives is a key of the one Person the directory made. */
export const Browser: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, columnAt, show, open } = await browse(canvasElement, PULL_REQUEST);
    await open(0);
    await show(1, /AuthoredBy/);
    await open(1);
    // The column after a relation opens on its target, which is the author.
    await open(2);
    await waitFor(
      () => expect(within(canvas.getByTestId('company.item.keys')).getByText('github.com')).toBeVisible(),
      LOAD,
    );
    await expect(await columnAt(2)).toHaveAttribute('data-count', '1');
  },
};

/** A customer for an engineer: the company is there, and its deal is not. */
export const BrowserAsEngineer: Story = {
  args: { actor: 'emp_omar' },
  play: async ({ canvasElement }) => {
    const { canvas, show, open } = await browse(canvasElement, ORGANIZATION);
    await open(0, /Northpine Robotics/);
    await show(1, /Deal via Organization/);
    await waitFor(
      () => expect(canvas.getAllByTestId('column-browser.column')[1]).toHaveAttribute('data-count', '0'),
      LOAD,
    );
  },
};

/** An engineer looks at a colleague: the compensation facet is there and withheld, and says why when asked. */
export const ExplorerAsEngineer: Story = {
  args: { actor: 'emp_omar' },
  play: async (context) => {
    await choosePerson(/Felix Andersen/)(context);
    const canvas = within(context.canvasElement);
    await expect(canvas.getByTestId('company.item.withheld')).toBeVisible();
  },
};

/** People Operations looks at the same colleague: compensation is there, and may be written. */
export const ExplorerAsPeopleOperations: Story = {
  args: { actor: 'emp_petra' },
  play: choosePerson(/Felix Andersen/),
};

/** An agent that acts for one person, with what that person lent it and no more. */
export const ExplorerAsAgent: Story = {
  args: { actor: 'agent_dario' },
  play: choosePerson(/Dario Kessler/),
};

/** A type chosen in the ontology lists the operations that take it or give it, in the explorer's own panel. */
export const Operations: Story = {
  play: async ({ canvasElement }) => {
    const box = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        `[data-testid="schema-diagram.entity"][data-typename="${PERSON}"]`,
      );
      invariant(found, 'no box for a person');
      return found;
    }, LOAD);
    await userEvent.click(box);
    const list = await within(canvasElement).findByTestId('operation-list', undefined, LOAD);
    for (const name of ['updateCompensation', 'Research person', 'Schedule a one-to-one']) {
      await expect(list).toHaveTextContent(name);
    }
    // The data says what a read would, so no read is offered.
    await expect(list).not.toHaveTextContent('readPerson');
  },
};

/** An engineer calls two operations on a colleague: the one that asks nothing of him is accepted, and the gateway denies the other. */
export const OperationsOnObject: Story = {
  args: { actor: 'emp_omar' },
  play: async (context) => {
    await choosePerson(/Felix Andersen/)(context);
    const section = within(context.canvasElement).getByTestId('company.item.operations');
    const run = async (name: string) => {
      const row = section.querySelector<HTMLElement>(`[data-operation="${name}"]`);
      invariant(row, `no operation ${name}`);
      await userEvent.click(within(row).getByTestId('company.item.operation.run'));
      return within(row).findByTestId('company.item.operation.outcome');
    };
    const allowed = await run('Summarize open work');
    await expect(allowed).toHaveAttribute('data-outcome', 'Called');
    const denied = await run('updateCompensation');
    await expect(denied).toHaveAttribute('data-outcome', 'Denied');
    await expect(denied).toHaveTextContent(/^Denied: \S/);
  },
};

/** Who may do what: actors, groups, the grants each holds and how, the services and the vault. */
export const Access: Story = {
  args: { tab: 'access' },
};

export const AccessAsEngineer: Story = {
  args: { tab: 'access', actor: 'emp_omar' },
  play: async ({ canvasElement }) => {
    const permissions = await within(canvasElement).findByTestId('company.access.permissions', undefined, LOAD);
    const pill = within(permissions)
      .getAllByTestId('company.access.scope')
      .find((element) => element.textContent?.includes('#general'));
    invariant(pill, 'no grant on the general channel');
    await userEvent.hover(pill);
    const card = await within(document.body).findByTestId('company.access.grant');
    await expect(card).toHaveTextContent(/Through group Engineering, in group Alien Labs/);
    await expect(card).toHaveTextContent('/service/slack/write');
  },
};

export const AccessAsPeopleOperations: Story = {
  args: { tab: 'access', actor: 'emp_petra' },
};

/** The agent may read a deal through the gateway and may not move one: its person lent it the one and not the other. */
export const AccessAsAgent: Story = {
  args: { tab: 'access', actor: 'agent_dario' },
  play: async ({ canvasElement }) => {
    const operation = (name: string) =>
      waitFor(() => {
        const found = canvasElement.querySelector<HTMLElement>(`[data-operation="${name}"]`);
        invariant(found, `no operation ${name}`);
        return found;
      }, LOAD);
    await expect(await operation('readDeal')).toHaveAttribute('data-permitted', 'true');
    await expect(await operation('updateDealStage')).toHaveAttribute('data-permitted', 'false');
  },
};

/** A group says who is in it, and what it was given across the services. */
export const AccessGroups: Story = {
  args: { tab: 'access' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('company.access.section.groups', undefined, LOAD));
    const row = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>('[data-group="engineering"] button');
      invariant(found, 'no Engineering group');
      return found;
    }, LOAD);
    await userEvent.click(row);
    await expect(canvas.getByTestId('company.access.group')).toHaveTextContent('Engineering');
    await expect(
      within(canvas.getByTestId('company.access.members')).getAllByTestId('company.access.member'),
    ).toHaveLength(7);
    const given = within(canvas.getByTestId('company.access.given')).getByTestId('company.access.permissions');
    await expect(
      [...given.querySelectorAll<HTMLElement>('[data-system]')].map(({ dataset }) => dataset.system),
    ).toEqual(['github', 'linear', 'slack']);
    const [company] = within(canvas.getByTestId('company.access.parents')).getAllByTestId(
      'company.access.member-group',
    );
    await userEvent.click(company);
    await expect(canvas.getByTestId('company.access.group')).toHaveTextContent('Alien Labs');
    await expect(
      within(canvas.getByTestId('company.access.members')).getAllByTestId('company.access.member-group'),
    ).toHaveLength(5);
  },
};

/** The withheld marker leads to the answer: the check the permission package made, and what it would take. */
export const AccessWhyWithheld: Story = {
  args: { actor: 'emp_omar' },
  play: async (context) => {
    await choosePerson(/Felix Andersen/)(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(canvas.getByTestId('company.item.withheld'));
    const explained = await canvas.findByTestId('company.access.explained', undefined, LOAD);
    await expect(explained).toHaveTextContent(/compensation facet of Felix Andersen/);
    await expect(explained.querySelector('[data-answer="denied"]')).not.toBeNull();
  },
};

/** A face on a type's box leads to that actor's access, with each check the type comes to. */
export const AccessFromOntology: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const face = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        `[data-testid="company.readers"][data-typename="${PERSON}"] [data-testid="company.reader-face"]`,
      );
      invariant(found, 'no face on the person type');
      return found;
    }, LOAD);
    await userEvent.click(face);
    const explained = await canvas.findByTestId('company.access.explained', undefined, LOAD);
    await expect(explained).toHaveTextContent(/read Person objects/i);
    await expect(explained.querySelector('[data-answer="allowed"]')).not.toBeNull();
  },
};

/** The scope of a grant leads to what it covers: here the one object whose compensation its owner may read. */
export const AccessToOntology: Story = {
  args: { tab: 'access', actor: 'emp_omar' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const scope = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        '[data-testid="company.access.scope"][data-scope="object"]',
      );
      invariant(found, 'no grant on one object');
      return found;
    }, LOAD);
    await userEvent.click(scope);
    await waitFor(() => expect(canvas.getByTestId('company.item.title')).toHaveTextContent(/Omar Haddad/), LOAD);
  },
};

/** Two mounts as they are written, beside the one Person they make. */
export const Mapping: Story = {
  render: () => <MappingView />,
};
