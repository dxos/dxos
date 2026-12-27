//
// Copyright 2026 DXOS.org
//

import React, { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { mx } from '@dxos/ui-theme';

/** Slides are laid out at this size and scaled to the room there is, so that they never reflow. */
const WIDTH = 1280;
const HEIGHT = 720;

// Plain boxes on purpose: a slide is a fixed canvas for reading at a distance, with more room than the theme's steps.

export type Slide = { title: string; content: ReactNode };

export type DeckProps = { slides: readonly Slide[]; start?: number };

/** Slides, one at a time: the arrow keys, the space bar or the buttons move between them. */
export const Deck = ({ slides, start = 0 }: DeckProps) => {
  const [index, setIndex] = useState(start);
  const [scale, setScale] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const deckRef = useRef<HTMLDivElement>(null);
  const move = (delta: number) => setIndex((index) => Math.min(slides.length - 1, Math.max(0, index + delta)));

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) {
      return;
    }
    const observer = new ResizeObserver(() =>
      setScale(Math.min(stage.clientWidth / WIDTH, stage.clientHeight / HEIGHT)),
    );
    observer.observe(stage);
    // So that the arrow keys work without a click.
    deckRef.current?.focus();
    return () => observer.disconnect();
  }, []);

  const handleKeyDown = (event: KeyboardEvent) => {
    const delta =
      event.key === 'ArrowRight' || event.key === 'PageDown' || (event.key === ' ' && event.target === deckRef.current)
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'PageUp'
          ? -1
          : 0;
    if (delta !== 0) {
      event.preventDefault();
      move(delta);
    }
  };

  const { title, content } = slides[index];
  return (
    <div
      ref={deckRef}
      role='region'
      aria-roledescription='slides'
      aria-label='About the QA plugin'
      tabIndex={0}
      className='flex size-full flex-col bg-base-surface outline-hidden'
      onKeyDown={handleKeyDown}
    >
      <div ref={stageRef} className='relative flex-1 overflow-hidden'>
        <section
          aria-label={title}
          aria-live='polite'
          className='absolute start-1/2 top-1/2 flex origin-top-left flex-col gap-8 p-14'
          style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale}) translate(-50%, -50%)` }}
        >
          <h1 className='text-4xl font-semibold tracking-tight'>{title}</h1>
          <div className='flex dx-grow flex-col text-xl leading-relaxed'>{content}</div>
        </section>
      </div>
      <Layout.Flex align='center' justify='center' gap='sm' classNames='h-12 shrink-0 text-sm text-fg-muted'>
        <Button.Root
          variant='ghost'
          iconOnly
          icon='ph--caret-left--regular'
          label='Previous slide'
          disabled={index === 0}
          onClick={() => move(-1)}
        />
        <span className='w-14 text-center tabular-nums'>
          {index + 1} / {slides.length}
        </span>
        <Button.Root
          variant='ghost'
          iconOnly
          icon='ph--caret-right--regular'
          label='Next slide'
          disabled={index === slides.length - 1}
          onClick={() => move(1)}
        />
      </Layout.Flex>
    </div>
  );
};

Deck.displayName = 'Deck';

type ScreenshotSlideProps = {
  src: string;
  alt: string;
  /** A tall picture stands beside its notes, and a wide one above them. */
  tall?: boolean;
  notes: readonly (readonly [term: string, text: string])[];
};

/** A picture of a view, and what to look at in it. */
export const ScreenshotSlide = ({ src, alt, tall, notes }: ScreenshotSlideProps) => (
  <div className={mx('flex dx-grow gap-8', !tall && 'flex-col')}>
    <div className={mx(tall ? 'order-last flex min-h-0 items-start justify-end' : 'dx-grow')}>
      <img src={src} alt={alt} className='max-h-full max-w-full rounded-md border border-separator' />
    </div>
    <dl
      className={mx(
        'grid shrink-0 gap-x-10 gap-y-6 text-lg leading-snug',
        tall ? 'w-1/2 content-start' : 'grid-cols-3',
      )}
    >
      {notes.map(([term, text]) => (
        <div key={term}>
          <dt className='font-semibold'>{term}</dt>
          <dd className='text-fg-muted'>{text}</dd>
        </div>
      ))}
    </dl>
  </div>
);

ScreenshotSlide.displayName = 'ScreenshotSlide';
