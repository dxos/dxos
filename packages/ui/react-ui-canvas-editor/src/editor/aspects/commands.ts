//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';

import { initialKeys, orderToEnd } from '@dxos/react-ui-canvas';
import { type ModelIntent, type Scene, containerOf, findLayout, isGrouping } from '@dxos/scene';

import { copyFragment, getSessionClipboard, pasteInto, setSessionClipboard } from '../clipboard.ts';
import { type Command, type EngineCommand, buildCommands } from '../commands.ts';
import { type Dimension } from '../config.ts';
import { type EditorCommands, type EditorDocument, type EditorSelection, type EditorTools } from './context.ts';
import { type AspectOptions, keep } from './host.ts';

/** The open layout's model, and the one selected element with the container it is. */
const selected = (document: Scene.SceneDocument, open: string | undefined, selection: readonly string[]) => {
  const record = open === undefined ? undefined : findLayout(document, open);
  const element = selection.length === 1 ? record?.elements[selection[0]] : undefined;
  return {
    model: document.models[0]?.id,
    element,
    container: element !== undefined && record !== undefined ? containerOf(document, record, element.id) : undefined,
  };
};

/**
 * The command table every surface reads (the actions bar, the context menu, the shortcuts and the app), with undo and
 * the clipboard; each command reads the editor's state when it runs, so the table changes only with what it shows.
 */
