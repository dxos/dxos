//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type KeyboardEvent,
  type MouseEvent,
  type PropsWithChildren,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { createContext, useControllableState } from '@dxos/react-hooks';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  IMAGE_REGION,
  type PlacedRegion,
  type PlacedRegions,
  type RegionIssue,
  joinPlacedRegions,
  joinRegions,
  layoutRegions,
  layoutTemplate,
  parseSlide,
  placeRegions,
  setRegionContent,
  splitPlacedRegion,
  splitRegions,
  toRegions,
} from '../../markdown/index.ts';
import { type Template, placementRect, templateCellKey, templateCellRole } from '../../template/index.ts';
import { SlideFrame } from '../canvas.tsx';
import { MarkdownSlide } from '../MarkdownSlide/index.ts';
import { type HistoryStep, useHistory } from '../TemplateEditor/history.ts';
import { TemplateView } from '../TemplateView/index.ts';
import { RegionEditor } from './region-editor.tsx';

/** A box of the page is known by the first cell it covers, which stays the same when cells are joined to it. */
const boxKey = (region: Pick<PlacedRegion, 'keys'>): string => region.keys[0];

const NO_SELECTION: readonly string[] = [];

const NOTHING_PLACED: PlacedRegions = { placed: [], unplaced: [], issues: [] };

/** The slide and what was selected on it, so that undoing an edit also puts the selection back. */
type Snapshot = { value: string; selection: readonly string[] };

type SlideEditorContextValue = {
  value: string;
  /** The page the slide is given; without one the slide is laid out by its own `layout:`. */
  template?: Template;
  /** The page the slide is laid out on, whichever of the two it is; none where its layout lays nothing out. */
  page?: Template;
  /** Every box of the page that a slide can fill, with what the slide says in it. */
  placed: readonly PlacedRegion[];
  /** Regions the slide wrote that the template could not place as written. */
  issues: readonly RegionIssue[];
  /** The selected boxes, each by its first cell. */
  selection: readonly string[];
  /** The box being typed in. */
  editing?: string;
  canJoin: boolean;
  canSplit: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onSelect: (selection: readonly string[]) => void;
  /** Opens the box of `key` for typing; closes the one that is open when there is none. */
  onEditing: (key: string | undefined) => void;
  onContentChange: (key: string, content: string) => void;
  onJoin: () => void;
  onSplit: () => void;
  onClear: () => void;
  onUndo: () => void;
  onRedo: () => void;
};

const [SlideEditorProvider, useSlideEditorContext] = createContext<SlideEditorContextValue>('SlideEditor');

const label = (key: string): Theme.Label => [key, { ns: translationKey }];

//
// Root
//

type SlideEditorRootProps = PropsWithChildren<{
  /** One slide's markdown: its regions are what it says under the markers that name the template's cells. */
  value?: string;
  defaultValue?: string;
  /**
   * The page the slide is laid out on; without one, the template its `layout:` names. The editor fills the page's
   * cells and joins them; it never changes the page.
   */
  template?: Template;
  onChange?: (value: string) => void;
}>;

/**
 * Holds one slide's markdown and what is selected on it. Every edit is made to the slide's regions and written back
 * as markdown, so the value is always a slide any reader of the format can draw; the template is read, never written.
 */
