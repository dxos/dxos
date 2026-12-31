//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { type Client, useClient } from '@dxos/react-client';
import { type Space, useSpaces } from '@dxos/react-client/echo';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as Select from '@dxos/react-ui/Select';
import * as Tag from '@dxos/react-ui/Tag';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Organization } from '@dxos/types';

import { translations } from '#translations';

import { SpaceExplorerArticle } from './SpaceExplorerArticle.tsx';
import {
  COMPANY_TYPES,
  READERS,
  type SeedResult,
  SOURCE_BADGES,
  SOURCE_LABELS,
  seedCompany,
  withheldFrom,
} from './testing/company.ts';

/** The choice of no reader, to whom no row is withheld. */
const EVERYTHING = 'everything';

const READER_ITEMS = [
  { value: EVERYTHING, label: 'All five systems, nothing withheld' },
  ...READERS.map(({ id, name, title }) => ({ value: id, label: `${name} · ${title}` })),
];

type View = { space: Space; seeded: SeedResult };

/** A space that holds the rows of the company one reader may read. */
const createView = (client: Client, reader: string | undefined): Effect.Effect<View> =>
  Effect.gen(function* () {
    const space = yield* Effect.promise(() => client.spaces.create({ name: reader ?? EVERYTHING }));
    yield* Effect.promise(() => space.waitUntilReady());
    const seeded = seedCompany(space.db, reader);
    yield* Effect.promise(() => space.db.flush({ indexes: true }));
    return { space, seeded };
  });

/**
 * The reader's view of the company. The explorer reads a whole database, so each reader gets a space of their own with
 * the rows they may read, made when first chosen.
 */
