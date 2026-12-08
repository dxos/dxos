//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import type * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Schedule from 'effect/Schedule';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { I18nProvider } from 'react-aria-components';
import { createPortal } from 'react-dom';

import * as AtomEx from '@dxos/effect/AtomEx';
import { ResizeHandle, type Size, resizeAttributes, sizeStyle } from '@dxos/react-ui-dnd';
import {
  Tree,
  type TreeItemDataProps,
  type TreeModel,
  type TreeNode,
  type TreeRootHandle,
  type TreeSelectEvent,
} from '@dxos/react-ui-list';
import { SearchList } from '@dxos/react-ui-search';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as Icon from '@dxos/react-ui/Icon';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Theme from '@dxos/react-ui/Theme';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import { translations } from '@dxos/react-ui/translations';
import { mx } from '@dxos/ui-theme';

import * as Protocol from '../../workspace/Protocol.ts';
import { api } from '../client.ts';
import { registerCommands, registerState } from '../commands.ts';
import { CODE_LINE, CODE_PATH } from '../commentAnchor.ts';
import { compareFromUrl, compareToUrl } from '../compareParam.ts';
import { foldDiff } from '../diffFold.ts';
import { expandPaths, expandsInTree } from '../expand.ts';
import { detailOf, displayName, glyphOf } from '../glyphs.ts';
import { languageOf } from '../language.ts';
import { type DiffLine } from '../lineDiff.ts';
import { MDL, MDL_BLOCK } from '../mdl.ts';
import { onOpenRequest } from '../openCode.ts';
import { type Peek } from '../peek.ts';
import { revealElement } from '../reveal.ts';
import { semanticDiff } from '../tokenDiff.ts';
import { isVisible } from '../visibility.ts';
import { CanvasView } from './CanvasView.tsx';
import { CardThreads } from './CardThreads.tsx';
import { markColumns } from './changeMarks.ts';
import { CommentPopover } from './CommentPopover.tsx';
import { useHighlightedLines } from './useHighlightedLines.ts';
import { NO_REFERENCES, type PeekHandle, useReferenceLinks } from './useReferenceLinks.ts';

/**
 * The tree tab: the repository's file tree down to each package, then each package's entrypoints and
 * their exports (`workspace/Tree.ts`); beside it, a stack of cards, one per item clicked, each
 * showing that item's code. Cmd+P finds a symbol or package by name, reveals it in the tree and adds
 * its card.
 *
 * Children load lazily but one level ahead: a visible branch's row reads its children to know its
 * count, which fetches them, so opening any visible branch finds its children already there.
 */

const TREE_ID = 'code-index-tree';

/** Nodes the tree opens on first sight: everything down to, but not into, a package. */
const openByDefault = (node: Protocol.TreeNode | undefined, comparing: boolean): boolean =>
  node?.kind === 'repo' ||
  node?.kind === 'dir' ||
  // A comparison is a handful of files, so it opens down to them.
  (comparing && node?.kind === 'package');

/** How long the loader collects ids before it sends them as one request. */
const BATCH_WINDOW_MS = 16;

/** How long a branch whose children failed to load waits before asking again. */
const RETRY_LOAD = Duration.seconds(2);

/**
 * Batches every id asked for within `BATCH_WINDOW_MS` into a single `TreeChildren` call. A visible
 * level of the tree asks for all its branches at once, so this is one round trip per level, not per row.
 */
const createLoader = (onNodes: (nodes: readonly Protocol.TreeNode[]) => void, compare?: Protocol.Comparison) => {
  const cache = new Map<string, Promise<readonly Protocol.TreeNode[]>>();
  let pending = new Map<string, (result: Promise<readonly Protocol.TreeNode[]>) => void>();

  // Moves on each invalidate, so a response to a request sent before it cannot overwrite newer rows.
  let generation = 0;

  const flush = () => {
    const batch = pending;
    pending = new Map();
    const sent = generation;
    const response = api.treeChildren([...batch.keys()], compare).then((results) => {
      if (sent === generation) {
        onNodes(results.flatMap((result) => result.children));
      }
      return new Map(results.map((result) => [result.id, result.children]));
    });
    for (const [id, settle] of batch) {
      settle(response.then((byId) => byId.get(id) ?? []));
    }
  };

  const load = (id: string): Promise<readonly Protocol.TreeNode[]> => {
    const cached = cache.get(id);
    if (cached) {
      return cached;
    }
    const result = new Promise<readonly Protocol.TreeNode[]>((resolve, reject) => {
      if (pending.size === 0) {
        // A window, not a microtask: each atom starts its fetch on its own scheduler tick, so a level of the tree
        // arrives spread over several ticks and a microtask would send nearly every id in its own request.
        setTimeout(flush, BATCH_WINDOW_MS);
      }
      pending.set(id, (settled) => settled.then(resolve, reject));
    });
    // A failed level is retried on the next read rather than cached as empty.
    result.catch(() => cache.delete(id));
    cache.set(id, result);
    return result;
  };

  /** Forgets every loaded level, so the next read of each asks the server again. */
  const invalidate = () => {
    generation++;
    cache.clear();
  };

  return { load, invalidate };
};

const pathKey = (path: readonly string[]) => JSON.stringify(path);

const PRIVATE_KEY = 'code-index.tree.private';

/** Whether the tree lists the declarations a module keeps to itself; one switch for every tree, remembered. */
const showPrivateAtom = Atom.make(localStorage.getItem(PRIVATE_KEY) !== 'hidden').pipe(Atom.keepAlive);

const API_ONLY_KEY = 'code-index.tree.api-only';

/** Whether a comparison lists only what a caller sees change; one switch for every comparison, remembered. */
const apiOnlyAtom = Atom.make(localStorage.getItem(API_ONLY_KEY) === 'api').pipe(Atom.keepAlive);

type ExplorerModel = TreeModel<Protocol.TreeNode> & {
  readonly currentAtom: Atom.Writable<string | undefined>;
  readonly openAtom: (path: readonly string[]) => Atom.Writable<boolean>;
  /** Resolves once every id's children are loaded, so a reveal finds each ancestor's row. */
  readonly ensureLoaded: (registry: AtomRegistry.AtomRegistry, ids: readonly string[]) => Promise<void>;
  /** Reloads every branch read so far, after the index changed; each keeps its rows until the new ones arrive. */
  readonly refresh: (registry: AtomRegistry.AtomRegistry) => void;
  /** Opens every branch below the root, as `expandPaths` finds them; resolves once they are open. */
  readonly expandAll: (registry: AtomRegistry.AtomRegistry) => Promise<void>;
  /** Closes every branch opened so far, the defaults included. */
  readonly collapseAll: (registry: AtomRegistry.AtomRegistry) => void;
};

