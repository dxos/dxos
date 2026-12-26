//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Atom from 'effect/reactivity/Atom';
import React, {
  type KeyboardEvent,
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { createContext, useControllableState } from '@dxos/react-hooks';
import { Editor } from '@dxos/react-ui-editor';
import {
  GridEditor,
  GridView,
  type HistoryStep,
  gridCellKey,
  gridPlacementRect,
  useHistory,
} from '@dxos/react-ui-grid-layout';
import { ActionToolbar, MenuBuilder, useMenuActions } from '@dxos/react-ui-menu';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  DEFAULT_IMAGE_FIT,
  IMAGE_REGION,
  type ImageFit,
  type PlacedRegion,
  type PlacedRegions,
  type RegionImage,
  type RegionIssue,
  joinPlacedRegions,
  joinRegions,
  layoutRegions,
  layoutTemplate,
  parseSlide,
  parseSourceRange,
  placeRegions,
  regionImage,
  regionImageMarkdown,
  setRegionContent,
  splitPlacedRegion,
  splitRegions,
  toRegions,
  trimBlankLines,
} from '../../markdown/index.ts';
import { type Template, templateRegions } from '../../template/index.ts';
import { SlideFrame, type SlideFrameProps } from '../canvas.tsx';
import { MarkdownSlide, slideStyle } from '../MarkdownSlide/index.ts';
import { useSlideThemeStyle } from '../SlideTheme/index.ts';
import { RegionEditor } from './region-editor.tsx';

/** A box of the page is known by the first cell it covers, which stays the same when cells are joined to it. */
const boxKey = (region: Pick<PlacedRegion, 'keys'>): string => region.keys[0];

const NO_SELECTION: readonly string[] = [];

const NOTHING_PLACED: PlacedRegions = { placed: [], unplaced: [], issues: [] };

/** The slide and what was selected on it, so that undoing an edit also puts the selection back. */
type Snapshot = { value: string; selection: readonly string[] };

