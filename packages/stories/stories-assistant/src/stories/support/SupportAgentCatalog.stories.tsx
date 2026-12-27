//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { CORPUS } from '@dxos/stories-support/testing';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';

import { StoryRole } from '../../modules/index.ts';
import {
  SUPPORT_DELEGATED,
  SUPPORT_REQUEST,
  SUPPORT_SESSIONS,
  type SupportSessionKey,
  supportSessionDone,
} from '../../scripts/index.ts';
import { ProductCatalogPlugin, ProductCatalogSkill, storyParameters } from '../../testing/index.ts';
import { renderSupport, supportAgentStory, supportChats, supportColumns } from './SupportStory.tsx';

/**
 * {@link SupportAgent} with the host's services on the right. The host provides a product catalog as a service, and
 * the support sessions reach it through an operation: each looks its product up before it writes or answers. The
 * services column shows the catalog's card, which fills in once the first lookup builds it and counts the calls the
 * sessions make, then folds every other provider the story's service broker reaches.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/support/SupportAgentCatalog',
  render: renderSupport,
  parameters: storyParameters,
};

export default meta;

type Story = StoryObj<typeof meta>;

const supportAgentCatalog: Story = {
  ...supportAgentStory({
    script: 'supportAgentCatalog',
    plugins: [ProductCatalogPlugin()],
    skills: [ProductCatalogSkill.key],
  }),
  args: {
    layout: [...supportColumns, [supportChats], [StoryRole.Services]],
    columns: 'minmax(18rem,22rem)_minmax(18rem,22rem)_1fr_minmax(20rem,24rem)',
  },
};

/**
 * The support inbox, its agent and the host's services, scripted (offline).
 *
 * Test:
 * 1. Click "Start the generators": twelve messages run through the pipeline; seven end in a cited draft, six in a task.
 * 2. Click the chip that asks the agent to work the open support tasks: it starts a session for each of two questions.
 * 3. Each session looks its product up in the product catalog: the catalog's card in the services column fills in and
 *    counts two calls, listed below the stack.
 * 4. Each session's draft appears in the Drafts column citing its document, and its task is done.
 */
export const Default: Story = { ...supportAgentCatalog };

const TIMEOUT = { timeout: 60_000 };

/** {@link Default} driven by a play function: both sessions call the catalog, then draft cited replies. */
export const Scripted: Story = {
  ...supportAgentCatalog,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const rows = (list: string) => within(canvas.getByTestId(list)).queryAllByTestId(`${list}.item`);
    const catalogCard = () =>
      canvas
        .getByTestId('services-module')
        .querySelector('[data-testid="service-card"][data-service="productCatalog"]');

    await step('The catalog is listed before anything uses it', async () => {
      await waitFor(() => expect(catalogCard()).not.toBeNull(), TIMEOUT);
      await expect(catalogCard()?.getAttribute('data-built')).toBe('false');
    });

    await step('Every message runs through the pipeline', async () => {
      await userEvent.click(await canvas.findByTestId('support.play', {}, TIMEOUT));
      await waitFor(() => expect(rows('support.messages')).toHaveLength(CORPUS.length), TIMEOUT);
      await waitFor(() => expect(rows('support.drafts')).toHaveLength(7), TIMEOUT);
    });

    await step('The agent hands the two questions it can research to sessions', async () => {
      await userEvent.click(await canvas.findByRole('button', { name: SUPPORT_REQUEST }, TIMEOUT));
      await canvas.findAllByText(new RegExp(SUPPORT_DELEGATED), {}, { timeout: 90_000 });
    });

    await step('Each session looks its product up, then drafts a cited reply', async () => {
      for (const key of Object.keys(SUPPORT_SESSIONS) as SupportSessionKey[]) {
        await canvas.findAllByText(new RegExp(supportSessionDone(key)), {}, { timeout: 120_000 });
      }
      await waitFor(() => expect(rows('support.drafts')).toHaveLength(9), TIMEOUT);
      await expect(catalogCard()?.getAttribute('data-built')).toBe('true');
      const calls = canvas.getAllByTestId('services-module.call').map((call) => call.textContent);
      for (const { product } of Object.values(SUPPORT_SESSIONS)) {
        await expect(calls).toContainEqual(expect.stringContaining(`lookup("${product}") found`));
      }
    });
  },
};