const createModel = (compare?: Protocol.Comparison): ExplorerModel => {
  const nodes = new Map<string, Protocol.TreeNode>();
  const loader = createLoader((loaded) => {
    for (const node of loaded) {
      nodes.set(node.id, node);
    }
  }, compare);
  const requested = new Set<string>();

  // Kept alive so a branch scrolled away and back does not refetch and flash empty.
  // A failed load is retried, not kept: a kept-alive atom would otherwise hold the failure and show the branch
  // empty for as long as the island lives. Successes stay cached by the loader.
  const children = Atom.family((id: string) => {
    requested.add(id);
    return Atom.make(Effect.tryPromise(() => loader.load(id)).pipe(Effect.retry(Schedule.spaced(RETRY_LOAD)))).pipe(
      Atom.keepAlive,
    );
  });

  const refresh = (registry: AtomRegistry.AtomRegistry) => {
    loader.invalidate();
    for (const id of requested) {
      registry.refresh(children(id));
    }
  };

  const childIds = Atom.family((id: string) =>
    Atom.make((get) => {
      const visibility = { showPrivate: get(showPrivateAtom), apiOnly: compare !== undefined && get(apiOnlyAtom) };
      return AsyncResult.getOrElse(get(children(id)), () => [])
        .filter((node) => isVisible(node, visibility))
        .map((node) => node.id);
    }),
  );

  const item = Atom.family((id: string) => Atom.make(() => nodes.get(id)));

  // Paths are keyed by their JSON so the same node under two parents keeps its own state.
  // Every path whose open state was read, so collapsing all can close each.
  const openKeys = new Set<string>();
  const open = Atom.family((key: string) => {
    openKeys.add(key);
    const path: string[] = JSON.parse(key);
    return Atom.make(openByDefault(nodes.get(path.at(-1) ?? ''), compare !== undefined)).pipe(Atom.keepAlive);
  });

  const currentAtom = Atom.make<string | undefined>(undefined).pipe(Atom.keepAlive);
  const current = Atom.family((key: string) => Atom.make((get) => get(currentAtom) === key));

  const itemProps = Atom.family((key: string) =>
    Atom.make((get): TreeItemDataProps => {
      const path: string[] = JSON.parse(key);
      const id = path.at(-1) ?? '';
      const node = nodes.get(id);
      return {
        id,
        label: node ? displayName(node) : id,
        icon: node ? glyphOf(node)?.icon : undefined,
        // Reading the children of every visible branch is what fetches one level ahead of what is open.
        parentOf: node?.branch ? get(childIds(id)) : undefined,
        testId: `tree-${node?.kind ?? 'node'}`,
      };
    }),
  );

  const ensureLoaded = (registry: AtomRegistry.AtomRegistry, ids: readonly string[]) =>
    Promise.all(
      ids.map(
        (id) =>
          new Promise<void>((resolve) => {
            const atom = children(id);
            if (!AsyncResult.isInitial(registry.get(atom))) {
              resolve();
              return;
            }
            const unsubscribe = registry.subscribe(atom, (result) => {
              if (!AsyncResult.isInitial(result)) {
                unsubscribe();
                resolve();
              }
            });
          }),
      ),
    ).then(() => undefined);

  return {
    item,
    childIds: (parentId?: string) => childIds(parentId ?? Protocol.TREE_ROOT),
    itemOpen: (path: string[]) => open(pathKey(path)),
    itemCurrent: (path: string[]) => current(pathKey(path)),
    itemProps: (path: string[]) => itemProps(pathKey(path)),
    openAtom: (path) => open(pathKey(path)),
    currentAtom,
    ensureLoaded,
    refresh,
    expandAll: async (registry) => {
      const paths = await expandPaths({
        root: Protocol.TREE_ROOT,
        prefix: [TREE_ID],
        // A comparison is a handful of files, so it opens to its members; the whole tree, down to its modules.
        expand: compare === undefined ? expandsInTree : (node) => !registry.get(apiOnlyAtom) || node.change === 'api',
        children: async (ids) => {
          await ensureLoaded(registry, ids);
          return new Map(ids.map((id) => [id, AsyncResult.getOrElse(registry.get(children(id)), () => [])]));
        },
      });
      for (const path of paths) {
        registry.set(open(pathKey(path)), true);
      }
    },
    collapseAll: (registry) => {
      for (const key of openKeys) {
        registry.set(open(key), false);
      }
    },
  };
};

/**
 * A declaration its module keeps to itself is drawn receded, as an editor greys an unused one: a muted
 * name and a faded glyph. Exports keep full contrast and are listed first, so the surface reads first.
 */
const PRIVATE_TEXT_CLASS = 'min-w-0 truncate text-fg-muted';
const PRIVATE_ICON_CLASS = 'opacity-50';

/** The row's icon. */
const RowIcon = ({ node }: { node: Protocol.TreeNode }) => {
  const glyph = glyphOf(node);
  return glyph ? (
    <Icon.Icon
      icon={glyph.icon}
      classNames={[glyph.className, node.exported === false && PRIVATE_ICON_CLASS].filter(Boolean).join(' ')}
    />
  ) : null;
};

/** In a comparison, what a change means to a caller, as the row's badge says it; GitHub's diff colours. */
const CHANGE_BADGES: Record<Protocol.ChangeKind, { readonly label: string; readonly className: string }> = {
  api: { label: 'API', className: 'text-[#9a6700] dark:text-[#d29922] border-current' },
  impl: { label: 'impl', className: 'text-fg-muted border-separator' },
  docs: { label: 'docs', className: 'text-fg-muted border-separator italic' },
};

const STATUS_CLASSES: Record<Protocol.ChangeStatus, string> = {
  added: 'text-[#1a7f37] dark:text-[#3fb950]',
  removed: 'text-[#cf222e] dark:text-[#f85149] line-through',
  modified: '',
};

/** The change a row stands for: added or removed by its name's colour, and what it means to a caller by a badge. */
const ChangeBadge = ({ node }: { node: Protocol.TreeNode }) =>
  node.change ? (
    <span
      className={`shrink-0 rounded-sm border px-1 text-[10px] leading-4 ${CHANGE_BADGES[node.change].className}`}
      data-testid='tree-change'
      data-change={node.change}
    >
      {CHANGE_BADGES[node.change].label}
    </span>
  ) : null;

/** A row's trailing column: what the node is, muted beside its name, and in a comparison how it changed. */
const renderRow = (node: TreeNode<Protocol.TreeNode>) => (
  <Tree.Item node={node}>
    <Tree.ItemIndicator />
    <Tree.ItemIcon>{node.item && <RowIcon node={node.item} />}</Tree.ItemIcon>
    {node.item?.status && node.item.status !== 'modified' ? (
      <span className={`min-w-0 truncate ${STATUS_CLASSES[node.item.status]}`} data-status={node.item.status}>
        <Tree.ItemText />
      </span>
    ) : node.item?.kind === 'repo' ? (
      // The repository's detail (a comparison's title) can be long: it shares the name's column and truncates there.
      <span className='flex min-w-0 items-baseline gap-2'>
        <span className='shrink-0'>
          <Tree.ItemText />
        </span>
        <span className='text-fg-muted truncate text-xs'>{node.item.detail}</span>
      </span>
    ) : node.item?.exported === false ? (
      <span className={PRIVATE_TEXT_CLASS} data-exported='false'>
        <Tree.ItemText />
      </span>
    ) : (
      <Tree.ItemText />
    )}
    {/* A fallback module's detail is its path, which is already its label; a group's names its glyph. */}
    {/* One column for both, since the row is a grid of fixed columns and a fifth child would wrap. */}
    <span className='flex min-w-0 items-center justify-end gap-1.5 pe-2'>
      <span className='text-fg-muted truncate text-xs'>
        {node.item && node.item.kind !== 'repo' && node.item.kind !== 'folder' && node.item.detail !== node.item.label
          ? detailOf(node.item)
          : undefined}
      </span>
      {node.item && <ChangeBadge node={node.item} />}
    </span>
  </Tree.Item>
);

/** What every card in the stack shows of its declaration: the signature alone, or the implementation too. */
type SourceMode = 'signature' | 'implementation';

const isSourceMode = (value: string): value is SourceMode => value === 'signature' || value === 'implementation';

const DIFF_LINE_CLASSES: Record<DiffLine['op'], string> = {
  ' ': '',
  '-': 'bg-[#ffebe9] dark:bg-[#f8514926]',
  '+': 'bg-[#e6ffec] dark:bg-[#2ea04326]',
};

