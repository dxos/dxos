//
// Copyright 2026 DXOS.org
//

import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { disableNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/disable-native-drag-preview';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import {
  type DndContainerHandler,
  type DndTileData,
  getSourceData,
  useContainerId,
  useDndRootContext,
} from '@dxos/react-ui-dnd';
import { Editor, useEditorContext } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import {
  type EditorView,
  type LinkWidgetProps,
  type WidgetState,
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  linkWidgets,
  matchSchemes,
  widgetHost,
} from '@dxos/ui-editor';

import { CardChip } from './CardForm.tsx';
import { type CardData, getCard } from './cards.ts';
import { Column, useAccepts, useDragOptions } from './Column.tsx';
import { CARD_SCHEME, dropPosition, placeCard, removeCard, setDropPosition, snapToWord } from './editor-cards.ts';

const EDITOR_NAME = 'CardEditor';

type EmbeddedCardProps = {
  card: CardData;
  containerId: string;
  view?: EditorView | null;
};

/** A card in the text, dragged by the whole chip. */
const EmbeddedCard = ({ card, containerId, view }: EmbeddedCardProps) => {
  const { morph } = useDragOptions();
  const { dragging: drag } = useDndRootContext(EDITOR_NAME);
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!element) {
      return;
    }
    return draggable({
      element,
      getInitialData: () =>
        ({
          type: 'tile',
          id: card.id,
          containerId,
          data: card,
          // Which of the text's references to the card this one is.
          location: view?.posAtDOM(element),
          bounds: element.getBoundingClientRect(),
        }) satisfies DndTileData<CardData>,
      onGenerateDragPreview: ({ nativeSetDragImage }) => {
        if (morph) {
          disableNativeDragPreview({ nativeSetDragImage });
        }
      },
      onDragStart: () => setDragging(true),
      onDrop: () => setDragging(false),
    });
  }, [element, card, containerId, view, morph]);

  return (
    <CardChip
      card={card}
      classNames={['cursor-grab', dragging && !drag?.link && 'opacity-40']}
      data-testid={`drag.chip.${card.id}`}
      ref={setElement}
    />
  );
};

/** Makes the editor one of the `Dnd.Root`'s containers; a card is a link in its text. */
const EditorContainer = ({ id }: { id: string }) => {
  const { controller } = useEditorContext(EDITOR_NAME);
  const view = controller?.view ?? null;
  const canDrop = useAccepts('editor');
  const { addContainer, removeContainer } = useDndRootContext(EDITOR_NAME);
  const positionRef = useRef<number | undefined>(undefined);

  const handler = useMemo<DndContainerHandler<CardData, CardData>>(
    () => ({
      id,
      canDrop,
      allowLink: true,
      allowRepeats: true,
      onDrop: ({ source, link }) => {
        const pos = positionRef.current;
        if (!view || pos === undefined) {
          return false;
        }
        placeCard(view, pos, source.data, source.containerId === id && !link ? source.location : undefined);
        return true;
      },
      onTake: async ({ source }, cb) => {
        if (view && (await cb(source.data))) {
          view.dispatch({ changes: removeCard(view.state, source.id, source.location), userEvent: 'delete.drop' });
        }
      },
    }),
    [id, view, canDrop],
  );

  useEffect(() => {
    addContainer(handler);
    return () => removeContainer(handler.id);
  }, [handler]);

  useEffect(() => {
    if (!view) {
      return;
    }
    let shown: number | undefined;
    const track = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
      const pos = snapToWord(view.state, view.posAtCoords({ x, y }, false));
      // Kept after the pointer leaves: a drop with Command held is reported only after that.
      positionRef.current = pos;
      if (pos !== shown) {
        shown = pos;
        view.dispatch({ effects: setDropPosition.of(pos) });
      }
    };
    const clear = () => {
      shown = undefined;
      view.dispatch({ effects: setDropPosition.of(undefined) });
    };
    return combine(
      dropTargetForElements({
        element: view.dom,
        getData: () => ({ type: 'container', id }),
        canDrop: ({ source }) => {
          const data = getSourceData<CardData>(source);
          return data !== null && canDrop({ source: data });
        },
        getDropEffect: () => 'move',
        onDrag: ({ location }) => track(location.current.input),
        onDragLeave: clear,
        onDrop: ({ location }) => {
          // The root reads the position after this, so only the cursor goes.
          track(location.current.input);
          clear();
        },
      }),
      clear,
    );
  }, [view, id, canDrop]);

  return null;
};

export type CardEditorProps = { defaultValue: string };

/** Text with cards in it. */
export const CardEditor = ({ defaultValue }: CardEditorProps) => {
  const id = useContainerId('editor');
  const themeMode = Hooks.useThemeMode();
  const [value, setValue] = useState(defaultValue);
  const [widgets, setWidgets] = useState<WidgetState[]>([]);
  const extensions = useMemo(
    () => [
      createBasicExtensions({ placeholder: 'Type here, or drop a card.' }),
      createThemeExtensions({ themeMode, slots: { content: { className: 'p-4!' } } }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      dropPosition,
      widgetHost({ setWidgets }),
      linkWidgets({
        match: matchSchemes([CARD_SCHEME]),
        link: {
          Component: ({ url, view }: LinkWidgetProps) => {
            const card = getCard(url.slice(CARD_SCHEME.length));
            return card && <EmbeddedCard card={card} containerId={id} view={view} />;
          },
        },
      }),
    ],
    [themeMode, id],
  );

  return (
    <Column column='editor' title='Editor'>
      <Editor.Root widgets={widgets}>
        <Editor.View classNames='dx-fill' extensions={extensions} value={value} onChange={setValue} />
        <Editor.Blocks />
        <EditorContainer id={id} />
      </Editor.Root>
    </Column>
  );
};