const SlideEditorRoot = ({ children, value: valueProp, defaultValue, template, onChange }: SlideEditorRootProps) => {
  const [value = '', setValue] = useControllableState({ prop: valueProp, defaultProp: defaultValue ?? '', onChange });
  const parts = useMemo(() => splitRegions(value), [value]);
  const page = useMemo(() => {
    if (template) {
      return template;
    }
    const { layout, frontmatter } = parseSlide(value);
    return layoutTemplate(layout, frontmatter.bleed);
  }, [template, value]);
  const { placed, unplaced, issues } = useMemo(() => {
    if (!page) {
      return NOTHING_PLACED;
    }
    return placeRegions(page, template ? parts.regions : layoutRegions(page, parts.regions));
  }, [page, template, parts]);

  const [selected, setSelection] = useState(NO_SELECTION);
  const [editing, setEditing] = useState<string>();
  // A box that an edit took away (joined into another) is no longer selected.
  const selection = useMemo(() => {
    const kept = selected.filter((key) => placed.some((region) => boxKey(region) === key));
    return kept.length === selected.length ? selected : kept;
  }, [selected, placed]);

  const history = useHistory<Snapshot>();
  const write = useCallback(
    (next: readonly PlacedRegion[], options: { step?: HistoryStep; selection?: readonly string[] } = {}) => {
      if (!page || next === placed) {
        return;
      }
      const text = joinRegions({ ...parts, regions: toRegions(page, { placed: next, unplaced }) });
      if (text === value) {
        return;
      }
      history.record({ value, selection }, options.step);
      setValue(text);
      if (options.selection) {
        setSelection(options.selection);
      }
    },
    [parts, placed, unplaced, page, value, selection, history, setValue],
  );

  const handleContentChange = useCallback(
    // Everything typed while a box is open is one step to undo.
    (key: string, content: string) =>
      write(setRegionContent(placed, key, content.trim()), { step: { key: `type:${key}` } }),
    [write, placed],
  );

  const joined = useMemo(() => (page ? joinPlacedRegions(page, placed, selection) : placed), [page, placed, selection]);
  const canJoin = joined !== placed;
  const canSplit = selection.some((key) => (placed.find((region) => boxKey(region) === key)?.keys.length ?? 0) > 1);

  const handleJoin = useCallback(() => {
    // The joined box takes the place of the first of those it joins, so it is the one left selected.
    const first = placed.find((region) => selection.includes(boxKey(region)));
    write(joined, { selection: first ? [boxKey(first)] : NO_SELECTION });
  }, [write, joined, placed, selection]);

  const handleSplit = useCallback(
    () => page && write(selection.reduce((placed, key) => splitPlacedRegion(page, placed, key), placed)),
    [write, page, placed, selection],
  );

  const handleClear = useCallback(
    () => write(selection.reduce((placed, key) => setRegionContent(placed, key, ''), placed)),
    [write, placed, selection],
  );

  const restore = useCallback(
    (snapshot: Snapshot | undefined) => {
      if (snapshot) {
        setEditing(undefined);
        setValue(snapshot.value);
        setSelection(snapshot.selection);
      }
    },
    [setValue],
  );
  const handleUndo = useCallback(
    () => restore(history.undo({ value, selection })),
    [restore, history, value, selection],
  );
  const handleRedo = useCallback(
    () => restore(history.redo({ value, selection })),
    [restore, history, value, selection],
  );

  const handleEditing = useCallback((key: string | undefined) => {
    setEditing(key);
    if (key !== undefined) {
      setSelection([key]);
    }
  }, []);

  return (
    <SlideEditorProvider
      value={value}
      template={template}
      page={page}
      placed={placed}
      issues={issues}
      selection={selection}
      editing={editing}
      canJoin={canJoin}
      canSplit={canSplit}
      canUndo={history.canUndo}
      canRedo={history.canRedo}
      onSelect={setSelection}
      onEditing={handleEditing}
      onContentChange={handleContentChange}
      onJoin={handleJoin}
      onSplit={handleSplit}
      onClear={handleClear}
      onUndo={handleUndo}
      onRedo={handleRedo}
    >
      {children}
    </SlideEditorProvider>
  );
};

SlideEditorRoot.displayName = 'SlideEditor.Root';

//
// Toolbar
//

type SlideEditorToolbarProps = Util.ThemedClassName<{}>;