const WRAP_KEY = 'code-index.tree.wrap';

/** Whether the right-hand pane shows its cards as a stack or as a canvas; remembered, like the wrap. */
const PANE_KEY = 'code-index.tree.pane';
/** The tree sidebar's width in rem, as `ResizeHandle` measures it, and whether it is hidden. */
const SIDEBAR_WIDTH_KEY = 'code-index.tree.width';
const SIDEBAR_HIDDEN_KEY = 'code-index.tree.hidden';
const DEFAULT_SIDEBAR_WIDTH = 32;

const storedSidebarWidth = (): number => {
  const stored = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
  return Number.isFinite(stored) && stored > 0 ? stored : DEFAULT_SIDEBAR_WIDTH;
};
type Pane = 'stack' | 'canvas';
const isPane = (value: string): value is Pane => value === 'stack' || value === 'canvas';

/** A wrapped line keeps its indentation and breaks a long token rather than overflowing the card. */
const WRAPPED_LINE = 'whitespace-pre-wrap wrap-break-word';

/**
 * Prism's code wrapped by CSS rather than its `wrapLongLines`, which lays each numbered line out as a
 * flex row and so drops the spaces between tokens; numbers go inline, each line hanging past its own.
 */
const WRAPPED_CODE = {
  showInlineLineNumbers: true,
  wrapLines: true,
  classNames:
    '[&_code]:whitespace-pre-wrap! [&_code]:wrap-break-word [&_code>span]:block [&_code>span]:ps-10 [&_code>span]:-indent-10',
} as const;

