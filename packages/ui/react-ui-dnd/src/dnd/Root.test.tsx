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

  test('a drag whose source container has gone ends when it is released', async () => {
    const props = { canDrop: () => true, onDrop: () => true };
    const { rerender } = render(<Link source {...props} />, { wrapper: Dnd.Root });
    await frames();
    const tile = screen.getByTestId('tile');
    await fire(tile, 'dragstart');
    expect(screen.queryByTestId('dragging')).not.toBeNull();
    rerender(<Link source={false} {...props} />);
    await frames();

    await fire(tile, 'dragend');
    expect(screen.queryByTestId('dragging')).toBeNull();
  });

  test.each([
    ['delivered to a target that still accepts it', true],
    ['not delivered to a target that has come to refuse it', false],
  ])('a link that the browser refused is %s', async (_, accepts) => {
    const canDrop = vi.fn(() => true);
    const onDrop = vi.fn(() => true);
    render(<Link source canDrop={canDrop} onDrop={onDrop} />, { wrapper: Dnd.Root });
    await frames();
    const tile = screen.getByTestId('tile');
    const target = screen.getByTestId('target');
    const { elementFromPoint } = document;
    document.elementFromPoint = () => target;
    try {
      await fire(tile, 'dragstart');
      await fire(target, 'dragenter', { metaKey: true });
      canDrop.mockReturnValue(accepts);
      await fire(window, 'dragend', { metaKey: true });
      expect(onDrop).toHaveBeenCalledTimes(accepts ? 1 : 0);
    } finally {
      document.elementFromPoint = elementFromPoint;
    }
  });

  test('a refused link is not delivered as a reorder of its own list', async () => {
    const onDrop = vi.fn(() => true);
    render(<Link source listId='shared' canDrop={() => true} onDrop={onDrop} />, { wrapper: Dnd.Root });
    await frames();
    const target = screen.getByTestId('target');
    const { elementFromPoint } = document;
    document.elementFromPoint = () => target;
    try {
      await fire(screen.getByTestId('tile'), 'dragstart');
      await fire(target, 'dragenter', { metaKey: true });
      await fire(window, 'dragend', { metaKey: true });
      expect(onDrop).not.toHaveBeenCalled();
    } finally {
      document.elementFromPoint = elementFromPoint;
    }
  });
});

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

type LinkProps = { source: boolean; listId?: string; canDrop: () => boolean; onDrop: () => boolean };

/** A tile that links, a target that can start to refuse it, and whether the root holds a drag. */
const Link = ({ source, listId, canDrop, onDrop }: LinkProps) => {
  const { dragging, addContainer, removeContainer } = useDndRootContext('Link');
  const [tile, setTile] = useState<HTMLElement | null>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (source) {
      addContainer({ id: 'list', listId, allowLink: true });
      return () => removeContainer('list');
    }
  }, [source]);
  useEffect(() => {
    addContainer({ id: 'target', listId, canDrop, onDrop });
    return () => removeContainer('target');
  }, [canDrop, onDrop]);
  useEffect(() => (tile ? draggable({ element: tile, getInitialData: () => ({ ...TILE }) }) : undefined), [tile]);
  useEffect(
    () =>
      target
        ? dropTargetForElements({ element: target, canDrop, getData: () => ({ type: 'container', id: 'target' }) })
        : undefined,
    [target, canDrop],
  );
  return (
    <>
      <div ref={setTile} data-testid='tile' />
      <div ref={setTarget} data-testid='target' />
      {dragging && <div data-testid='dragging' />}
    </>
  );
};

const frames = (ms = 50) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

const fire = async (target: EventTarget, type: string, init: MouseEventInit = {}) => {
  // The test DOM's `DragEvent` carries neither coordinates nor a data transfer, which a drag cannot start without.
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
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
