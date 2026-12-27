//
// Copyright 2025 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import * as Extensions from '@dxos/plugin-github/Extensions';
import { useSpaces } from '@dxos/react-client/echo';
import { withClientProvider } from '@dxos/react-client/testing';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { Outline } from '@dxos/types';

import { translations } from '#translations';

import { Outline as OutlineComponent } from './Outline.tsx';

const OutlineStory = ({ content = '- [x] Initial content', references, onSelectLink }: StoryArgs) => {
  const [space] = useSpaces();
  const text = useMemo(() => {
    if (space) {
      return space.db.add(Text.make({ content }));
    }
    return undefined;
  }, [space, content]);
  // The outline owns its core extensions; a host adds what only it knows about. Here that is
  // plugin-github's `#123` decoration, which in the app resolves against the project's repository.
  const extensions = useMemo(
    () =>
      references
        ? [Extensions.githubReferences({ resolve: (number) => Extensions.referenceUrl(references, number) })]
        : undefined,
    [references],
  );
  if (text) {
    return (
      <OutlineComponent.Root id={text.id} text={text} extensions={extensions} onSelectLink={onSelectLink}>
        <OutlineComponent.Content />
      </OutlineComponent.Root>
    );
  }
  return null;
};

type StoryArgs = {
  content?: string;
  /** `owner/repo` a `#123` reference resolves against; unset leaves references undecorated. */
  references?: string;
  /** Called when a promoted item's link is followed. */
  onSelectLink?: (url: string) => void;
};

const meta = {
  title: 'plugins/plugin-tasks/components/Outline',
  component: OutlineStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'column' }),
    // TODO(burdon): Create a storybook without the database.
    withClientProvider({
      createIdentity: true,
      createSpace: true,
      types: [Text.Text, Outline.Outline],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof OutlineStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/**
 * `#123` resolves to an issue or pull request in the repository the host names — the decoration
 * plugin-github contributes, which resolves it against the project's first repository.
 */
export const WithReferences: Story = {
  args: {
    content: '- [ ] Review #12752 before the release\n- [ ] Not a reference: #tag, #ff0000',
    references: 'dxos/dxos',
  },
};

const LINK_LABEL = 'Draft the plan';
const LINK_DXN = 'eid:echo:@:01JXAMPLE0000000000000000';

/**
 * A promoted item's link is followed on click or Enter, never on hover: hovering the chip is the
 * preview popover's cue (the chip's `DxAnchorActivate` reaches the window), and following the link
 * there swapped the outline for the task under the pointer.
 */
export const TestLinkActivation: Story = {
  args: {
    content: `- [x] [${LINK_LABEL}](${LINK_DXN})\n- [ ] Another item`,
    onSelectLink: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const { page } = await import('@vitest/browser/context');
    const canvas = within(canvasElement);
    // The chip renders once the editor has mounted and decorated the document.
    const anchor = await waitFor(
      () => {
        const element = canvasElement.querySelector<HTMLElement>(`dx-anchor[eid="${LINK_DXN}"]`);
        if (!element) {
          throw new Error('No anchor chip');
        }
        return element;
      },
      { timeout: 10_000 },
    );

    // The chip's own activation still reaches the window, where the app's preview popover listens.
    const activations: string[] = [];
    const listen = (event: Event) => activations.push(String((event as { state?: boolean }).state ?? 'open'));
    window.addEventListener('dx-anchor-activate', listen, { capture: true });

    await page.getByText(LINK_LABEL).hover();
    await waitFor(() => expect(activations).toContain('open'));
    await expect(args.onSelectLink).not.toHaveBeenCalled();
    await expect(canvas.getByText('Another item')).toBeVisible();

    await userEvent.click(anchor);
    await expect(args.onSelectLink).toHaveBeenCalledWith(LINK_DXN);
    await expect(args.onSelectLink).toHaveBeenCalledTimes(1);

    anchor.focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onSelectLink).toHaveBeenCalledTimes(2);
    window.removeEventListener('dx-anchor-activate', listen, { capture: true });
  },
};

/** The row menu opens on a press, not on hover; it turns a task into a plain bullet and back, and shows the shortcut that does the same. */
export const TestToggleCheckbox: Story = {
  args: {
    content: '- [ ] First\n- [ ] Second',
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const checkboxes = () => canvasElement.querySelectorAll('.cm-content input[type="checkbox"]').length;
    await waitFor(() => expect(checkboxes()).toBe(2), { timeout: 10_000 });

    const toggle = async () => {
      await userEvent.click(body.getByText('Second'));
      const trigger = await waitFor(() => {
        const element = canvasElement.querySelector<HTMLElement>('.cm-outliner-menu');
        if (!element || element.style.display === 'none') {
          throw new Error('No row menu trigger');
        }
        return element;
      });
      await userEvent.hover(trigger);
      // Longer than the delay after which an anchor opens its preview.
      await new Promise((resolve) => setTimeout(resolve, 400));
      await expect(body.queryByText('Toggle checkbox')).toBeNull();
      await userEvent.click(trigger);
      const item = (await body.findByText('Toggle checkbox')).closest('li');
      await userEvent.hover(body.getByText('Delete row'));
      await userEvent.hover(body.getByText('Toggle checkbox'));
      await waitFor(() => expect(item).toHaveAttribute('data-highlighted'));
      await expect(body.getByText('Delete row').closest('li')).not.toHaveAttribute('data-highlighted');
      await expect(item?.querySelector('kbd')).toHaveTextContent(/^(⌥|Alt)T$/);
      await userEvent.click(body.getByText('Toggle checkbox'));
    };

    await toggle();
    await waitFor(() => expect(checkboxes()).toBe(1));
    await toggle();
    await waitFor(() => expect(checkboxes()).toBe(2));
  },
};
