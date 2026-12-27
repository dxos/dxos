//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, waitFor } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { query, slide } from '../../testing/slideStory.tsx';
import { SlideFrame } from '../canvas.tsx';
import { AUTOSIZE_MIN, AUTOSIZE_VARIABLE } from './autosize.ts';
import { MarkdownSlide, type MarkdownSlideProps } from './MarkdownSlide.tsx';

// A one-second 32×18 WebM, inlined so the story needs no network.
const VIDEO =
  'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAJVEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEyTbuMU6uEHFO7a1OsggI/7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjMuMS4xMDJXQYxMYXZmNjMuMS4xMDJEiYhAj0AAAAAAABZUrmvXrgEAAAAAAABO14EBc8WIgtz4bGKvzVCcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QO5rKA4JCwgSC6gRKagQJVsIRVuYEBVe6BAOwBAAAAAAAAAgAAElTDZ/pzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYzLjEuMTAyc3PVY8CLY8WIgtz4bGKvzVBnyKBFo4dFTkNPREVSRIeTTGF2YzYzLjEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnVAiOeBAKO+gQAAgNACAJ0BKiAAEgAARwiFhYiFhIgCAgJ1qgP4AgghCD0A/vp5X/+p0/qdP6nT/6nT/9yAeyAeyAfv3ACjlYEA+gCxAQABEBAAGAAYWC/0AAhwAKOVgQH0ALEBAAEQEAAYABhYL/QACHAAo5WBAu4AsQEAARAQABgAGFgv9AAIcAAcU7trkbuPs4EAt4r3gQHxggGx8IED';

const DefaultStory = (props: MarkdownSlideProps) => (
  <SlideFrame inset>
    <MarkdownSlide {...props} />
  </SlideFrame>
);

/**
 * What the renderer does with a slide's content, rather than what a slide can be made to look like: the background
 * video it mounts, code fence directives, and click steps. What each layout and each tag offers is shown under
 * `layouts/` and `tags/`.
 */
const meta = {
  title: 'ui/react-ui-slides/MarkdownSlide',
  component: MarkdownSlide,
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof MarkdownSlide>;

export default meta;

type Story = StoryObj<typeof meta>;

export const VideoBackground: Story = {
  args: {
    content: slide({ backgroundVideo: VIDEO, backgroundOpacity: 0.6 }, '# Video background'),
  },
  play: async ({ canvasElement }) => {
    const video = await query(canvasElement, '[data-slide-background] video');
    await expect(video).toBeInstanceOf(HTMLVideoElement);
    if (video instanceof HTMLVideoElement) {
      await expect(video.autoplay && video.muted && video.loop && video.playsInline).toBe(true);
    }
  },
};

export const Code: Story = {
  args: {
    content: [
      '# Code',
      '',
      '```ts {2}',
      'const values = [1, 2, 3];',
      'const sum = values.reduce((total, value) => total + value, 0);',
      'console.log(sum);',
      '```',
    ].join('\n'),
  },
  play: async ({ canvasElement }) => {
    // Prism loads the grammar asynchronously; inline styles drop its class names, but `token` stays.
    await query(canvasElement, 'pre span.token', 5_000);
    const highlighted = canvasElement.querySelectorAll('pre .bg-hover-surface');
    await expect(highlighted).toHaveLength(1);
    await expect(highlighted[0].textContent).toContain('reduce');
  },
};

/** `{lines:true}` numbers the lines, alongside a highlighted line. */
export const CodeLineNumbers: Story = {
  args: {
    content: [
      '# Code with line numbers',
      '',
      '```ts {2}{lines:true}',
      'const values = [1, 2, 3];',
      'const sum = values.reduce((total, value) => total + value, 0);',
      'console.log(sum);',
      '```',
    ].join('\n'),
  },
  play: async ({ canvasElement }) => {
    await query(canvasElement, 'pre span.token', 5_000);
    const numbers = [...canvasElement.querySelectorAll('pre .linenumber')].map((element) => element.textContent);
    await expect(numbers).toEqual(['1', '2', '3']);
    await expect(canvasElement.querySelectorAll('pre .bg-hover-surface')).toHaveLength(1);
  },
};

export const Clicks: Story = {
  args: {
    step: 1,
    content: ['# Clicks', '', '<v-clicks>', '', '- one', '- two', '- three', '', '</v-clicks>'].join('\n'),
  },
  play: async ({ canvasElement }) => {
    await query(canvasElement, 'li[data-step="1"]');
    await expect(canvasElement.querySelectorAll('li.invisible')).toHaveLength(2);
  },
};

const POINTS = Array.from(
  { length: 14 },
  (_, index) => `- Point ${index + 1}: a line long enough to say something about the slide it is on.`,
);

/** `autosize: true` shrinks the body, but not the title, until the slide's one cell holds every point. */
export const Autosize: Story = {
  args: {
    content: slide({ autosize: true }, ['# Autosize', '', ...POINTS].join('\n')),
  },
  play: async ({ canvasElement }) => {
    const element = await query(canvasElement, '[data-slide][data-autosize]');
    const scale = () => Number(element instanceof HTMLElement ? element.style.getPropertyValue(AUTOSIZE_VARIABLE) : '');
    await waitFor(() => expect(scale()).toBeGreaterThan(0));
    await expect(scale()).toBeGreaterThan(AUTOSIZE_MIN);
    await expect(scale()).toBeLessThan(1);
    for (const cell of element.querySelectorAll('[data-region]')) {
      await expect(cell.scrollHeight).toBeLessThanOrEqual(cell.clientHeight + 1);
    }
    const sizes = (selector: string) =>
      [...element.querySelectorAll(selector)].map((node) => node.getBoundingClientRect().height);
    // The title keeps the size the theme gives it, so it is no smaller than a point that was shrunk.
    await expect(Math.min(...sizes('h1'))).toBeGreaterThan(Math.max(...sizes('li')));
  },
};

/** What a region embeds keeps its size while the points beside it shrink. */
export const AutosizeEmbed: Story = {
  args: {
    content: slide({ autosize: true }, ['# Autosize', '', ...POINTS, '', '<Surface ref="echo:///A" />'].join('\n')),
  },
  play: async ({ canvasElement }) => {
    const element = await query(canvasElement, '[data-slide][data-autosize]');
    /** The scale an element is drawn at inside the slide: `zoom` multiplies down the tree. */
    const zoom = (selector: string) => {
      let scale = 1;
      for (let node = element.querySelector(selector); node && node !== element; node = node.parentElement) {
        scale *= Number(getComputedStyle(node).zoom);
      }
      return scale;
    };
    await waitFor(() => expect(zoom('li')).toBeLessThan(1));
    await expect(zoom('[data-embed]')).toBe(1);
    await expect(zoom('h1')).toBe(1);
  },
};

/** A body that fits is left at its own size. */
export const AutosizeFits: Story = {
  args: {
    content: slide({ autosize: true }, ['# Autosize', '', ...POINTS.slice(0, 3)].join('\n')),
  },
  play: async ({ canvasElement }) => {
    const element = await query(canvasElement, '[data-slide][data-autosize]');
    await expect(element instanceof HTMLElement && element.style.getPropertyValue(AUTOSIZE_VARIABLE)).toBe('');
    await expect(canvasElement.querySelectorAll('li')).toHaveLength(3);
  },
};
