//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useState } from 'react';

import * as AppHooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { useAttention } from '@dxos/react-ui-attention';
import { type LayoutName } from '@dxos/react-ui-slides';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { AddSlideButton, Deck, SectionPicker, newSlideContent } from '#components';
import { type SlideSource } from '#deck';
import {
  useGridSize,
  useIsPresenting,
  useKeptLayouts,
  usePresentationDeck,
  usePresentedIndex,
  usePresentedPositions,
  useSetPresenting,
  useSlideIndex,
} from '#hooks';
import { Presentation, PresenterSurface } from '#types';

import { PresenterNamespace } from '../../namespace.ts';
import PresentedOverlay from '../PresentedOverlay/index.ts';

export type PresentationArticleProps = AppSurface.ObjectArticleProps<Presentation.Presentation>;

/**
 * A presentation's slides as a grid, presented fullscreen in place; the current slide is per-viewer view state.
 */
export const PresentationArticle = ({ role, subject, attendableId }: PresentationArticleProps) => {
  const readonly = ToolkitHooks.useReadOnly();
  const { t } = Hooks.useTranslation(PresenterNamespace.key);
  const slides = usePresentationDeck(subject);
  useKeptLayouts(subject);
  const [theme] = useObject(subject, 'theme');
  const [footer] = useObject(subject, 'footer');
  const [index, setIndex] = useSlideIndex(Obj.getURI(subject), slides.length);
  const [gridSize, setGridSize] = useGridSize(Obj.getURI(subject));
  const fullscreen = useIsPresenting(subject);
  // Presenting leaves out hidden slides; the stored index stays a position in the whole deck, as the grid shows it.
  // Positions, not ids: an object linked twice yields two slides with one id.
  const positions = usePresentedPositions(subject);
  const presented = usePresentedIndex(slides, positions, index, setIndex);
  const setPresenting = useSetPresenting(subject);
  // Only the attended article takes focus, so opening one unattended (or a reload) leaves the caret where it is.
  const { hasAttention } = useAttention(attendableId);

  const handleFullscreenChange = useCallback(
    (next: boolean) => {
      void setPresenting(next);
    },
    [setPresenting],
  );

  const { invokePromise } = AppHooks.useOperationInvoker();

  // The caret of the add button picks the layout every later add uses.
  const [newSlideLayout, setNewSlideLayout] = useState<LayoutName>('default');
  /** Opens a section in its own editor (a slide's, or the linked object's article). */
  const openSection = useCallback(
    (id: string) => {
      const db = Obj.getDatabase(subject);
      if (!db) {
        return;
      }
      void invokePromise(LayoutOperation.Open, {
        subject: [GraphPath.getCollectionObjectPath(GraphPath.getObjectPathFromObject(subject), id)],
        workspace: GraphPath.getSpacePath(db.spaceId),
      });
    },
    [invokePromise, subject],
  );

  const handleOpenSlide = useCallback(
    (slideIndex: number) => {
      const slide = slides[slideIndex];
      if (slide) {
        openSection(slide.id);
      }
    },
    [slides, openSection],
  );

  // A new slide is added last, made current and opened for editing.
  const handleAddSlide = useCallback(() => {
    const text = Presentation.addSlide(subject, newSlideContent(newSlideLayout));
    setIndex(slides.length, slides.length + 1);
    openSection(text.id);
  }, [subject, newSlideLayout, slides.length, setIndex, openSection]);

  // Each tile opens its slide's node's actions (the navtree's, e.g. delete and hide) as the app's context menu.
  const contextMenuId = useCallback(
    (slide: SlideSource) => GraphPath.getCollectionObjectPath(GraphPath.getObjectPathFromObject(subject), slide.id),
    [subject],
  );

  const handlePlaySlide = useCallback(
    (slideIndex: number) => {
      setIndex(slideIndex, slides.length);
      void setPresenting(true);
    },
    [slides.length, setIndex, setPresenting],
  );

  const handleMoveSlide = useCallback(
    (from: number, to: number) => {
      Presentation.move(subject, from, to);
    },
    [subject],
  );

  return (
    <Deck.Root
      slides={fullscreen ? presented.slides : slides}
      index={fullscreen ? presented.index : index}
      onIndexChange={fullscreen ? presented.onIndexChange : setIndex}
      fullscreen={fullscreen}
      onFullscreenChange={handleFullscreenChange}
      attendableId={attendableId}
      autoFocus={hasAttention}
      theme={theme}
      footer={footer}
      // The grid shows hidden slides too, and numbers the rest as the presentation will.
      presented={fullscreen ? undefined : positions}
    >
      <Panel.Root role={role} asChild>
        <Deck.Content>
          {!fullscreen && (
            <Panel.Header>
              <Toolbar.Root>
                {!readonly && (
                  <>
                    <AddSlideButton layout={newSlideLayout} onLayoutChange={setNewSlideLayout} onAdd={handleAddSlide} />

                    <SectionPicker presentation={subject} />
                  </>
                )}
                <div className='grow' />
                <Surface.Surface type={PresenterSurface.Toolbar} data={{ subject }} />
                <Button.Root
                  data-testid='presenter.grid-size'
                  icon={gridSize === 'large' ? 'ph--grid-four--regular' : 'ph--grid-nine--regular'}
                  iconOnly
                  variant='ghost'
                  label={t(gridSize === 'large' ? 'grid-size-small.label' : 'grid-size-large.label')}
                  onClick={() => setGridSize(gridSize === 'large' ? 'small' : 'large')}
                />
                <Deck.PlayButton />
              </Toolbar.Root>
            </Panel.Header>
          )}
          {/* Inline, the article is the grid of slides, ending in a ghost tile that adds one; presenting shows one slide. */}
          <Panel.Body asChild>
            {fullscreen ? (
              <Deck.Viewport>
                <PresentedOverlay presentation={subject} />
              </Deck.Viewport>
            ) : (
              <Deck.Grid
                size={gridSize}
                onMove={readonly ? undefined : handleMoveSlide}
                onOpen={readonly ? handlePlaySlide : handleOpenSlide}
                onAddSlide={readonly ? undefined : handleAddSlide}
                contextMenuId={readonly ? undefined : contextMenuId}
              />
            )}
          </Panel.Body>
        </Deck.Content>
      </Panel.Root>
    </Deck.Root>
  );
};

PresentationArticle.displayName = 'PresentationArticle';
