//
// Copyright 2026 DXOS.org
//

import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { act, cleanup, render, screen } from '@testing-library/react';
import React, { useEffect, useRef, useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { useDndRootContext } from './DndRootContext.ts';
import { Dnd } from './Root.tsx';
import { type DndContainerData, type DndTileData } from './types.ts';

const TILE: DndTileData = { type: 'tile', containerId: 'list', id: 'a', data: { id: 'a' }, location: 0 };
const CONTAINER: DndContainerData = { type: 'container', id: 'list' };

/** A list that, as `Mosaic.Stack` does, removes its tile while the tile is dragged. */
const List = ({ onCancel }: { onCancel: () => void }) => {
  const { dragging, addContainer, removeContainer } = useDndRootContext('List');
  const ref = useRef<HTMLDivElement>(null);
  const [tile, setTile] = useState<HTMLElement | null>(null);
  useEffect(() => {
    addContainer({ id: 'list' });
    return () => removeContainer('list');
  }, []);
  useEffect(() => {
    const element = ref.current;
    if (element) {
      element.addEventListener('dnd:cancel', onCancel);
      const unregister = dropTargetForElements({ element, getData: () => ({ ...CONTAINER }) });
      return () => {
        element.removeEventListener('dnd:cancel', onCancel);
        unregister();
      };
    }
  }, [onCancel]);
  useEffect(() => (tile ? draggable({ element: tile, getInitialData: () => ({ ...TILE }) }) : undefined), [tile]);
  return (
    <div ref={ref} data-testid='list'>
      {!dragging && (
        <div ref={setTile} data-testid='tile'>
          A
        </div>
      )}
    </div>
  );
};

const frames = (ms = 50) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

const fire = async (target: EventTarget, type: string) => {
  // The test DOM's `DragEvent` carries neither coordinates nor a data transfer, which a drag cannot start without.
  const event = new MouseEvent(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: new DataTransfer() });
  target.dispatchEvent(event);
  await frames();
};

const setup = async () => {
  const onCancel = vi.fn();
  render(
    <Dnd.Root>
      <List onCancel={onCancel} />
    </Dnd.Root>,
  );
  await frames();
  const start = async () => {
    const tile = screen.getByTestId('tile');
    await fire(tile, 'dragstart');
    expect(screen.queryByTestId('tile')).toBeNull();
    expect(tile.isConnected).toBe(false);
    return tile;
  };
  return { onCancel, start };
};

describe('Dnd.Root', () => {
  afterEach(cleanup);

  test('a drag released over nothing ends at once, though its tile is no longer in the document', async () => {
    const { onCancel, start } = await setup();
    const tile = await start();
    await fire(document.body, 'dragenter');
    expect(screen.queryByTestId('tile')).toBeNull();

    await fire(tile, 'dragend');
    expect(screen.queryByTestId('tile')).not.toBeNull();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  test('the source container is told of the end after a long hold over nothing', async () => {
    const { onCancel, start } = await setup();
    const tile = await start();
    await fire(document.body, 'dragenter');
    await frames(1_100);

    await fire(tile, 'dragend');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  test('a drag that ended over nothing does not end the next one', async () => {
    const { start } = await setup();
    const tile = await start();
    await fire(document.body, 'dragenter');
    await fire(tile, 'dragend');

    const next = await start();
    await frames(1_100);
    expect(screen.queryByTestId('tile')).toBeNull();
    await fire(next, 'dragend');
  });
});