/** The picture of the one selected box, by the box's first cell; its address is empty until one is typed. */
type SelectedImage = RegionImage & { key: string };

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
  /** The picture being set: the selected box's, where it holds one or was asked for one. */
  image?: SelectedImage;
  /** Whether the selected box can be given a picture: it is the only one selected, and says nothing yet. */
  canPicture: boolean;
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
  /** Asks the selected box for a picture, which it has once an address is typed. */
  onPicture: () => void;
  /** Sets the picture of the box of `key`; with none, the box is emptied. */
  onImageChange: (key: string, image: RegionImage | undefined) => void;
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

  // Counts the times a box is opened, so what is typed in a box now is no part of the step typed in it before.
  const session = useRef(0);
  const handleContentChange = useCallback(
    // Everything typed while a box is open is one step to undo.
    (key: string, content: string) =>
      write(setRegionContent(placed, key, trimBlankLines(content)), {
        step: { key: `type:${key}:${session.current}` },
      }),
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

  // A box asked for a picture has none to read back until an address is typed, so what was asked is kept here.
  const [picturing, setPicturing] = useState<{ key: string; fit: ImageFit }>();
  const only =
    selection.length === 1 && editing === undefined
      ? placed.find((region) => boxKey(region) === selection[0])
      : undefined;
  const image = useMemo<SelectedImage | undefined>(() => {
    if (!only) {
      return undefined;
    }
    const key = boxKey(only);
    const pictured = regionImage(only.content);
    if (pictured) {
      return { key, ...pictured };
    }
    return picturing?.key === key && only.content.length === 0
      ? { key, src: '', alt: '', fit: picturing.fit }
      : undefined;
  }, [only, picturing]);
  const canPicture = only !== undefined && image === undefined && only.content.length === 0;

  const handlePicture = useCallback(() => {
    if (only) {
      setPicturing({ key: boxKey(only), fit: DEFAULT_IMAGE_FIT });
    }
  }, [only]);

  const handleImageChange = useCallback(
    (key: string, next: RegionImage | undefined) => {
      setPicturing(next ? { key, fit: next.fit } : undefined);
      // Everything typed into one picture's address is one step to undo; a change of fit is a step of its own.
      write(setRegionContent(placed, key, next ? regionImageMarkdown(next) : ''), {
        step: { key: `image:${key}:${next?.fit}` },
      });
    },
    [write, placed],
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

  const handleEditing = useCallback(
    (key: string | undefined) => {
      if (key !== undefined && key !== editing) {
        session.current += 1;
      }
      setEditing(key);
      if (key !== undefined) {
        setSelection([key]);
      }
    },
    [editing],
  );

  return (
    <SlideEditorProvider
      value={value}
      template={template}
      page={page}
      placed={placed}
      issues={issues}
      selection={selection}
      editing={editing}
      image={image}
      canPicture={canPicture}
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
      onPicture={handlePicture}
      onImageChange={handleImageChange}
      onUndo={handleUndo}
      onRedo={handleRedo}
    >
      {/* One editor context for the box being typed in and the toolbar, so the toolbar formats that box. */}
      <Editor.Root>{children}</Editor.Root>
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
  const { editing, canJoin, canSplit, canPicture, canUndo, canRedo, onJoin, onSplit, onPicture, onUndo, onRedo } =
    useSlideEditorContext('SlideEditor.Toolbar');

  const actions = useMemo(
    () =>
      Atom.make(() =>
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
          .separator('line')
          .action(
            'picture',
            {
              label: label('slide.image.label'),
              icon: 'ph--image--regular',
              disabled: !canPicture,
              testId: 'slide-editor.picture',
            },
            onPicture,
          )
          .build(),
      ),
    [canJoin, canSplit, canPicture, canUndo, canRedo, onJoin, onSplit, onPicture, onUndo, onRedo],
  );
  const menu = useMenuActions(actions);

  // While a box is typed in, its formatting leads the row and the slide's tools follow, so the row keeps its height.
  return editing !== undefined ? (
    <Editor.Toolbar
      customActions={actions}
      alwaysActive
      showImage={false}
      showHistory={false}
      showSearch={false}
      classNames={classNames}
    />
  ) : (
    <ActionToolbar {...menu} alwaysActive data-testid='slide-editor.toolbar' classNames={classNames} />
  );
};

SlideEditorToolbar.displayName = 'SlideEditor.Toolbar';

//
// Image
//

const FIT_ICONS: Record<ImageFit, string> = {
  cover: 'ph--arrows-out--regular',
  contain: 'ph--arrows-in--regular',
};

type SlideEditorImageProps = Util.ThemedClassName<{}>;

/**
 * The picture of the selected region: its address, how it fits the region's box, and a way to take it out. It draws
 * nothing unless one region is selected that holds a picture or was asked for one, so a host can leave it in place.
 */
const SlideEditorImage = ({ classNames }: SlideEditorImageProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { image, onImageChange } = useSlideEditorContext('SlideEditor.Image');
  if (!image) {
    return null;
  }

  const { key, ...picture } = image;
  const other = picture.fit === 'cover' ? 'contain' : 'cover';
  return (
    <div
      role='group'
      aria-label={t('slide.image.label')}
      data-testid='slide-editor.image'
      data-box={key}
      className={mx('flex items-center gap-1 min-w-0', classNames)}
    >
      <Input.Root
        autoFocus
        aria-label={t('slide.image-url.label')}
        placeholder={t('slide.image-url.placeholder')}
        data-testid='slide-editor.image-url'
        value={picture.src}
        onChange={(event) => onImageChange(key, { ...picture, src: event.target.value.trim() })}
      />
      <Button.Root
        icon={FIT_ICONS[other]}
        iconOnly
        variant='ghost'
        label={t(`slide.image-fit.${other}.label`)}
        data-testid='slide-editor.image-fit'
        data-fit={picture.fit}
        onClick={() => onImageChange(key, { ...picture, fit: other })}
      />
      <Button.Root
        icon='ph--x--regular'
        iconOnly
        variant='ghost'
        label={t('slide.image-clear.label')}
        data-testid='slide-editor.image-clear'
        onClick={() => onImageChange(key, undefined)}
      />
    </div>
  );
};

SlideEditorImage.displayName = 'SlideEditor.Image';

//
// Content
//

const REGION_SELECTOR = '[data-testid="slide-editor.region"]';

/** What the editor asks to be drawn under its frames: the slide as it stands, less the box being typed in. */
type SlideEditorSlide = { content: string; template?: Template; hiddenRegion?: string };

type SlideEditorContentProps = Pick<SlideFrameProps, 'inset' | 'scrim'> & {
  /** Leaves the room the page editor's rulers take, so the slide does not move when shown in turn with its page. */
  rulers?: boolean;
  /** Draws the slide the host's own way (its theme, its pictures, what it embeds); the plain slide where not given. */
  renderSlide?: (slide: SlideEditorSlide) => ReactNode;
  /** Called with the source of what was clicked, since a frame takes the click the slide under it would have had. */
  onSourceClick?: (range: [start: number, end: number]) => void;
};

/**
 * The slide as it is presented, by the component that presents it, with a frame over each box of its template. A
 * frame is all the editor adds, so nothing the slide draws stands anywhere it would not stand presented. Click a box
 * to select it and Shift-click to select more; Enter or a double click opens it for typing, and Escape closes it.
 */
const SlideEditorContent = Util.composable<HTMLDivElement, SlideEditorContentProps>(
  ({ renderSlide, onSourceClick, inset, scrim, rulers, ...props }, forwardedRef) => {
    const { value, template, page, placed, selection, editing, onSelect, onEditing, onClear, onUndo, onRedo } =
      useSlideEditorContext('SlideEditor.Content');
    const deckStyle = useSlideThemeStyle();
    // The frames stand beside the slide, not in it, so the slide's variables are set on them too: a region is typed in
    // the slide's own fonts and colors.
    const frameStyle = useMemo(() => slideStyle(deckStyle, parseSlide(value).frontmatter), [deckStyle, value]);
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

    // Only a box that Escape closes takes the focus back, since a pointer that closes one has put the focus elsewhere.
    const escaped = useRef<string | undefined>(undefined);
    useLayoutEffect(() => {
      const closed = escaped.current;
      escaped.current = undefined;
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
          escaped.current = editing;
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
        <SlideFrame inset={inset} insetClassNames={rulers ? GridEditor.PAGE_INSET : undefined} scrim={scrim}>
          {renderSlide ? (
            renderSlide({ content: value, template, hiddenRegion: editing })
          ) : (
            <MarkdownSlide content={value} template={template} hiddenRegion={editing} onSourceClick={onSourceClick} />
          )}
          {page && (
            <GridView.Root
              grid={page}
              classNames='absolute top-0 left-0 size-full'
              style={frameStyle}
              data-testid='slide-editor.frames'
            >
              {frames.map((region) => (
                <RegionFrame key={boxKey(region)} region={region} page={page} onSourceClick={onSourceClick} />
              ))}
            </GridView.Root>
          )}
        </SlideFrame>
      </div>
    );
  },
);

SlideEditorContent.displayName = 'SlideEditor.Content';

type RegionFrameProps = { region: PlacedRegion; page: Template } & Pick<SlideEditorContentProps, 'onSourceClick'>;

/** The frame over one box of the page, in the canvas's pixels so that it stands exactly on the box it frames. */
const RegionFrame = ({ region, page, onSourceClick }: RegionFrameProps) => {
  const { selection, editing, onSelect, onEditing, onContentChange } = useSlideEditorContext('SlideEditor.Region');
  const key = boxKey(region);
  const role = useMemo(() => templateRegions(page).find(({ cell }) => gridCellKey(cell) === key)?.role, [page, key]);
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
    // The frame stands over the slide, so what was clicked is looked for under the pointer.
    const clicked = document
      .elementsFromPoint(event.clientX, event.clientY)
      .find((element) => element.hasAttribute('data-source'));
    const range = parseSourceRange(clicked?.getAttribute('data-source'));
    if (range) {
      onSourceClick?.(range);
    }
  };

  // A box of a grid in a cell stands where that grid's lines put it on the page.
  const rect = useMemo(() => gridPlacementRect(page, region.path, region.placement), [page, region]);
  const { col, row, colSpan, rowSpan } = region.placement;

  return (
    <div
      role='gridcell'
      tabIndex={0}
      aria-selected={selected}
      data-testid='slide-editor.region'
      data-box={key}
      data-region={region.keys.join('+')}
      data-role={role}
      data-grid={region.path.join('/') || undefined}
      data-placement={`${col} ${row} ${colSpan} ${rowSpan}`}
      data-editing={open || undefined}
      className={mx(
        // Lines are in canvas pixels, which the frame scales down with the slide.
        'absolute flex flex-col min-w-0 min-h-0',
        'outline-[3px] -outline-offset-[3px] outline-dashed outline-neutral-500/50 focus-visible:outline-focus',
        selected && 'outline-[6px] -outline-offset-[6px] outline-solid outline-focus',
        !open && 'cursor-pointer',
      )}
      style={rect && GridView.rectStyle(page, rect)}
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

export {
  SlideEditorContent as Content,
  SlideEditorImage as Image,
  SlideEditorRoot as Root,
  SlideEditorToolbar as Toolbar,
};

export type {
  SlideEditorContentProps as ContentProps,
  SlideEditorImageProps as ImageProps,
  SlideEditorRootProps as RootProps,
  SlideEditorSlide as Slide,
  SlideEditorToolbarProps as ToolbarProps,
};
