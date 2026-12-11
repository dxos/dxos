//
// Copyright 2026 DXOS.org
//

import { useAtom, useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo } from 'react';

import { Doc } from '@dxos/echo-doc';
import { useObject } from '@dxos/echo-react';
import { SlideEditor, hasSlots, parseSlide, slotAtOffset, stepAtOffset } from '@dxos/react-ui-slides';
import { type Text } from '@dxos/schema';

import { Slide, SlideThemeProvider } from '#components';
import { type SlideSource, slideSourcesAtom } from '#deck';
import { slideEditorSyncAtom, useDeckTheme, useSlideTemplate } from '#hooks';
import { Presentation } from '#types';

/** Stands in for the deck of a slide with no presentation. */
const NO_SLIDES = Atom.make<SlideSource[]>([]);

/**
 * What a drawn slide takes from the slide editor: the step its cursor's click group reveals, the slot its cursor is
 * in, and a click on an element, which asks the editor to select that element's source.
 */
const useSlidePreview = (subject: Text.Text) => {
  const [content] = useObject(subject, 'content');
  const [sync, setSync] = useAtom(slideEditorSyncAtom(subject.id));
  const parsed = useMemo(() => parseSlide(content ?? ''), [content]);
  const step = sync.cursor === undefined ? undefined : stepAtOffset(parsed, sync.cursor);
  const activeSlot =
    sync.cursor !== undefined && hasSlots(parsed.layout) ? slotAtOffset(parsed, sync.cursor) : undefined;
  // With its Slide, so the slide's own fields (its image) render too.
  const slide = Presentation.getSlide(subject);
  const source = useMemo((): SlideSource => ({ kind: 'text', id: subject.id, text: subject, slide }), [subject, slide]);
  // The slide is previewed in its deck's theme: the presentation's, else its first slide's headmatter.
  const presentation = Presentation.getPresentation(subject);
  const [theme] = useObject(presentation, 'theme');
  const deck = useAtomValue(useMemo(() => (presentation ? slideSourcesAtom(presentation) : NO_SLIDES), [presentation]));
  const themeSettings = useDeckTheme(deck.length > 0 ? deck : [source], theme);

  const onSourceClick = useCallback(
    (range: [number, number]) =>
      setSync((state) => ({ ...state, select: { range, seq: (state.select?.seq ?? 0) + 1 } })),
    [setSync],
  );

  // Outside a click group every step shows, so the slide reads as it will once fully revealed.
  return {
    content: content ?? '',
    slide,
    source,
    themeSettings,
    step: step === 0 ? undefined : step,
    activeSlot,
    onSourceClick,
  };
};

export type SlidePreviewProps = {
  subject: Text.Text;
};

/**
 * The rendered slide, following the slide editor's cursor: its click group's step is revealed and its slot is
 * outlined; clicking an element asks the editor to select that element's source.
 */
export const SlidePreview = ({ subject }: SlidePreviewProps) => {
  const { source, themeSettings, step, activeSlot, onSourceClick } = useSlidePreview(subject);
  return (
    <div data-testid='presenter.slide-editor.preview' className='relative flex size-full'>
      <SlideThemeProvider settings={themeSettings}>
        <Slide.Root source={source} step={step} activeSlot={activeSlot} onSourceClick={onSourceClick}>
          {/* The panel is part of Composer, not a projection, so its scrim is the app's rather than the deck's. */}
          <Slide.Frame inset scrim='var(--color-scrim-surface)'>
            <Slide.Content />
          </Slide.Frame>
        </Slide.Root>
      </SlideThemeProvider>
    </div>
  );
};

export type SlideRegionsProps = SlidePreviewProps & {
  /** Writes the slide's markdown; where not given it is written to the slide's text. */
  onChange?: (content: string) => void;
  /**
   * Whether the slide follows the markdown editor's cursor (its click step and slot); off where that editor is
   * hidden, since a cursor no one sees would hide steps and outline a slot for no reason (default true).
   */
  followCursor?: boolean;
  /** Leaves the room the page editor's rulers take, where the slide is shown in turn with its page. */
  rulers?: boolean;
};

/**
 * The rendered slide with a frame over each box of its page, so that what a box says is typed, joined and given a
 * picture on the slide itself; every edit is written to the slide's markdown, which the slide editor shows. Unless
 * told otherwise it follows the editor's cursor as the preview does.
 */
export const SlideRegions = ({ subject, onChange, followCursor = true, rulers }: SlideRegionsProps) => {
  const preview = useSlidePreview(subject);
  const { content, slide, source, themeSettings, onSourceClick } = preview;
  const step = followCursor ? preview.step : undefined;
  const activeSlot = followCursor ? preview.activeSlot : undefined;
  const template = useSlideTemplate(Presentation.getPresentation(subject), content);
  const handleChange = useCallback(
    (next: string) => (onChange ? onChange(next) : void Doc.updateText(subject, 'content', next)),
    [subject, onChange],
  );

  const renderSlide = useCallback(
    ({ hiddenRegion }: SlideEditor.Slide) => (
      <Slide.Root
        source={source}
        step={step}
        activeSlot={activeSlot}
        onSourceClick={onSourceClick}
        hiddenRegion={hiddenRegion}
      >
        <Slide.Content />
      </Slide.Root>
    ),
    [source, step, activeSlot, onSourceClick],
  );

  return (
    <div data-testid='presenter.slide-editor.preview' className='relative flex flex-col size-full'>
      <SlideThemeProvider settings={themeSettings}>
        <SlideEditor.Root value={content} template={template} onChange={handleChange}>
          <SlideEditor.Toolbar />
          <SlideEditor.Image />
          {/* The panel is part of Composer, not a projection, so its scrim is the app's rather than the deck's. */}
          <SlideEditor.Content
            inset
            rulers={rulers}
            scrim='var(--color-scrim-surface)'
            renderSlide={renderSlide}
            onSourceClick={onSourceClick}
          />
        </SlideEditor.Root>
      </SlideThemeProvider>
    </div>
  );
};