/** The edits a slide takes on its template: its regions joined and taken apart. The template has an editor of its own. */
const SlideEditorToolbar = ({ classNames }: SlideEditorToolbarProps) => {
  const { canJoin, canSplit, canUndo, canRedo, onJoin, onSplit, onUndo, onRedo } =
    useSlideEditorContext('SlideEditor.Toolbar');

  const menu = useMenuBuilder(
    () =>
      MenuBuilder.make()
        .action(
          'undo',
          {
            label: label('slide.undo.label'),
            icon: 'ph--arrow-counter-clockwise--regular',
            keyBinding: { macos: 'meta+z', windows: 'ctrl+z', linux: 'ctrl+z' },
            disabled: !canUndo,
            testId: 'slide-editor.undo',
          },
          onUndo,
        )
        .action(
          'redo',
          {
            label: label('slide.redo.label'),
            icon: 'ph--arrow-clockwise--regular',
            keyBinding: { macos: 'shift+meta+z', windows: 'shift+ctrl+z', linux: 'shift+ctrl+z' },
            disabled: !canRedo,
            testId: 'slide-editor.redo',
          },
          onRedo,
        )
        .separator('line')
        .action(
          'join',
          {
            label: label('slide.join.label'),
            icon: 'ph--arrows-in-line-horizontal--regular',
            disabled: !canJoin,
            testId: 'slide-editor.join',
          },
          onJoin,
        )
        .action(
          'split',
          {
            label: label('slide.split.label'),
            icon: 'ph--arrows-out-line-horizontal--regular',
            disabled: !canSplit,
            testId: 'slide-editor.split',
          },
          onSplit,
        )
        .build(),
    [canJoin, canSplit, canUndo, canRedo, onJoin, onSplit, onUndo, onRedo],
  );

  return <ActionToolbar {...menu} alwaysActive data-testid='slide-editor.toolbar' classNames={classNames} />;
};

SlideEditorToolbar.displayName = 'SlideEditor.Toolbar';

//
// Content
//

const REGION_SELECTOR = '[data-testid="slide-editor.region"]';

type SlideEditorContentProps = {};

/**
 * The slide as it is presented, by the component that presents it, with a frame over each box of its template. A
 * frame is all the editor adds, so nothing the slide draws stands anywhere it would not stand presented. Click a box
 * to select it and Shift-click to select more; Enter or a double click opens it for typing, and Escape closes it.
 */
const SlideEditorContent = Util.composable<HTMLDivElement, SlideEditorContentProps>((props, forwardedRef) => {
  const { value, template, page, placed, selection, editing, onSelect, onEditing, onClear, onUndo, onRedo } =
    useSlideEditorContext('SlideEditor.Content');
  // A layout's picture is the slide's `image:`, so its cell is not one a slide can type in.
  const frames = template ? placed : placed.filter((region) => boxKey(region) !== IMAGE_REGION);
  const contentRef = useRef<HTMLDivElement>(null);
  const setRef = useCallback(
    (element: HTMLDivElement | null) => {
      contentRef.current = element;
      if (typeof forwardedRef === 'function') {
        forwardedRef(element);
      } else if (forwardedRef) {
        forwardedRef.current = element;
      }
    },
    [forwardedRef],
  );

  // The box that was open takes the focus back when it closes, so the keys that follow still reach the editor.
  const wasEditing = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const closed = wasEditing.current;
    wasEditing.current = editing;
    if (closed !== undefined && editing === undefined) {
      const frames = [...(contentRef.current?.querySelectorAll<HTMLElement>(REGION_SELECTOR) ?? [])];
      frames.find((frame) => frame.dataset.box === closed)?.focus();
    }
  }, [editing]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const key = event.key.toLowerCase();
    if (editing !== undefined) {
      // The open box has the keyboard, and its own undo; only Escape is the editor's.
      if (key === 'escape') {
        event.preventDefault();
        onEditing(undefined);
      }
      return;
    }
    const modifier = (event.metaKey || event.ctrlKey) && !event.altKey;
    if (modifier && (key === 'z' || key === 'y')) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) {
        onRedo();
      } else {
        onUndo();
      }
      return;
    }
    if (key === 'escape') {
      onSelect(NO_SELECTION);
      return;
    }
    if (key === 'delete' || key === 'backspace') {
      event.preventDefault();
      onClear();
      return;
    }
    if (key === 'enter' && selection.length === 1) {
      event.preventDefault();
      onEditing(selection[0]);
    }
  };

  const { className, ...rest } = Util.composableProps<HTMLDivElement>(props, {
    classNames: 'flex size-full min-w-0 min-h-0 outline-none',
  });

  return (
    <div
      {...rest}
      role='grid'
      aria-multiselectable
      data-testid='slide-editor.content'
      className={className}
      onKeyDown={handleKeyDown}
      ref={setRef}
    >
      <SlideFrame>
        <MarkdownSlide content={value} template={template} hiddenRegion={editing} />
        {page && (
          <TemplateView.Root
            template={page}
            classNames='absolute top-0 left-0 size-full'
            data-testid='slide-editor.frames'
          >
            {frames.map((region) => (
              <RegionFrame key={boxKey(region)} region={region} page={page} />
            ))}
          </TemplateView.Root>
        )}
      </SlideFrame>
    </div>
  );
});