export const createCommandsAspect = <C>(
  { registry, config, latest, store }: AspectOptions<C>,
  {
    document,
    selection: editorSelection,
    tools,
    dimension,
  }: {
    document: EditorDocument;
    selection: EditorSelection;
    tools: EditorTools;
    dimension: Pick<Dimension, 'commands' | 'edits' | 'grouping' | 'solids' | 'snapToGrid'>;
  },
) => {
  const { atoms } = document;
  const { intent, modelIntent } = document.commands;
  // Undo and redo change the history's stacks, which the command states read.
  const historyVersion = keep(0);

  // The selection as a fragment kept for this session, and as `.dx` text on the system clipboard.
  const copy = (): boolean => {
    const { codec } = latest.current.props;
    const open = registry.get(atoms.layout);
    const copied =
      codec &&
      open &&
      copyFragment(codec, registry.get(atoms.document), open, registry.get(editorSelection.atoms.selection));
    if (!copied) {
      return false;
    }
    setSessionClipboard(copied);
    void globalThis.navigator?.clipboard?.writeText(copied.text).catch(() => undefined);
    return true;
  };
  const pasteFrom = (text: string | undefined) => {
    const { codec } = latest.current.props;
    const open = registry.get(atoms.layout);
    if (!codec || !open) {
      return;
    }
    const result = pasteInto({
      codec,
      document: registry.get(atoms.document),
      layout: open,
      copied: getSessionClipboard(),
      text,
      offset: config.geometry.pasteOffset,
    });
    if (result.kind === 'refused') {
      store.setNotice('An object cannot be pasted inside its own parts.');
    } else if (result.kind === 'paste') {
      setSessionClipboard(result.clipboard);
      intent(open, result.intent);
      editorSelection.commands.select(result.ids);
    }
  };
  const deleteSelection = () => {
    const open = registry.get(atoms.layout);
    if (open) {
      intent(open, { kind: 'delete', ids: registry.get(editorSelection.atoms.selection) });
      editorSelection.commands.select([]);
    }
  };
  /** A link is an element with ends; the two paint in groups of their own, as the engine stacks them. */
  /** Restacks the selection within the open layout: one reorder per element that moves, in one batch (one undo step). */
  /** The keys the first restack writes for the elements the view had been drawing on a minted one. */
  const mintedEntries = (
    elements: readonly Scene.Element[],
    keyed: readonly { id: string; z?: string }[],
  ): [string, string][] =>
    elements.flatMap((element, index) => {
      const z = keyed[index]?.z;
      return element.z === undefined && z !== undefined ? [[element.id, z] as [string, string]] : [];
    });

  const orderSelection = (place: 'front' | 'back') => () => {
    const open = registry.get(atoms.layout);
    const record = open === undefined ? undefined : findLayout(registry.get(atoms.document), open);
    // Only a 2D layout draws in the stored order; a reorder of a 3D one would be an undo step with nothing to show.
    if (open === undefined || record?.dim !== '2d') {
      return;
    }
    const selection = registry.get(editorSelection.atoms.selection);
    const elements = Object.values(record.elements);
    // The view mints a key for an element stored without one, so it can draw above a low stored key while a restack
    // would read it as the bottom and write nothing. The first restack mints them for real, in the order the view
    // laid them out, and the two agree from then on.
    const minted = elements.some(({ z }) => z === undefined) ? initialKeys(elements.length) : undefined;
    const keyed = elements.map((element, index) => ({ ...element, z: element.z ?? minted?.[index] }));
    // Nodes and links share one paint order, so they restack against each other: a shape brought to the front
    // goes over the links too, and a link sent to the back goes under the shapes.
    const keys = {
      ...Object.fromEntries(minted ? mintedEntries(elements, keyed) : []),
      ...orderToEnd(keyed, selection, place),
    };
    const intents = Object.entries(keys).map(([id, order]) => ({ kind: 'reorder' as const, id, order }));
    intents.length > 0 && intent(open, { kind: 'batch', intents });
  };

  const run = {
    'undo': () => {
      latest.current.props.history?.undo();
      registry.set(historyVersion, registry.get(historyVersion) + 1);
    },
    'redo': () => {
      latest.current.props.history?.redo();
      registry.set(historyVersion, registry.get(historyVersion) + 1);
    },
    'cut': () => copy() && deleteSelection(),
    'copy': () => void copy(),
    'paste': () => {
      // The system clipboard first, so text copied elsewhere pastes; the session's copy otherwise.
      const read = globalThis.navigator?.clipboard?.readText?.() ?? Promise.resolve(undefined);
      void read.then(
        (text) => pasteFrom(text),
        () => pasteFrom(undefined),
      );
    },
    'duplicate': () => copy() && pasteFrom(undefined),
    'delete': deleteSelection,
    'bring-to-front': orderSelection('front'),
    'send-to-back': orderSelection('back'),
    'snap-to-grid': () => {
      // What was selected when asked: the kernel may take a while to load, and the selection can change meanwhile.
      const open = registry.get(atoms.layout);
      const selection = registry.get(editorSelection.atoms.selection);
      void dimension.snapToGrid?.().then(
        (snap) => {
          const current = open !== undefined && registry.get(atoms.layout) === open && !registry.get(atoms.readonly);
          const edit = current ? snap(registry.get(atoms.document), open, selection) : undefined;
          open !== undefined && edit && intent(open, edit);
        },
        (error) => store.setNotice(error instanceof Error ? error.message : String(error)),
      );
    },
    'group': () => {
      const open = registry.get(atoms.layout);
      const selection = registry.get(editorSelection.atoms.selection);
      // Sheets that close are made a solid rather than a group (SketchUp's solid group), in one step all the same.
      const sheets =
        open === undefined
          ? undefined
          : dimension.solids?.group(findLayout(registry.get(atoms.document), open), selection);
      if (open && sheets) {
        intent(open, sheets.intent);
        editorSelection.commands.select([...sheets.select]);
        return;
      }
      const { model } = selected(registry.get(atoms.document), open, selection);
      if (open && model !== undefined) {
        const id = `group-${Date.now().toString(36)}`;
        const document = registry.get(atoms.document);
        // The dimension says where its editor draws a group; the model makes it either way.
        const intent: ModelIntent | undefined = dimension.grouping
          ? dimension.grouping.group({ document, model, layout: open, selection, id })
          : { kind: 'group', model, layout: open, id, members: selection };
        intent && modelIntent(intent).length === 0 && editorSelection.commands.select([id]);
      }
    },
    'ungroup': () => {
      const open = registry.get(atoms.layout);
      const selection = registry.get(editorSelection.atoms.selection);
      const sheets =
        open === undefined || selection.length !== 1
          ? undefined
          : dimension.solids?.ungroup(findLayout(registry.get(atoms.document), open), selection[0]);
      if (open && sheets) {
        intent(open, sheets.intent);
        editorSelection.commands.select([...sheets.select]);
        return;
      }
      const { model, element } = selected(registry.get(atoms.document), open, selection);
      if (open && model !== undefined && element) {
        const document = registry.get(atoms.document);
        const intent: ModelIntent | undefined = dimension.grouping
          ? dimension.grouping.ungroup({ document, model, layout: open, id: element.id })
          : { kind: 'ungroup', model, layout: open, id: element.id };
        intent && modelIntent(intent).length === 0 && editorSelection.commands.select([]);
      }
    },
    'make-object': () => {
      const document = registry.get(atoms.document);
      const open = registry.get(atoms.layout);
      const objects = document.models[0]?.objects ?? {};
      const model = document.models[0]?.id;
      let index = 1;
      while (objects[`object-${index}`]) {
        index++;
      }
      if (open && model !== undefined) {
        modelIntent({
          kind: 'extract',
          model,
          layout: open,
          ids: registry.get(editorSelection.atoms.selection),
          object: { id: `object-${index}`, kind: config.dim === '3d' ? 'sphere' : 'rect' },
        }).length === 0 && editorSelection.commands.select([]);
      }
    },
  };
  const extras = (config.commands ?? []).map((extra) => ({
    id: extra.id,
    label: extra.label,
    icon: extra.icon,
    enabled: extra.enabled,
    ...(extra.locked ? { locked: true } : {}),
    run: () => {
      const open = registry.get(atoms.layout);
      if (!open) {
        return;
      }
      void Promise.resolve(
        extra.run({
          document: registry.get(atoms.document),
          layout: open,
          selection: registry.get(editorSelection.atoms.selection),
          onIntent: intent,
          onModelIntent: modelIntent,
          select: editorSelection.commands.select,
          setTool: tools.commands.setTool,
          notify: store.setNotice,
        }),
      ).catch((error) => store.setNotice(error instanceof Error ? error.message : String(error)));
    },
  }));
  const table = Atom.keepAlive(
    Atom.make((get) => {
      get(historyVersion);
      const document = get(atoms.document);
      const selection = get(editorSelection.atoms.selection);
      const open = get(atoms.layout);
      const { model, container } = selected(document, open, selection);
      const shell =
        open !== undefined &&
        selection.length === 1 &&
        dimension.solids?.ungroup(findLayout(document, open), selection[0]) !== undefined;
      const { history } = latest.current.props;
      const edits: Partial<Record<string, EngineCommand>> = Object.fromEntries(
        Object.entries(dimension.edits ?? {}).flatMap(([id, edit]) =>
          edit ? [[id, { enabled: get(edit.enabled), run: edit.run }]] : [],
        ),
      );
      const own = (dimension.commands ?? []).map(({ enabled, pressed, ...command }): Command => ({
        ...command,
        enabled: get(enabled),
        ...(pressed ? { pressed: get(pressed) } : {}),
      }));
      return buildCommands({
        state: {
          readonly: get(atoms.readonly),
          selection,
          canUndo: history?.canUndo ?? false,
          canRedo: history?.canRedo ?? false,
          // An Object's instance is taken apart where the dimension says how it draws its parts.
          canUngroup: isGrouping(container) || (container === 'object' && dimension.grouping !== undefined) || shell,
          canMakeObject: model !== undefined && get(atoms.host).model,
          canOrder: config.dim === '2d',
          canSnap: dimension.snapToGrid !== undefined,
          clipboard: get(atoms.host).clipboard,
        },
        run,
        edits,
        dimension: own,
        extras,
      });
    }),
  );

  const aspect: EditorCommands = {
    atoms: { table, menu: store.atoms.menu, notice: store.atoms.notice },
    commands: { setMenu: store.setMenu, setNotice: store.setNotice },
  };
  return { aspect };
};