/** A comparison card's code: the item's lines at the base against the head, each marked kept, removed or added. */
const DiffView = ({
  before,
  after,
  language,
  wrap,
}: {
  before: string;
  after: string;
  language: string;
  wrap: boolean;
}) => {
  // Each side is highlighted whole, so a construct spanning lines is coloured as itself; a diff line shows
  // its own line of the side it comes from, a kept line the head's.
  const lines = useMemo(() => semanticDiff(before, after), [before, after]);
  const segments = useMemo(() => foldDiff(lines.map((line) => line.op)), [lines]);
  // Folds the reader opened, by their first line; a new diff starts folded again.
  const [unfolded, setUnfolded] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => setUnfolded(new Set()), [lines]);
  const highlighted = {
    before: useHighlightedLines(before, language),
    after: useHighlightedLines(after, language),
  };
  const renderLine = (index: number) => {
    const line = lines[index];
    return (
      <div
        key={index}
        className={`px-2 ${wrap ? WRAPPED_LINE : 'whitespace-pre'} ${DIFF_LINE_CLASSES[line.op]}`}
        data-op={line.op}
        data-reference-line
      >
        <span className='text-fg-muted inline-block w-3 select-none'>{line.op === ' ' ? '' : line.op}</span>
        <HighlightedLine
          fragment={highlighted[line.side]?.[line.index]}
          text={line.text}
          op={line.op}
          marks={line.marks}
        />
      </div>
    );
  };
  return (
    <ScrollArea.Root orientation='horizontal'>
      <ScrollArea.Viewport>
        <pre className='py-1 font-mono text-xs leading-5' data-testid='tree-card-diff'>
          {segments.flatMap((segment) =>
            segment.kind === 'lines'
              ? segment.indices.map(renderLine)
              : unfolded.has(segment.from)
                ? Array.from({ length: segment.to - segment.from }, (_, offset) => renderLine(segment.from + offset))
                : [
                    <button
                      key={`fold-${segment.from}`}
                      type='button'
                      className='text-fg-muted hover:text-fg hover:bg-hover-surface bg-input-surface block w-full px-2 text-start select-none'
                      onClick={() => setUnfolded((current) => new Set([...current, segment.from]))}
                      data-testid='tree-card-diff-fold'
                    >
                      ⋯ {segment.to - segment.from} unchanged lines
                    </button>,
                  ],
          )}
        </pre>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

/** A card's code by the editor's highlighter, numbered from `line`: for a language Prism has no grammar for (MDL). */
const LineCode = ({
  code,
  language,
  line,
  wrap,
  testId,
}: {
  code: string;
  language: string;
  line?: number;
  wrap: boolean;
  testId: string;
}) => {
  const highlighted = useHighlightedLines(code, language);
  const lines = useMemo(() => code.split('\n'), [code]);
  return (
    <ScrollArea.Root orientation='horizontal'>
      <ScrollArea.Viewport>
        <pre className='py-1 font-mono text-xs leading-5' data-testid={testId} data-language={language}>
          {lines.map((text, index) => (
            <div key={index} className={`px-2 ${wrap ? WRAPPED_LINE : 'whitespace-pre'}`} data-reference-line>
              {line !== undefined && (
                <span className='text-fg-muted inline-block w-10 pr-3 text-right select-none'>{line + index}</span>
              )}
              <HighlightedLine fragment={highlighted?.[index]} text={text} />
            </div>
          ))}
        </pre>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

const NO_MARKS: readonly (readonly [number, number])[] = [];

/** A highlighted line, or its plain text until the highlighter has it. */
const HighlightedLine = ({
  fragment,
  text,
  op = ' ',
  marks = NO_MARKS,
}: {
  fragment?: DocumentFragment;
  text: string;
  op?: DiffLine['op'];
  /** Columns of the tokens that changed in a removed or added line. */
  marks?: readonly (readonly [number, number])[];
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return undefined;
    }
    // A fragment empties when appended, so each render places a copy.
    element.replaceChildren(fragment ? fragment.cloneNode(true) : document.createTextNode(text));
    // Marked after the copy is placed: a range holds the text nodes it was made over.
    return op === ' ' ? undefined : markColumns(element, op, marks);
  }, [fragment, text, op, marks]);
  return <span ref={ref}>{text}</span>;
};

/** How many rows a relation list shows before it is asked for the rest. */
const RELATIONS_SHOWN = 8;

/** One list under a card: the declarations on the other end, each opening its card below this one. */
const RelationList = ({
  title,
  relations,
  testId,
  onOpen,
}: {
  title: string;
  relations: readonly Protocol.Relation[];
  testId: string;
  onOpen: (node: Protocol.TreeNode) => void;
}) => {
  const [all, setAll] = useState(false);
  const shown = all ? relations : relations.slice(0, RELATIONS_SHOWN);
  return (
    <div className='flex min-w-0 flex-col' data-testid={testId}>
      <div className='text-fg-muted px-2 py-1 text-xs'>
        {title} · {relations.length}
      </div>
      {shown.map(({ node, via, path }) => {
        // A package's export outside the index opens from its type declarations; it stays muted, as no part of the repo.
        const external = node.id.startsWith(Protocol.EXTERNAL);
        return (
          <button
            key={node.id}
            type='button'
            onClick={() => onOpen(node)}
            title={external ? `${path}: from node_modules` : undefined}
            className={`hover:bg-hover-surface flex min-w-0 items-center gap-2 px-2 py-0.5 text-start text-sm ${external ? 'text-fg-muted' : ''}`}
            data-testid='tree-relation'
            data-via={via}
            data-external={external || undefined}
          >
            <span className='flex shrink-0'>
              <RowIcon node={node} />
            </span>
            <span className={`truncate font-mono ${node.exported === false ? 'text-fg-muted' : ''}`}>{node.label}</span>
            <span className='text-fg-muted min-w-0 flex-1 truncate text-xs' title={path}>
              {path}
            </span>
            {/* A use in the signature couples the two declarations' callers; a use in the body does not. */}
            {via === 'api' && (
              <span className={`shrink-0 rounded-sm border px-1 text-[10px] leading-4 ${CHANGE_BADGES.api.className}`}>
                API
              </span>
            )}
          </button>
        );
      })}
      {relations.length > shown.length && (
        <button
          type='button'
          className='text-fg-muted hover:text-fg px-2 py-0.5 text-start text-xs'
          onClick={() => setAll(true)}
          data-testid='tree-relations-more'
        >
          Show all {relations.length}
        </button>
      )}
    </div>
  );
};

const RELATIONS_OPEN_KEY = 'code-index.tree.relations';

/** Under a declaration's card: what it uses and what uses it, read from the index once the card is added. */
const Relations = ({ node, onOpen }: { node: Protocol.TreeNode; onOpen: (node: Protocol.TreeNode) => void }) => {
  // Each card folds its own lists; a card added later opens as the last one was left.
  const [open, setOpenState] = useState(() => localStorage.getItem(RELATIONS_OPEN_KEY) !== 'closed');
  const setOpen = (next: boolean) => {
    setOpenState(next);
    localStorage.setItem(RELATIONS_OPEN_KEY, next ? 'open' : 'closed');
  };
  const [relations, setRelations] = useState<Protocol.TreeRelations>();
  useEffect(() => {
    let live = true;
    void api.treeRelations(node.id).then(
      (result) => live && setRelations(result),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [node.id]);
  // Shown even when both are empty: a missing panel reads as a missing feature, `Uses 0 · Used by 0` as an answer.
  if (!relations) {
    return null;
  }
  return (
    // The lists sit in the card's body but are no code: ⌘ over a name there must not make it a reference.
    <div
      className='border-separator grid grid-cols-2 gap-2 border-t py-1'
      data-testid='tree-relations'
      {...{ [NO_REFERENCES]: '' }}
    >
      <button
        type='button'
        className='text-fg-muted hover:text-fg col-span-2 flex items-center gap-1 px-2 text-start text-xs'
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        data-testid='tree-relations-toggle'
      >
        <Icon.Icon icon={open ? 'ph--caret-down--regular' : 'ph--caret-right--regular'} />
        Uses {relations.dependencies.length} · Used by {relations.dependants.length}
      </button>
      {open && (
        <>
          <RelationList title='Uses' relations={relations.dependencies} testId='tree-dependencies' onOpen={onOpen} />
          <RelationList title='Used by' relations={relations.dependants} testId='tree-dependants' onOpen={onOpen} />
        </>
      )}
    </div>
  );
};

/** Whether a node belongs to the comparison tree, whose code is read from the two versions rather than the index. */
const isComparisonNode = (node: Protocol.TreeNode): boolean => node.id.startsWith('chg:');

/** How many lines of a peeked declaration the popup shows: enough for a signature, not a whole body. */
const PEEK_LINES = 24;

/**
 * The card a ⌘-hovered name resolves to, floating beside it: its signature, or the start of its code.
 * Nothing shows for a name that resolves to nothing; a click on its title opens it as a card of its own.
 */
const PeekCard = ({
  from,
  peek,
  handle,
  onOpen,
}: {
  from: string;
  peek: Peek;
  handle: PeekHandle;
  onOpen?: (node: Protocol.TreeNode) => void;
}) => {
  const [found, setFound] = useState<{ node: Protocol.TreeNode; source: Protocol.TreeSource } | undefined>();
  useEffect(() => {
    let live = true;
    setFound(undefined);
    void api
      .resolveReference(from, peek.name)
      .then(async (node) => {
        const source = node && (await api.treeSource(node.id));
        if (live && node && source) {
          setFound({ node, source });
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [from, peek.name]);
  if (!found) {
    return null;
  }
  const { node, source } = found;
  const code = (source.signature ?? source.code).split('\n');
  // Below the name, unless that would run off the bottom of the window.
  const below = peek.anchor.bottom < window.innerHeight * 0.6;
  return createPortal(
    <div
      className='bg-base-surface border-separator fixed z-50 flex max-h-[360px] w-[560px] max-w-[90vw] flex-col overflow-hidden rounded-md border shadow-lg'
      style={{
        left: Math.max(8, Math.min(peek.anchor.left, window.innerWidth - 568)),
        ...(below ? { top: peek.anchor.bottom + 4 } : { bottom: window.innerHeight - peek.anchor.top + 4 }),
      }}
      onMouseEnter={handle.enter}
      onMouseLeave={handle.exit}
      data-testid='tree-peek'
      data-peek-id={node.id}
    >
      <button
        type='button'
        className='hover:bg-hover-surface flex min-w-0 items-center gap-2 px-3 pt-2 text-start'
        onClick={() => onOpen?.(node)}
        data-testid='tree-peek-title'
      >
        <span className='flex shrink-0'>
          <RowIcon node={node} />
        </span>
        <span className='truncate font-mono text-sm'>{displayName(node, source.title)}</span>
        <span className='text-fg-muted shrink-0 text-xs'>{source.subtitle}</span>
      </button>
      <div className='text-fg-muted truncate px-3 pb-1 text-xs'>
        {[source.packageName, `${source.path}:${source.line}`].filter(Boolean).join(' · ')}
      </div>
      <div className='overflow-auto px-1 pb-2'>
        {languageOf(source.path) === MDL ? (
          <LineCode
            code={code.slice(0, PEEK_LINES).join('\n')}
            language={source.subtitle === 'block' ? MDL_BLOCK : MDL}
            wrap
            testId='tree-peek-code'
          />
        ) : (
          <SyntaxHighlighter
            language={languageOf(source.path)}
            {...WRAPPED_CODE}
            scroll={false}
            data-testid='tree-peek-code'
          >
            {code.slice(0, PEEK_LINES).join('\n')}
          </SyntaxHighlighter>
        )}
      </div>
    </div>,
    document.body,
  );
};

/** Whether a node is a story or a story module, which the published Storybook can show. */
const isStoryNode = (node: Protocol.TreeNode): boolean =>
  node.detail === 'story' || node.id.startsWith('stf:') || /^sym:.*\.stories\.[cm]?[jt]sx?#/.test(node.id);

/** A story card's way to the story as published; nothing until the server knows where that is. */
const StoryLink = ({ node }: { node: Protocol.TreeNode }) => {
  const [url, setUrl] = useState<string | undefined>(undefined);
  const story = isStoryNode(node);
  useEffect(() => {
    let live = true;
    setUrl(undefined);
    if (story) {
      api.storyUrl(node.id).then(
        (result) => live && setUrl(result),
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
  }, [node.id, story]);
  if (url === undefined) {
    return null;
  }
  return (
    <a
      href={url}
      target='_blank'
      rel='noreferrer'
      title='Open in the preview Storybook'
      className='text-fg-muted hover:text-fg hover:bg-hover-surface flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs'
      data-testid='tree-card-story'
    >
      <Icon.Icon icon='ph--arrow-square-out--regular' />
      Storybook
    </a>
  );
};

/** One card in the stack: the item's code, fetched when the card is added. */
const SourceCard = ({
  node,
  mode,
  wrap,
  compare,
  onClose,
  onReference,
  onOpen,
}: {
  node: Protocol.TreeNode;
  mode: SourceMode;
  /** Whether a long line wraps rather than scrolling the card sideways. */
  wrap: boolean;
  compare?: Protocol.Comparison;
  onClose: () => void;
  /** ⌘-click on an identifier in the code: its dotted path, for the stack to resolve and open. */
  onReference?: (name: string) => void;
  /** A declaration picked from the card's relations, for the stack to open below it. */
  onOpen?: (node: Protocol.TreeNode) => void;
}) => {
  const codeRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<Peek | undefined>(undefined);
  const peekHandle = useReferenceLinks(codeRef, onReference, setPeek);
  const [source, setSource] = useState<Protocol.TreeSource | null | undefined>(undefined);
  // A card pushed from the comparison keeps reading from it; one pushed from the whole tree, from the index.
  const comparison = isComparisonNode(node) ? compare : undefined;
  const comparisonKey = JSON.stringify(comparison);
  useEffect(() => {
    let live = true;
    api.treeSource(node.id, comparison).then(
      (result) => live && setSource(result ?? null),
      () => live && setSource(null),
    );
    return () => {
      live = false;
    };
  }, [node.id, comparisonKey]);

  return (
    // Unframed: the stack's dividers separate the cards, so a border on each would draw every edge twice.
    <Card.Root border={false} data-testid='tree-card' data-card-id={node.id}>
      {peek && <PeekCard from={node.id} peek={peek} handle={peekHandle} onOpen={onOpen} />}
      {/* The card names its item as the tree row does: the same icon, so the two read as one thing. */}
      {/* On the canvas the header is the card's handle: dragging it moves the card. */}
      <Card.Header data-canvas-grip>
        <Card.Title classNames='flex min-w-0 items-center gap-2'>
          <span className='flex shrink-0' data-testid='tree-card-icon'>
            <RowIcon node={node} />
          </span>
          <span className='truncate font-mono' data-testid='tree-card-title'>
            {displayName(node, source?.title ?? node.label)}
          </span>
          <ChangeBadge node={node} />
        </Card.Title>
        <StoryLink node={node} />
        <Card.Action system='close' onClick={onClose} data-testid='tree-card-close' />
      </Card.Header>
      <Card.Body ref={codeRef} {...(source ? { [CODE_PATH]: source.path, [CODE_LINE]: String(source.line) } : {})}>
        {source === undefined ? (
          <Card.Text variant='muted'>Loading…</Card.Text>
        ) : source === null ? (
          <Card.Text variant='muted'>No source for this item.</Card.Text>
        ) : (
          <>
            <Card.Text variant='muted' data-testid='tree-card-location'>
              {[source.packageName, `${source.path}:${source.line}`].filter(Boolean).join(' · ')}
              {source.truncated ? ' · truncated' : ''}
            </Card.Text>
            {/* A signature is not the file's lines (bodies are elided), so it carries no line numbers; a module has
                none and always shows its code. */}
            {source.status !== undefined ? (
              mode === 'signature' && (source.signature !== undefined || source.beforeSignature !== undefined) ? (
                <DiffView
                  before={source.beforeSignature ?? ''}
                  after={source.signature ?? ''}
                  language={languageOf(source.path)}
                  wrap={wrap}
                />
              ) : (
                <DiffView
                  before={source.before ?? ''}
                  after={source.code}
                  language={languageOf(source.path)}
                  wrap={wrap}
                />
              )
            ) : languageOf(source.path) === MDL ? (
              mode === 'signature' && source.signature !== undefined ? (
                <LineCode code={source.signature} language={MDL} wrap={wrap} testId='tree-card-signature' />
              ) : (
                <LineCode
                  code={source.code}
                  language={source.subtitle === 'block' ? MDL_BLOCK : MDL}
                  line={source.line}
                  wrap={wrap}
                  testId='tree-card-code'
                />
              )
            ) : mode === 'signature' && source.signature !== undefined ? (
              <SyntaxHighlighter
                language={languageOf(source.path)}
                scroll={wrap ? false : 'horizontal'}
                {...(wrap ? WRAPPED_CODE : {})}
                data-testid='tree-card-signature'
              >
                {source.signature}
              </SyntaxHighlighter>
            ) : (
              <SyntaxHighlighter
                language={languageOf(source.path)}
                showLineNumbers
                startingLineNumber={source.line}
                scroll={wrap ? false : 'horizontal'}
                {...(wrap ? WRAPPED_CODE : {})}
                data-testid='tree-card-code'
              >
                {source.code}
              </SyntaxHighlighter>
            )}
            {source.status === undefined && source.path !== undefined && (
              <CardThreads
                path={source.path}
                first={source.line}
                last={source.line + source.code.split('\n').length - 1}
                codeRef={codeRef}
              />
            )}
            {onOpen && (node.kind === 'symbol' || node.kind === 'member') && <Relations node={node} onOpen={onOpen} />}
          </>
        )}
      </Card.Body>
    </Card.Root>
  );
};

/** Cmd+P: names matched on the server as the query changes, best first. */
const GoToDialog = ({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (hit: Protocol.SearchHit) => void;
}) => {
  const [hits, setHits] = useState<readonly Protocol.SearchHit[]>([]);
  const latest = useRef('');

  const handleSearch = useCallback((query: string) => {
    latest.current = query;
    api.search(query).then(
      // A slow answer to an older query must not replace a newer one.
      (results) => latest.current === query && setHits(results),
      () => latest.current === query && setHits([]),
    );
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={({ open }) => onOpenChange(open)}>
      <Dialog.Content placement='start' data-testid='goto-dialog'>
        <Dialog.Body>
          <SearchList.Root onSearch={handleSearch} debounceMs={80} resetSelectionOnChange>
            <SearchList.Input
              placeholder='Go to symbol or package…'
              data-testid='goto-input'
              {...{ [Dialog.DIALOG_AUTOFOCUS_ATTRIBUTE]: '' }}
            />
            <SearchList.Viewport classNames='max-h-[24rem]'>
              {hits.length === 0 && <SearchList.Empty />}
              {hits.map((hit) => (
                <SearchList.Item
                  key={hit.node.id}
                  value={hit.node.id}
                  label={displayName(hit.node)}
                  icon={glyphOf(hit.node)?.icon}
                  iconClassNames={glyphOf(hit.node)?.className}
                  suffix={hit.description}
                  onSelect={() => onPick(hit)}
                />
              ))}
            </SearchList.Viewport>
          </SearchList.Root>
        </Dialog.Body>
      </Dialog.Content>
    </Dialog.Root>
  );
};

/** A short name for a ref: `origin/main` reads as `main`. */
const shortRef = (ref: string): string => ref.replace(/^origin\//, '');

type Choice = {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly icon: string;
  readonly compare: Protocol.Comparison;
};

/**
 * What the changes view compares: the head (the working tree, a pull request or a branch) and, but for a
 * pull request, which has its own, the base it is measured against. Each opens a list filtered as you type.
 */
const ComparePicker = ({
  value,
  onChange,
}: {
  value: Protocol.Comparison;
  onChange: (compare: Protocol.Comparison) => void;
}) => {
  const [refs, setRefs] = useState<Protocol.Refs>();
  const [picking, setPicking] = useState<'head' | 'base'>();
  const [query, setQuery] = useState('');
  useEffect(() => {
    let live = true;
    api.listRefs().then(
      (result) => live && setRefs(result),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  const base =
    value._tag === 'Refs'
      ? value.base
      : value._tag === 'Worktree'
        ? (value.base ?? refs?.base ?? 'origin/main')
        : undefined;
  // A pull request by number alone: its title is long, and the tree's root row already says it.
  const head =
    value._tag === 'Worktree' ? 'Working tree' : value._tag === 'Refs' ? shortRef(value.head) : `#${value.number}`;

  const choices = useMemo((): Choice[] => {
    const branches = refs?.branches ?? [];
    if (picking === 'base') {
      return branches.map((branch) => ({
        id: `base:${branch}`,
        label: branch,
        icon: 'ph--git-branch--regular',
        compare: value._tag === 'Refs' ? { ...value, base: branch } : { _tag: 'Worktree', base: branch },
      }));
    }
    const against = base ?? refs?.base ?? 'origin/main';
    return [
      {
        id: 'worktree',
        label: 'Working tree',
        description: refs?.current,
        icon: 'ph--pencil-simple--regular',
        compare: { _tag: 'Worktree', base: against },
      },
      ...(refs?.pulls ?? []).map((candidate): Choice => ({
        id: `pull:${candidate.number}`,
        label: `#${candidate.number} ${candidate.title}`,
        description: `${candidate.head} → ${candidate.base}`,
        icon: 'ph--git-pull-request--regular',
        compare: { _tag: 'Pull', number: candidate.number },
      })),
      ...branches.map((branch): Choice => ({
        id: `head:${branch}`,
        label: branch,
        icon: 'ph--git-branch--regular',
        compare: { _tag: 'Refs', base: against, head: branch },
      })),
    ];
  }, [refs, picking, value, base]);

  const needle = query.trim().toLowerCase();
  // Only open pull requests are listed; a number typed in reaches any other, a merged one included.
  const typed = picking === 'head' ? /^#?(\d+)$/.exec(needle)?.[1] : undefined;
  const matching = needle ? choices.filter((choice) => choice.label.toLowerCase().includes(needle)) : choices;
  const shown = [
    ...(typed && !matching.some((choice) => choice.id === `pull:${typed}`)
      ? [
          {
            id: `pull:${typed}`,
            label: `#${typed}`,
            description: 'Pull request',
            icon: 'ph--git-pull-request--regular',
            compare: { _tag: 'Pull', number: Number(typed) },
          } satisfies Choice,
        ]
      : []),
    ...matching,
  ].slice(0, 100);

  return (
    <div className='flex min-w-0 items-center gap-1' data-testid='compare-picker'>
      <Button.Root
        variant='ghost'
        compact
        caretDown
        classNames='min-w-0'
        onClick={() => setPicking('head')}
        data-testid='compare-head'
      >
        <span className='truncate'>{head}</span>
      </Button.Root>
      {base !== undefined && (
        <>
          <span className='text-fg-muted text-xs'>vs</span>
          <Button.Root variant='ghost' compact caretDown onClick={() => setPicking('base')} data-testid='compare-base'>
            {shortRef(base)}
          </Button.Root>
        </>
      )}
      <Dialog.Root
        open={picking !== undefined}
        onOpenChange={({ open }) => {
          if (!open) {
            setPicking(undefined);
            setQuery('');
          }
        }}
      >
        <Dialog.Content placement='start' data-testid='compare-dialog'>
          <Dialog.Body>
            <SearchList.Root onSearch={setQuery} resetSelectionOnChange>
              <SearchList.Input
                placeholder={picking === 'base' ? 'Compare against branch…' : 'Pull request or branch…'}
                data-testid='compare-input'
                {...{ [Dialog.DIALOG_AUTOFOCUS_ATTRIBUTE]: '' }}
              />
              <SearchList.Viewport classNames='max-h-[24rem]'>
                {shown.length === 0 && <SearchList.Empty />}
                {shown.map((choice) => (
                  <SearchList.Item
                    key={choice.id}
                    value={choice.id}
                    label={choice.label}
                    icon={choice.icon}
                    suffix={choice.description}
                    onSelect={() => {
                      setPicking(undefined);
                      setQuery('');
                      onChange(choice.compare);
                    }}
                  />
                ))}
              </SearchList.Viewport>
            </SearchList.Root>
          </Dialog.Body>
        </Dialog.Content>
      </Dialog.Root>
    </div>
  );
};

type ExplorerProps = {
  /** Asks the shell to show the tree tab; Cmd+P works from any tab and lands here. */
  onActivate: () => void;
};

const Explorer = ({ onActivate }: ExplorerProps) => {
  const registry = useContext(RegistryContext);
  // The changes view is a different tree, not a filter over this one: its own model, loader and open state.
  const [comparing, setComparing] = useState(() => compareFromUrl() !== undefined);
  const [comparison, setComparison] = useState<Protocol.Comparison>(() => compareFromUrl() ?? { _tag: 'Worktree' });
  const compare = comparing ? comparison : undefined;
  const compareKey = JSON.stringify(compare);
  useEffect(() => compareToUrl(compare), [compareKey]);
  const model = useMemo(() => createModel(compare), [compareKey]);
  // A finished pass moves the revision; branches read before it reload, so the tree never shows a stale index.
  useEffect(() => {
    let seen: number | undefined;
    let reconnected = false;
    return api.watchIndex(
      ({ revision }) => {
        // After a reconnect the server may have restarted, so its revision says nothing about what was loaded.
        if (reconnected || (seen !== undefined && revision !== seen)) {
          model.refresh(registry);
        }
        reconnected = false;
        seen = revision;
      },
      () => {
        reconnected = true;
      },
    );
  }, [model, registry]);
  const treeRef = useRef<TreeRootHandle>(null);
  const [showPrivate, setShowPrivateState] = useState(() => registry.get(showPrivateAtom));
  const setShowPrivate = useCallback(
    (show: boolean) => {
      setShowPrivateState(show);
      registry.set(showPrivateAtom, show);
      localStorage.setItem(PRIVATE_KEY, show ? 'shown' : 'hidden');
    },
    [registry],
  );
  const [apiOnly, setApiOnlyState] = useState(() => registry.get(apiOnlyAtom));
  const setApiOnly = useCallback(
    (only: boolean) => {
      setApiOnlyState(only);
      registry.set(apiOnlyAtom, only);
      localStorage.setItem(API_ONLY_KEY, only ? 'api' : 'all');
    },
    [registry],
  );
  const [searching, setSearching] = useState(false);
  const [mode, setMode] = useState<SourceMode>('signature');
  const [wrap, setWrapState] = useState(() => localStorage.getItem(WRAP_KEY) === 'wrap');
  const setWrap = useCallback((next: boolean) => {
    setWrapState(next);
    localStorage.setItem(WRAP_KEY, next ? 'wrap' : 'scroll');
  }, []);
  const [pane, setPaneState] = useState<Pane>(() => (localStorage.getItem(PANE_KEY) === 'canvas' ? 'canvas' : 'stack'));
  const setPane = useCallback((next: Pane) => {
    setPaneState(next);
    localStorage.setItem(PANE_KEY, next);
  }, []);
  const [sidebarWidth, setSidebarWidth] = useState<Size>(storedSidebarWidth);
  const handleSidebarResize = useCallback((next: Size, commit?: boolean) => {
    setSidebarWidth(next);
    if (commit && typeof next === 'number') {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(next));
    }
  }, []);
  const [sidebarHidden, setSidebarHidden] = useState(() => localStorage.getItem(SIDEBAR_HIDDEN_KEY) === 'hidden');
  const toggleSidebar = useCallback(() => {
    setSidebarHidden((hidden) => {
      localStorage.setItem(SIDEBAR_HIDDEN_KEY, hidden ? 'shown' : 'hidden');
      return !hidden;
    });
  }, []);
  // Newest first; an item already in the stack moves back to the top.
  const [stack, setStack] = useState<readonly Protocol.TreeNode[]>([]);
  // The card each was opened from, which the canvas connects it to; a card picked in the tree has none.
  const [parents, setParents] = useState<ReadonlyMap<string, string>>(new Map());
  const canvasRef = useRef<HTMLDivElement>(null);
  // The card just pushed, kept until it is scrolled into view; a counter, so pushing the same item again scrolls too.
  const [pushed, setPushed] = useState<{ id: string; count: number }>();
  const stackRef = useRef<HTMLDivElement>(null);
  const push = useCallback((node: Protocol.TreeNode) => {
    setStack((current) => [node, ...current.filter((entry) => entry.id !== node.id)]);
    setPushed((previous) => ({ id: node.id, count: (previous?.count ?? 0) + 1 }));
  }, []);
  // The canvas reveals with its camera rather than by scrolling, so only the stack is scrolled here.
  useEffect(() => {
    const card =
      pane === 'stack' && pushed && stackRef.current?.querySelector(`[data-card-id="${CSS.escape(pushed.id)}"]`);
    if (card instanceof HTMLElement) {
      return revealElement(card);
    }
    return undefined;
  }, [pushed, pane]);

  // Go to definition opens the target right below the card it was clicked in, or scrolls to it if already open.
  const openBelow = useCallback((from: Protocol.TreeNode, target: Protocol.TreeNode) => {
    setStack((current) => {
      if (current.some((entry) => entry.id === target.id)) {
        return current;
      }
      const index = current.findIndex((entry) => entry.id === from.id);
      return [...current.slice(0, index + 1), target, ...current.slice(index + 1)];
    });
    // A card already open keeps the source it was first opened from.
    setParents((previous) => (previous.has(target.id) ? previous : new Map(previous).set(target.id, from.id)));
    setPushed((previous) => ({ id: target.id, count: (previous?.count ?? 0) + 1 }));
  }, []);
  const openReference = useCallback(
    (from: Protocol.TreeNode, name: string) => {
      void api.resolveReference(from.id, name).then(
        (target) => target && openBelow(from, target),
        () => undefined,
      );
    },
    [openBelow],
  );

  // Bumped by every selection, so a search pick still waiting on the server cannot reveal over a newer one.
  const selection = useRef(0);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        onActivate();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onActivate]);

  useEffect(
    () =>
      registerCommands([
        {
          id: 'tree.goto',
          label: 'Go to symbol or package…',
          icon: 'ph--magnifying-glass--regular',
          shortcut: '⌘P',
          run: () => {
            onActivate();
            setSearching(true);
          },
        },
        {
          id: 'tree.changes',
          label: 'Tree: show changes',
          icon: 'ph--git-diff--regular',
          run: () => {
            onActivate();
            setComparing(true);
          },
        },
        {
          id: 'tree.all',
          label: 'Tree: show everything',
          icon: 'ph--tree-structure--regular',
          run: () => {
            onActivate();
            setComparing(false);
          },
        },
        {
          id: 'tree.expand-all',
          label: 'Tree: expand all',
          icon: 'ph--arrows-out-line-vertical--regular',
          run: () => {
            onActivate();
            void model.expandAll(registry);
          },
        },
        {
          id: 'tree.collapse-all',
          label: 'Tree: collapse all',
          icon: 'ph--arrows-in-line-vertical--regular',
          run: () => {
            onActivate();
            model.collapseAll(registry);
          },
        },
        {
          id: 'tree.private.show',
          label: 'Tree: show private declarations',
          icon: 'ph--eye--regular',
          run: () => setShowPrivate(true),
        },
        {
          id: 'tree.private.hide',
          label: 'Tree: hide private declarations',
          icon: 'ph--eye-slash--regular',
          run: () => setShowPrivate(false),
        },
        {
          id: 'tree.changes.api',
          label: 'Tree: show API changes only',
          icon: 'ph--plugs-connected--regular',
          run: () => {
            onActivate();
            setComparing(true);
            setApiOnly(true);
          },
        },
        {
          id: 'tree.changes.every',
          label: 'Tree: show every change',
          icon: 'ph--git-diff--regular',
          run: () => {
            onActivate();
            setComparing(true);
            setApiOnly(false);
          },
        },
        {
          id: 'tree.signatures',
          label: 'Cards: signatures',
          icon: 'ph--brackets-curly--regular',
          run: () => setMode('signature'),
        },
        {
          id: 'tree.implementations',
          label: 'Cards: implementations',
          icon: 'ph--code--regular',
          run: () => setMode('implementation'),
        },
        { id: 'tree.wrap', label: 'Cards: wrap long lines', icon: 'ph--key-return--regular', run: () => setWrap(true) },
        {
          id: 'tree.no-wrap',
          label: 'Cards: scroll long lines',
          icon: 'ph--arrows-horizontal--regular',
          run: () => setWrap(false),
        },
        { id: 'tree.close-cards', label: 'Cards: close all', icon: 'ph--x--regular', run: () => setStack([]) },
        { id: 'tree.stack', label: 'Cards: show as a stack', icon: 'ph--stack--regular', run: () => setPane('stack') },
        {
          id: 'tree.canvas',
          label: 'Cards: show on a canvas',
          icon: 'ph--graph--regular',
          run: () => setPane('canvas'),
        },
      ]),
    [onActivate, setShowPrivate, setApiOnly, setWrap, setPane, model, registry],
  );

  // Read when an issue is filed, so it describes the tree as it is then rather than when this rendered.
  const described = useRef({});
  described.current = {
    comparing,
    comparison: compare,
    showPrivate,
    apiOnly,
    cardMode: mode,
    wrap,
    cards: stack.map((node) => ({ id: node.id, label: node.label, kind: node.kind, change: node.change })),
  };
  useEffect(() => registerState('tree', () => described.current), []);

  const handleOpenChange = useCallback(
    ({ path, open }: { path: string[]; open: boolean }) => registry.set(model.openAtom(path), open),
    [model, registry],
  );

  const handleSelect = useCallback(
    ({ item, path }: TreeSelectEvent<Protocol.TreeNode>) => {
      selection.current++;
      registry.set(model.currentAtom, pathKey(path));
      push(item);
    },
    [model, registry, push],
  );

  // Search finds the hit; the tree says where it sits, which for a declaration nothing exports is its module.
  const handlePick = useCallback(
    (hit: Protocol.SearchHit) => {
      const token = ++selection.current;
      setSearching(false);
      push(hit.node);
      void api.treeLocate(hit.node.id).then(async (located) => {
        if (!located || located.length === 0 || token !== selection.current) {
          return;
        }
        // Each ancestor's children must be loaded first, or the reveal finds no row and gives up.
        await model.ensureLoaded(registry, [Protocol.TREE_ROOT, ...located.slice(0, -1)]);
        if (token !== selection.current) {
          return;
        }
        const path = [TREE_ID, ...located];
        registry.set(model.currentAtom, pathKey(path));
        treeRef.current?.reveal(path);
      });
    },
    [model, registry, push],
  );

  // A code link from the thread names a tree id: open that node, or its nearest shown ancestor, and reveal it.
  useEffect(
    () =>
      onOpenRequest((id) => {
        const token = ++selection.current;
        onActivate();
        void api.treeLocate(id).then(async (located) => {
          const target = located?.at(-1);
          if (!located || target === undefined || token !== selection.current) {
            return;
          }
          const parent = located.at(-2) ?? Protocol.TREE_ROOT;
          const [listing] = await api.treeChildren([parent]);
          const node = listing?.children.find((child) => child.id === target);
          if (!node || token !== selection.current) {
            return;
          }
          push(node);
          await model.ensureLoaded(registry, [Protocol.TREE_ROOT, ...located.slice(0, -1)]);
          const path = [TREE_ID, ...located];
          registry.set(model.currentAtom, pathKey(path));
          treeRef.current?.reveal(path);
        });
      }),
    [model, registry, push, onActivate],
  );

  // A directory has no code of its own, so activating one opens it instead of adding a card.
  const canSelect = useCallback(
    ({ item }: { item: Protocol.TreeNode }) => item.kind !== 'dir' && item.kind !== 'repo' && item.kind !== 'folder',
    [],
  );

  const renderCard = (node: Protocol.TreeNode) => (
    <SourceCard
      key={node.id}
      node={node}
      mode={mode}
      wrap={wrap}
      compare={compare}
      onClose={() => setStack((current) => current.filter((entry) => entry.id !== node.id))}
      onReference={(name) => openReference(node, name)}
      onOpen={(target) => openBelow(node, target)}
    />
  );

  return (
    <div className='flex dx-grow'>
      <CommentPopover />
      {/* Hidden rather than unmounted, so the tree keeps what is expanded while the canvas has the screen. */}
      <div
        className={mx('border-separator relative flex min-w-0 shrink-0 flex-col border-r', sidebarHidden && 'hidden')}
        style={sizeStyle(sidebarWidth, 'horizontal')}
        {...resizeAttributes}
        data-testid='tree-panel'
      >
        <ResizeHandle
          side='inline-end'
          fallbackSize={DEFAULT_SIDEBAR_WIDTH}
          size={sidebarWidth}
          minSize={16}
          maxSize={80}
          onSizeChange={handleSidebarResize}
        />
        <div className='border-separator flex shrink-0 items-center justify-end gap-2 border-b px-2 py-1'>
          {comparing && <ComparePicker value={comparison} onChange={setComparison} />}
          <Button.Root
            variant='ghost'
            compact
            icon='ph--arrows-out-line-vertical--regular'
            label='Expand all'
            iconOnly
            showTooltip={false}
            onClick={() => void model.expandAll(registry)}
            data-testid='tree-expand-all'
          />
          <Button.Root
            variant='ghost'
            compact
            icon='ph--arrows-in-line-vertical--regular'
            label='Collapse all'
            iconOnly
            showTooltip={false}
            onClick={() => model.collapseAll(registry)}
            data-testid='tree-collapse-all'
          />
          {comparing && (
            <ToggleGroup.Root
              type='single'
              value={apiOnly ? 'api' : 'all'}
              onValueChange={(value) => value !== '' && setApiOnly(value === 'api')}
              aria-label='Changes'
              data-testid='tree-change-filter'
            >
              <ToggleGroup.Item value='all'>Every change</ToggleGroup.Item>
              <ToggleGroup.Item value='api'>API</ToggleGroup.Item>
            </ToggleGroup.Root>
          )}
          {/* A one-item group is a toggle: pressed, the tree lists what each module keeps to itself. */}
          <ToggleGroup.Root
            type='multiple'
            value={showPrivate ? ['private'] : []}
            onValueChange={(value) => setShowPrivate(value.includes('private'))}
            aria-label='Declarations'
            data-testid='tree-private'
          >
            <ToggleGroup.Item value='private'>Private</ToggleGroup.Item>
          </ToggleGroup.Root>
          <ToggleGroup.Root
            type='single'
            value={comparing ? 'changes' : 'all'}
            onValueChange={(value) => value !== '' && setComparing(value === 'changes')}
            aria-label='Tree'
            data-testid='tree-mode'
          >
            <ToggleGroup.Item value='all'>All</ToggleGroup.Item>
            <ToggleGroup.Item value='changes'>Changes</ToggleGroup.Item>
          </ToggleGroup.Root>
        </div>
        <Tree.Root
          // A new model is a new tree: re-keyed, it starts from that model's open state rather than this one's.
          key={compareKey ?? 'all'}
          ref={treeRef}
          model={model}
          rootId={Protocol.TREE_ROOT}
          id={TREE_ID}
          virtual='fixed'
          indentGuides
          canSelect={canSelect}
          onOpenChange={handleOpenChange}
          onSelect={handleSelect}
        >
          <Tree.Label srOnly>Repository</Tree.Label>
          <Tree.Content>{renderRow}</Tree.Content>
          <Tree.Empty icon='ph--tree-structure--regular' />
        </Tree.Root>
      </div>
      <div className='flex min-w-0 flex-1 flex-col'>
        {/* One switch for the whole stack: reading a set of declarations, you want them all at one depth. */}
        <div className='border-separator flex shrink-0 items-center justify-end gap-2 border-b px-2 py-1'>
          <Button.Root
            variant='ghost'
            compact
            classNames='me-auto'
            icon='ph--sidebar-simple--regular'
            label={sidebarHidden ? 'Show tree' : 'Hide tree'}
            iconOnly
            onClick={toggleSidebar}
            data-testid='tree-sidebar-toggle'
          />
          <ToggleGroup.Root
            type='single'
            value={pane}
            onValueChange={(value) => isPane(value) && setPane(value)}
            aria-label='Cards'
            data-testid='tree-pane-mode'
          >
            <ToggleGroup.Item value='stack'>Stack</ToggleGroup.Item>
            <ToggleGroup.Item value='canvas'>Canvas</ToggleGroup.Item>
          </ToggleGroup.Root>
          {/* A one-item group is a toggle: pressed, a long line wraps in its card instead of scrolling it. */}
          <ToggleGroup.Root
            type='multiple'
            value={wrap ? ['wrap'] : []}
            onValueChange={(value) => setWrap(value.includes('wrap'))}
            aria-label='Lines'
            data-testid='tree-wrap'
          >
            <ToggleGroup.Item value='wrap'>Wrap</ToggleGroup.Item>
          </ToggleGroup.Root>
          <ToggleGroup.Root
            type='single'
            value={mode}
            onValueChange={(value) => isSourceMode(value) && setMode(value)}
            aria-label='Show'
            data-testid='tree-stack-mode'
          >
            <ToggleGroup.Item value='signature'>Signatures</ToggleGroup.Item>
            <ToggleGroup.Item value='implementation'>Implementations</ToggleGroup.Item>
          </ToggleGroup.Root>
        </div>
        {pane === 'canvas' && stack.length > 0 ? (
          <CanvasView
            cards={stack}
            parents={parents}
            containerRef={canvasRef}
            revealed={pushed}
            renderCard={renderCard}
          />
        ) : (
          <ScrollArea.Root classNames='dx-grow' orientation='vertical'>
            <ScrollArea.Viewport>
              <div ref={stackRef} className='divide-separator flex flex-col divide-y' data-testid='tree-stack'>
                {stack.length === 0 ? (
                  <p className='text-fg-muted p-2 text-sm'>
                    Click an item in the tree, or press ⌘P, to show its code here.
                  </p>
                ) : (
                  stack.map(renderCard)
                )}
              </div>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        )}
      </div>
      <GoToDialog open={searching} onOpenChange={setSearching} onPick={handlePick} />
    </div>
  );
};

export type ExplorerIslandProps = ExplorerProps;

/** The island's root; its registry is its own, so the tree's atoms live as long as the island. */
export const ExplorerIsland = (props: ExplorerIslandProps) => {
  const themeMode = useDocumentThemeMode();
  const registry = useMemo(() => AtomEx.makeRegistry(), []);
  return (
    <I18nProvider locale='en-US'>
      <Theme.Provider
        tx={Theme.defaultTx}
        themeMode={themeMode}
        resourceExtensions={[...translations, ...searchTranslations]}
      >
        <RegistryContext.Provider value={registry}>
          <Explorer {...props} />
        </RegistryContext.Provider>
      </Theme.Provider>
    </I18nProvider>
  );
};

const subscribeToDocumentClass = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['class'] });
  return () => observer.disconnect();
};

const useDocumentThemeMode = () =>
  useSyncExternalStore(subscribeToDocumentClass, () =>
    document.documentElement.classList.contains('dark') ? ('dark' as const) : ('light' as const),
  );
