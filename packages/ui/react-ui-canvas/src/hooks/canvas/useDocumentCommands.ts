//
// Copyright 2026 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';
import { useCallback, useMemo, useRef } from 'react';

import { type NodeKind, type Size } from '@dxos/scene';

import { type CanvasAtoms, type CanvasHistory, type DrawScene, type HistoryState } from '../../engine/index.ts';
import { type Capabilities, type NodeRegistry, nodeDef } from '../../model/index.ts';
import { arrangeScene, createId, nominalSize, screenToScene, snapElements } from '../../utils/index.ts';
import { type useRegistry } from '../useRegistry.ts';
import { type PointerMachine } from './usePointerMachine.ts';

/** The document edits the toolbars offer beyond the controller's: history, creation at the view's centre, auto layout. */
export type DocumentCommands = {
  undo: () => void;
  redo: () => void;
  /** Whether there is anything to undo or redo, for the toolbar. */
  history: Atom.Atom<HistoryState>;
  /** A default-sized node of `kind` centred in the view, its top-left on the grid. */
  create: (kind: NodeKind) => void;
  /** Lays out the selection of two or more, else the board. */
  layout: () => void;
  /** Puts the selection on the drawing's grid: each shape's corner on a line, and its size a whole number of steps. */
  snapToGrid: () => void;
};

export type UseDocumentCommandsOptions = {
  registry: ReturnType<typeof useRegistry>;
  atoms: CanvasAtoms;
  draw: DrawScene;
  history: Pick<CanvasHistory, 'undo' | 'redo' | 'state'>;
  readonly: boolean;
  nodeRegistry: NodeRegistry;
  capabilities: Capabilities;
  /** Scene px of one nominal unit (the model's major grid cell), which a new node's default size is counted in. */
  cell: number;
  /** The drawing's own minor grid in scene px, whatever level the zoom draws. */
  grid: number;
  viewport: Size;
  snap: (value: number) => number;
} & Pick<PointerMachine, 'createdNode' | 'commitCreated'>;

/** The document commands, stable for the life of the canvas: each reads the view as it is when it runs. */
export const useDocumentCommands = ({
  registry,
  atoms,
  draw,
  history,
  readonly,
  nodeRegistry,
  capabilities,
  cell,
  grid,
  viewport,
  snap,
  createdNode,
  commitCreated,
}: UseDocumentCommandsOptions): DocumentCommands => {
  // The history returns the view to where the edit happened, selection included.
  const onUndo = useCallback(() => void (!readonly && history.undo()), [readonly, history]);
  const onRedo = useCallback(() => void (!readonly && history.redo()), [readonly, history]);

  const createAtCentre = (kind: NodeKind) => {
    const def = nodeRegistry[kind];
    if (!def || !capabilities.create) {
      return;
    }
    const size = nominalSize(def.defaultSize, cell);
    const centre = screenToScene(registry.get(atoms.camera), { x: viewport.width / 2, y: viewport.height / 2 });
    const from = { x: snap(centre.x - size.width / 2), y: snap(centre.y - size.height / 2) };
    // `dropped`: there is no drawn box, so the kind's default size applies, as for a palette drop.
    const node = createdNode({ kind: 'create', node: kind, from, to: from, dropped: true }, createId(kind));
    if (node) {
      commitCreated(kind, node);
    }
  };

  const snapSelection = () => {
    if (!capabilities.move) {
      return;
    }
    draw.apply(
      snapElements([...registry.get(atoms.selection)], grid, (node) => {
        const def = nodeDef(nodeRegistry, node);
        return {
          resizable: capabilities.resize === true && def?.resizable === true,
          minSize: def?.minSize ?? { width: cell, height: cell },
          maxSize: def?.maxSize,
        };
      }),
    );
  };

  // Read when a command runs, so the commands keep their identity while the view moves and the scene is edited.
  const latestRef = useRef({ onUndo, onRedo, createAtCentre, snapSelection, draw });
  latestRef.current = { onUndo, onRedo, createAtCentre, snapSelection, draw };
  return useMemo<DocumentCommands>(
    () => ({
      undo: () => latestRef.current.onUndo(),
      redo: () => latestRef.current.onRedo(),
      history: history.state,
      create: (kind) => latestRef.current.createAtCentre(kind),
      // A selection of two or more is what the user asked to tidy; one node alone means the board.
      layout: () => {
        const selection = registry.get(atoms.selection);
        latestRef.current.draw.apply(arrangeScene(selection.size > 1 ? [...selection] : undefined));
      },
      snapToGrid: () => latestRef.current.snapSelection(),
    }),
    [registry, atoms.selection, history.state],
  );
};