const useReaderView = (reader: string | undefined): View | undefined => {
  const client = useClient();
  // The identity is there once its first space is, and a space cannot be made before it.
  const isReady = useSpaces().length > 0;
  const views = useRef(new Map<string, Promise<View>>());
  const [view, setView] = useState<View>();
  useEffect(() => {
    if (!isReady) {
      return;
    }
    let isCurrent = true;
    setView(undefined);
    const key = reader ?? EVERYTHING;
    const pending = views.current.get(key) ?? EffectEx.runPromise(createView(client, reader));
    views.current.set(key, pending);
    void pending.then((made) => {
      if (isCurrent) {
        setView(made);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [client, reader, isReady]);
  return view;
};

type CompanyStoryProps = {
  /** The directory id of the person whose view opens; everything where unset. */
  reader?: string;
};

const CompanyStory = ({ reader: initial }: CompanyStoryProps) => {
  const [reader, setReader] = useState(initial);
  useEffect(() => setReader(initial), [initial]);
  const view = useReaderView(reader);
  const withheld = useMemo(() => withheldFrom(reader), [reader]);

  return (
    <Flex column classNames='dx-fill'>
      <Toolbar.Root classNames='gap-2 px-2' data-testid='company.access'>
        <Icon.Icon icon='ph--eye--regular' />
        <span className='shrink-0'>View as</span>
        <Select.Root
          items={READER_ITEMS}
          value={[reader ?? EVERYTHING]}
          onValueChange={({ value }) => setReader(value[0] === EVERYTHING ? undefined : value[0])}
        >
          <Select.Trigger aria-label='View as' data-testid='company.reader' />
          <Select.Content>
            {READER_ITEMS.map((item) => (
              <Select.Item key={item.value} item={item} />
            ))}
          </Select.Content>
        </Select.Root>
        {view && (
          <span className='text-fg-subtle shrink-0' data-testid='company.visible'>
            {view.seeded.visible} of {view.seeded.total} rows
          </span>
        )}
        {withheld.length > 0 && <span className='text-fg-subtle shrink-0'>{withheld.length} withheld</span>}
        <Flex gap='sm' align='center' classNames='overflow-hidden' data-testid='company.withheld'>
          {withheld.map(({ id, system, title }) => (
            <Tag.Tag key={id} hue='rose' classNames='shrink-0' title={id}>
              {SOURCE_LABELS[system]}: {title}
            </Tag.Tag>
          ))}
        </Flex>
      </Toolbar.Root>
      <div className='dx-grow'>
        {view ? (
          <SpaceExplorerArticle
            key={view.space.id}
            role={AppSurface.Article.role}
            attendableId={view.space.id}
            db={view.space.db}
            badges={SOURCE_BADGES}
          />
        ) : (
          <Loading data={{ reader: reader ?? EVERYTHING }} />
        )}
      </div>
    </Flex>
  );
};

const meta = {
  title: 'plugins/plugin-explorer/containers/CompanyOntology',
  render: CompanyStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      // The ontology view shows the types that plugins contribute, which those given to the client alone are not.
      capabilities: [Capability.contribute(AppCapabilities.Schema, [...COMPANY_TYPES])],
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
    reader: { control: 'select', options: READERS.map(({ id }) => id) },
  },
} satisfies Meta<typeof CompanyStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** How long the story's identity, space and objects may take to be there. */
const LOAD = { timeout: 30_000 };

const ORGANIZATION = Type.getTypename(Organization.Organization);

/** The fifteen types of the company with their references, each marked with the systems that feed it. */
export const Ontology: Story = {};

/** An engineer's view: no compensation, and of the deals and notes only those of the pipeline all staff read. */
export const OntologyAsEngineer: Story = {
  args: { reader: 'emp_omar' },
};

/** The one reader of compensation, who has no seat in the issue tracker. */
export const OntologyAsPeopleOperations: Story = {
  args: { reader: 'emp_petra' },
};

/** Opens the browser on the organizations and goes from a customer to its deals, and from a deal to its notes. */
const browseCustomer: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const box = await waitFor(() => {
    const found = canvasElement.querySelector<HTMLElement>(`[data-typename="${ORGANIZATION}"]`);
    invariant(found, 'no box for the organization type');
    return found;
  }, LOAD);
  await userEvent.click(within(box).getByTestId('schema-diagram.browse'));

  const columnAt = async (index: number) => {
    await waitFor(() => expect(canvas.getAllByTestId('column-browser.column').length).toBeGreaterThan(index), LOAD);
    return canvas.getAllByTestId('column-browser.column')[index];
  };
  const show = async (index: number, option: RegExp) => {
    await userEvent.click(within(await columnAt(index)).getByTestId('column-browser.type'));
    await userEvent.click(await within(document.body).findByRole('option', { name: option }, LOAD));
  };
  const open = async (index: number, text: RegExp) => {
    const cards = await within(await columnAt(index)).findAllByTestId('object-card', undefined, LOAD);
    const card = cards.find((card) => text.test(card.textContent ?? ''));
    invariant(card, `no card reads ${text}`);
    await userEvent.click(card);
  };

  await open(0, /Northpine Robotics/);
  await show(1, /Deal via Organization/);
  await within(await columnAt(1)).findAllByTestId('column-browser.count', undefined, LOAD);
};

/** From a customer of the CRM to its deals and their notes, which the Enterprise pipeline governs. */
export const Browser: Story = {
  play: async (context) => {
    await browseCustomer(context);
    const canvas = within(context.canvasElement);
    const [, deals] = canvas.getAllByTestId('column-browser.column');
    const [deal] = await within(deals).findAllByTestId('object-card', undefined, LOAD);
    await userEvent.click(deal);
    await waitFor(() => expect(canvas.getAllByTestId('column-browser.column').length).toBeGreaterThan(2), LOAD);
    await userEvent.click(within(canvas.getAllByTestId('column-browser.column')[2]).getByTestId('column-browser.type'));
    await userEvent.click(await within(document.body).findByRole('option', { name: /Note via Deal/ }, LOAD));
    await waitFor(
      () =>
        expect(
          within(canvas.getAllByTestId('column-browser.column')[2]).getAllByTestId('object-card').length,
        ).toBeGreaterThan(0),
      LOAD,
    );
  },
};

/** The same customer for an engineer: the company is there, and its deal is not. */
export const BrowserAsEngineer: Story = {
  args: { reader: 'emp_omar' },
  play: async (context) => {
    await browseCustomer(context);
    const canvas = within(context.canvasElement);
    await waitFor(
      () => expect(canvas.getAllByTestId('column-browser.column')[1]).toHaveAttribute('data-count', '0'),
      LOAD,
    );
  },
};
