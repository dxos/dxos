//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { THEMES_3D } from '@dxos/react-ui-canvas/3d';

import { type StoryArgs, storyMeta } from './Editor3DStory.tsx';

/** The 3D themes, one story each, as `Editor2D/Themes` shows the 2D ones; the display bar's menu switches between them. */
const meta: Meta<StoryArgs> = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/3d/Editor3D/Themes',
  argTypes: {
    theme: { control: 'inline-radio', options: [undefined, ...THEMES_3D] },
  },
};

export default meta;

type Story = StoryObj<StoryArgs>;

/**
 * The scene's own theme, CAD.
 *
 * Test:
 * 1. The display bar names the scene's theme.
 * 2. Picking another theme from its menu draws the scene in it, and the bar names it.
 * 3. Default returns to the scene's own.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = await canvas.findByTestId('theme-trigger');

    // 1.
    await expect(trigger).toHaveTextContent('CAD');

    // 2.
    await userEvent.click(trigger);
    await userEvent.click(await within(document.body).findByTestId('theme-option-presentation'));
    await waitFor(() => expect(canvas.getByTestId('theme-trigger')).not.toHaveTextContent('CAD'));

    // 3.
    await userEvent.click(canvas.getByTestId('theme-trigger'));
    await userEvent.click(await within(document.body).findByTestId('theme-option-default'));
    await waitFor(() => expect(canvas.getByTestId('theme-trigger')).toHaveTextContent('CAD'));
  },
};

export const Presentation: Story = { args: { theme: 'presentation' } };

/** Neumorphism: solids raised from a ground of their own tone; always light, whatever the app's mode. */
export const NeuLight: Story = { args: { theme: 'neu-light' } };

/** The Neu look always dark, whatever the app's mode. */
export const NeuDark: Story = { args: { theme: 'neu-dark' } };