SlideEditorContent.displayName = 'SlideEditor.Content';

type RegionFrameProps = { region: PlacedRegion; page: Template };

/** The frame over one box of the page, in the canvas's pixels so that it stands exactly on the box it frames. */
const RegionFrame = ({ region, page }: RegionFrameProps) => {
  const { selection, editing, onSelect, onEditing, onContentChange } = useSlideEditorContext('SlideEditor.Region');
  const key = boxKey(region);
  const cell = page.cells.find((cell) => templateCellKey(cell) === key);
  const selected = selection.includes(key);
  const open = editing === key;

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (open) {
      return;
    }
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      onSelect(selected ? selection.filter((other) => other !== key) : [...selection, key]);
    } else {
      onSelect([key]);
    }
    // Typing in another box closes the one that was open.
    onEditing(undefined);
  };

  const { cols, rows } = TemplateView.useTemplateView('SlideEditor.Region');
  const { col, row, colSpan, rowSpan } = region.placement;

  return (
    <div
      role='gridcell'
      tabIndex={0}
      aria-selected={selected}
      data-testid='slide-editor.region'
      data-box={key}
      data-region={region.keys.join('+')}
      data-role={cell && templateCellRole(page, cell)}
      data-placement={`${col} ${row} ${colSpan} ${rowSpan}`}
      data-editing={open || undefined}
      className={mx(
        // Lines are in canvas pixels, which the frame scales down with the slide.
        'absolute flex flex-col min-w-0 min-h-0',
        'outline-[3px] -outline-offset-[3px] outline-dashed outline-neutral-500/50 focus-visible:outline-focus',
        selected && 'outline-[6px] -outline-offset-[6px] outline-solid outline-focus',
        !open && 'cursor-pointer',
      )}
      style={TemplateView.rectStyle(page, placementRect(cols, rows, region.placement))}
      onClick={handleClick}
      onDoubleClick={() => onEditing(key)}
      onFocus={(event) => {
        // Tabbing to a box selects it, as clicking does; a click sets the selection itself.
        if (event.target === event.currentTarget && !selected && event.currentTarget.matches(':focus-visible')) {
          onSelect([key]);
        }
      }}
    >
      {open && <RegionEditor content={region.content} onChange={(content) => onContentChange(key, content)} />}
    </div>
  );
};

export { SlideEditorContent as Content, SlideEditorRoot as Root, SlideEditorToolbar as Toolbar };

export type {
  SlideEditorContentProps as ContentProps,
  SlideEditorRootProps as RootProps,
  SlideEditorToolbarProps as ToolbarProps,
};
