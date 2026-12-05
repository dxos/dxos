//
// Copyright 2026 DXOS.org
//

import type { Element, ElementContent, Properties, Root } from 'hast';
import { type Components, toJsxRuntime } from 'hast-util-to-jsx-runtime';
import React, {
  type ComponentType,
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useMemo,
} from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';

import { type GridPath, GridView, type SizedGrid, gridAt, gridCellKey, sameGridPath } from '@dxos/react-ui-grid-layout';
import { SyntaxHighlighter, type SyntaxHighlighterProps, renderRows } from '@dxos/react-ui-syntax-highlighter';
import * as Icon from '@dxos/react-ui/Icon';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import {
  CELL_ROLES,
  DEFAULT_REGION,
  IMAGE_REGION,
  type ImageFit,
  LAYOUT_SLOTS,
  SLIDE_COLORS,
  type SlideFrontmatter,
  type SlotName,
  SURFACE_ROLES,
  type SurfaceRole,
  isImageFit,
  layoutRegions,
  layoutTemplate,
  layRegions,
  leadingRegionKey,
  parseSlide,
  parseSourceRange,
  parseTracks,
} from '../../markdown/index.ts';
import * as SlideFooter from '../../SlideFooter.ts';
import * as SlideTheme from '../../SlideTheme.ts';
import { type Template, TEMPLATE_REM_SIZE, templateRegions } from '../../template/index.ts';
import { useSlideScrim } from '../scrim.ts';
import { SlideCurrentNo, SlideFooterProvider, SlidesTotal, useSlideFooter } from '../SlideDeck/index.ts';
import {
  type SlideThemeStyle,
  slideThemeClasses,
  useSlideColorScheme,
  useSlideThemeStyle,
} from '../SlideTheme/index.ts';
import { useAutosize } from './autosize.ts';
import { SlideBackground, imageStyle } from './SlideBackground.tsx';
import { fitImage, theme } from './theme.ts';

const NO_PATH: GridPath = [];

type GridRootProps = { 'classNames'?: string; 'data-layout'?: string };

export type SlideSurfaceRole = SurfaceRole;

/** The outline of the region the editor's cursor is in, in canvas pixels; only layouts with more than one draw it. */
const ACTIVE_SLOT = 'outline-dashed outline-4 outline-offset-[16px] outline-focus';

export type MarkdownSlideProps = Util.ThemedClassName<{
  /** One slide's markdown, optionally starting with a `---` frontmatter block. */
  content: string;
  /** Click step; elements with a later step stay laid out but invisible (default: all revealed). */
  step?: number;
  /** Renders an embedded `<Surface>`; without it a labelled placeholder is shown. */
  renderSurface?: (props: { uri: string; role: SlideSurfaceRole }) => ReactNode;
  /** Slot to outline, e.g. the one holding the editor's cursor. */
  activeSlot?: SlotName;
  /** Called with the `[start, end]` source offsets of the clicked element. */
  onSourceClick?: (range: [start: number, end: number]) => void;
  /** The slide's own image (a generated artifact's URL), placed as frontmatter `image:` would be, over it. */
  image?: string;
  /**
   * The page the slide is laid out on: each of its cells holds what the slide says under the marker that names it,
   * in place of the slide's `layout:`.
   */
  template?: Template;
  /** A box of the template, by its first cell, that an editor is drawing in the slide's place: it keeps its room and shows nothing. */
  hiddenRegion?: string;
}>;

/**
 * Renders one slide of the Slidev markdown subset on the 2560×1440 canvas (wrap it in `SlideFrame` to scale).
 */
export const MarkdownSlide = ({
  classNames,
  content,
  step,
  renderSurface,
  activeSlot,
  onSourceClick,
  image,
  template,
  hiddenRegion,
}: MarkdownSlideProps) => {
  const parsed = useMemo(() => parseSlide(content), [content]);
  const frontmatter = useMemo(
    () => (image ? { ...parsed.frontmatter, image } : parsed.frontmatter),
    [parsed.frontmatter, image],
  );

  // A slide is laid out on a page: the one it is given, or the one its layout is. `none` lays nothing out.
  const laidOut = useMemo(
    () => template ?? layoutTemplate(parsed.layout, parsed.frontmatter.bleed),
    [template, parsed.layout, parsed.frontmatter.bleed],
  );
  const ownLayout = template === undefined;

  // A box of the page is drawn from the template alone, so what it holds can never move another.
  const boxes = useMemo(() => {
    if (!laidOut) {
      return undefined;
    }
    const current = step ?? Number.POSITIVE_INFINITY;
    const regions = ownLayout ? layoutRegions(laidOut, parsed.regions) : parsed.regions;
    const { boxes, unplaced } = layRegions(laidOut, regions);
    const leading = leadingRegionKey(laidOut);
    const leaves = new Map(templateRegions(laidOut).map((region) => [gridCellKey(region.cell), region]));
    // What names no cell of the page is drawn after the leading cell's own, so a slide never hides what it says.
    const unnamed = unplaced.map(({ content }) => content);
    // A page with no cells has no leading cell, so what is said on it is drawn in one box that covers the page.
    const whole = {
      col: 0,
      row: 0,
      colSpan: Math.max(laidOut.cols.length, 1),
      rowSpan: Math.max(laidOut.rows.length, 1),
    };
    const laid =
      leading === undefined
        ? [{ keys: [DEFAULT_REGION], path: NO_PATH, placement: whole, parts: unnamed }]
        : boxes.map((box) => (box.keys.includes(leading) ? { ...box, parts: [...box.parts, ...unnamed] } : box));
    return laid.map(({ keys, path, placement, parts }) => {
      const written: Root = { type: 'root', children: parts.flatMap((part) => part.children) };
      const picture = regionPicture(written);
      const root = picture?.root ?? written;
      const leaf = leaves.get(keys[0]);
      return {
        key: keys.join('+'),
        hidden: keys[0] === hiddenRegion,
        path,
        placement,
        cell: leaf?.cell,
        role: leaf?.role,
        fit: picture?.fit,
        // An empty box is null so that a layout can tell content from nothing.
        content: hasContent(root)
          ? toJsxRuntime(prepareRoot(root, current), { Fragment, jsx, jsxs, components })
          : null,
      };
    });
  }, [laidOut, ownLayout, parsed, step, hiddenRegion]);

  const unlaid = useMemo(
    () =>
      laidOut || !hasContent(parsed.slots.default)
        ? null
        : toJsxRuntime(prepareRoot(parsed.slots.default, step ?? Number.POSITIVE_INFINITY), {
            Fragment,
            jsx,
            jsxs,
            components,
          }),
    [laidOut, parsed, step],
  );

  const deckStyle = useSlideThemeStyle();
  const themeStyle = useMemo(() => slideStyle(deckStyle, parsed.frontmatter), [deckStyle, parsed.frontmatter]);
  // Layouts without a `left` slot render `::left::` content inside the first region.
  const outlinedSlot = activeSlot === 'left' && !LAYOUT_SLOTS[parsed.layout]?.includes('left') ? 'default' : activeSlot;

  const handleClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const element = event.target instanceof Element ? event.target.closest('[data-source]') : null;
      // A slide embedded in this one has its own source offsets, which do not index this slide's markdown; nor do
      // the footer's, which index the deck's footer text.
      if (element?.closest('[data-slide]') !== event.currentTarget || element.closest('[data-slide-footer]')) {
        return;
      }
      const range = parseSourceRange(element.getAttribute('data-source'));
      if (range) {
        onSourceClick?.(range);
      }
    },
    [onSourceClick],
  );

  const autosize = parsed.frontmatter.autosize === true;
  const slideRef = useAutosize(autosize, boxes, themeStyle);

  // The scrim is painted by the canvas around this slide, which the slide's own variables never reach.
  useSlideScrim(parsed.frontmatter.scrim);

  // One grid of the page: the boxes a slide fills, and each cell that holds a grid drawn as that grid in turn.
  const drawGrid = (grid: SizedGrid, path: GridPath, props: GridRootProps): ReactNode => (
    <GridView.Root grid={grid} {...props}>
      {/* The picture is painted by `SlideBackground`; a scrim keeps any content on top of it readable. */}
      {path.length === 0 && ownLayout && parsed.layout === 'image' && boxes?.some((box) => box.content !== null) && (
        <div data-scrim aria-hidden className='dx-cover pointer-events-none bg-scrim-surface' />
      )}
      {grid.cells.map((cell) => {
        const inner = cell.grid && gridAt(grid, [cell.id]);
        return (
          inner && (
            <GridView.Cell key={cell.id} placement={cell} classNames={cell.classNames} data-grid={cell.id}>
              {drawGrid(inner, [...path, cell.id], { classNames: 'size-full' })}
            </GridView.Cell>
          )
        );
      })}
      {boxes
        ?.filter((box) => sameGridPath(box.path, path))
        .map(({ key, hidden, placement, cell, role, fit, content }) => {
          const pictured = key === IMAGE_REGION;
          // A layout's picture cell is the picture's alone; on a page the slide is given, it is also a region to fill.
          const region = ownLayout && pictured ? undefined : { key, role, fit, content };
          return (
            <GridView.Cell
              key={key}
              placement={placement}
              align={cell?.align}
              justify={cell?.justify}
              classNames={mx(
                'gap-8',
                cell?.classNames,
                fitImage,
                // The picture is the cell's own ground, which stays while an editor draws what the cell says.
                hidden && (pictured ? '[&>*]:invisible' : 'invisible'),
                ownLayout && key === outlinedSlot && ACTIVE_SLOT,
              )}
              style={
                pictured
                  ? imageStyle(frontmatter.image, frontmatter.backgroundPosition, frontmatter.backgroundFit)
                  : undefined
              }
              data-image={pictured || undefined}
              data-region={region?.key}
              data-slot={ownLayout ? region?.key : undefined}
              data-active={(ownLayout && key === outlinedSlot) || undefined}
              data-role={region?.role}
              data-fit={region?.fit}
            >
              {region?.content}
            </GridView.Cell>
          );
        })}
    </GridView.Root>
  );

  return (
    <div
      ref={slideRef}
      data-slide
      data-autosize={autosize || undefined}
      className={mx(
        'relative size-full overflow-hidden',
        slideThemeClasses,
        theme.root,
        autosize && theme.autosize,
        parsed.frontmatter.class,
        onSourceClick && 'cursor-text',
        classNames,
      )}
      style={themeStyle}
      onClick={onSourceClick ? handleClick : undefined}
    >
      <SlideBackground frontmatter={frontmatter} layout={parsed.layout} />
      <div className='relative size-full'>
        {/* The footer is this slide's: a slide embedded in it is part of its content, and draws none of its own. */}
        <SlideFooterProvider>
          <RenderSurfaceContext.Provider value={renderSurface}>
            {laidOut && boxes ? (
              drawGrid(laidOut, NO_PATH, {
                'classNames': 'size-full',
                'data-layout': ownLayout ? parsed.layout : 'template',
              })
            ) : (
              <div data-layout={parsed.layout} className='relative size-full'>
                <div data-slot='default' className='contents'>
                  {unlaid}
                </div>
              </div>
            )}
          </RenderSurfaceContext.Provider>
        </SlideFooterProvider>
      </div>
      {SlideFooter.shownOn({ footer: parsed.frontmatter.footer, layout: parsed.layout }) && <SlideFooterLayer />}
    </div>
  );
};

export type MarkdownSlideFragmentProps = Util.ThemedClassName<{
  /** Part of one slide's markdown, with no frontmatter. */
  content: string;
}>;

/**
 * Part of a slide's markdown drawn as the slide draws it, in canvas pixels, with no layout, background or footer
 * around it: whatever draws it gives it the theme and the scale.
 */
export const MarkdownSlideFragment = ({ classNames, content }: MarkdownSlideFragmentProps) => {
  const nodes = useMemo(() => {
    const root = parseSlide(content).slots.default;
    return hasContent(root)
      ? toJsxRuntime(prepareRoot(root, Number.POSITIVE_INFINITY), { Fragment, jsx, jsxs, components })
      : null;
  }, [content]);
  return (
    <div data-slide-fragment className={mx(theme.root, classNames)}>
      {nodes}
    </div>
  );
};

/**
 * The footer of the deck the slide is drawn in, over the slide's bottom padding; nothing where the deck sets none.
 * Drawn by a markdown slide for itself, and by whatever else draws a slide on the canvas (a linked object's).
 */
export const SlideFooterLayer = () => {
  const settings = useSlideFooter();
  const parts = useMemo(
    () => SlideFooter.PARTS.map((part) => ({ part, content: renderInline(settings?.[part]) })),
    [settings],
  );
  if (SlideFooter.isEmpty(settings)) {
    return null;
  }
  return (
    <footer data-slide-footer className={theme.footer.root}>
      {parts.map(({ part, content }) => (
        <div key={part} data-part={part} className={theme.footer[part]}>
          {content}
        </div>
      ))}
    </footer>
  );
};

/**
 * The deck's theme with this slide's own color overrides applied, as inline `--slide-*` variables; what stands over
 * the slide rather than in it, such as its region editor, takes them to be set in the slide's type.
 */
export const slideStyle = (style: SlideThemeStyle, frontmatter: SlideFrontmatter): SlideThemeStyle => {
  const overrides = SLIDE_COLORS.filter((color) => frontmatter[color] !== undefined);
  if (overrides.length === 0) {
    return style;
  }
  const overridden = overrides.reduce<SlideThemeStyle>(
    (style, color) => ({ ...style, [`--slide-${VARIABLES[color]}`]: frontmatter[color]! }),
    style,
  );
  // The slide's accent is its own, so a `tone="accent"` under it returns here rather than to the deck's.
  return frontmatter.accent ? { ...overridden, '--slide-theme-accent': frontmatter.accent } : overridden;
};

/** The `--slide-*` variable each overridable color writes to. */
const VARIABLES: Record<(typeof SLIDE_COLORS)[number], string> = {
  accent: 'accent',
  foreground: 'fg',
  code: 'code',
  separator: 'separator',
};

/** A tone repaints the accent the variant's classes already read, so one attribute recolors the whole block. */
const TONE_COLORS: Record<SlideTheme.Tone, string> = {
  accent: 'var(--slide-theme-accent)',
  info: 'var(--color-info-text)',
  success: 'var(--color-success-text)',
  warning: 'var(--color-warning-text)',
  error: 'var(--color-error-text)',
  neutral: 'var(--color-neutral-text)',
};

//
// Components for the elements `prepareRoot` emits beyond HTML.
//

type SlideCodeProps = { 'language'?: string; 'meta'?: string; 'source'?: string; 'data-source'?: string };

// `className` and `data-step` carry click-step visibility from `prepareElement`.
type SlideSurfaceProps = { 'uri'?: string; 'role'?: string; 'className'?: string; 'data-step'?: string };

// `className` carries the classes the card's variant gives its icon.
type SlideIconProps = { icon?: string; className?: string };

// A written grid's track lists, where it sizes its tracks one by one; a count is laid down by the theme's classes.
type SlideGridProps = PropsWithChildren<{ 'data-cols'?: string; 'data-rows'?: string }>;

type SlideComponents = Partial<Components> & {
  [tag: `slide-${string}`]:
    | ComponentType<SlideCodeProps>
    | ComponentType<SlideGridProps>
    | ComponentType<SlideSurfaceProps>
    | ComponentType<SlideIconProps>
    | ComponentType;
};

const isSurfaceRole = (role: string | undefined): role is SlideSurfaceRole =>
  SURFACE_ROLES.some((value) => value === role);

// Read through context so the component map stays constant and an inline `renderSurface` never remounts surfaces.
const RenderSurfaceContext = createContext<MarkdownSlideProps['renderSurface']>(undefined);

const SlideSurface = ({ uri = '', role, className, 'data-step': dataStep }: SlideSurfaceProps) => {
  const renderSurface = useContext(RenderSurfaceContext);
  const surfaceRole: SlideSurfaceRole = isSurfaceRole(role) ? role : 'slide';
  return (
    // `data-embed`, not the theme's `data-surface` (a surface tone), which would paint the embed with a surface fill.
    <div data-embed={uri} data-role={surfaceRole} data-step={dataStep} className={mx('flex dx-grow', className)}>
      {renderSurface?.({ uri, role: surfaceRole }) ?? (
        <div className='flex grow items-center justify-center p-8 border-4 border-dashed border-separator text-[32px]'>
          {`${surfaceRole}: ${uri}`}
        </div>
      )}
    </div>
  );
};

/** A `<Grid>` written in a slide: the same view a template's grid is drawn by, with the tracks the markup states. */
const SlideGrid = ({ children, ...props }: SlideGridProps) => {
  const { 'data-cols': cols, 'data-rows': rows } = props;
  const grid = useMemo(() => {
    const [colTracks, rowTracks] = [cols ? parseTracks(cols) : undefined, rows ? parseTracks(rows) : undefined];
    return colTracks || rowTracks ? { cols: colTracks ?? [], rows: rowTracks ?? [], cells: [] } : undefined;
  }, [cols, rows]);
  return (
    <GridView.Root {...props} grid={grid} rem={TEMPLATE_REM_SIZE}>
      {children}
    </GridView.Root>
  );
};

/** A `<Cell>` of a written grid, which takes the next free track or the tracks its span asks for. */
const SlideCell = ({ children, ...props }: PropsWithChildren) => <GridView.Cell {...props}>{children}</GridView.Cell>;

/** A card's icon: decorative, since the title beside it already names the card. */
const SlideIcon = ({ icon = '', className }: SlideIconProps) => <Icon.Icon icon={icon} classNames={className} />;

type Renderer = NonNullable<SyntaxHighlighterProps['renderer']>;

// The library only numbers lines for `lineProps` when line numbers are shown, so rows are marked by index instead.
const lineHighlightRenderer =
  (lines: Set<number>): Renderer =>
  (props) =>
    renderRows({
      ...props,
      rows: props.rows.map((row, index) => ({
        ...row,
        properties: {
          ...row.properties,
          className: [
            ...(row.properties?.className ?? []),
            ...(lines.has(index + 1) ? theme.line.highlighted : theme.line.dimmed).split(' '),
          ],
        },
      })),
    });

const CodeBlock = ({ language, meta, source = '', 'data-source': dataSource }: SlideCodeProps) => {
  const themeMode = useSlideColorScheme();
  const renderer = useMemo(() => {
    const lines = parseLineHighlights(meta, source.replace(/\n$/, '').split('\n').length);
    return lines && lineHighlightRenderer(lines);
  }, [meta, source]);
  const lineNumbers = parseLineNumbers(meta);
  return (
    <div data-source={dataSource} className='contents'>
      <SyntaxHighlighter
        language={language}
        themeMode={themeMode}
        scroll={false}
        classNames={mx(theme.nodes.pre, theme.nodes.code)}
        PreTag='pre'
        renderer={renderer}
        // Numbers are drawn per row, which needs the source split into rows.
        showLineNumbers={lineNumbers}
        wrapLines={renderer !== undefined || lineNumbers}
      >
        {source.replace(/\n$/, '')}
      </SyntaxHighlighter>
    </div>
  );
};

const components: SlideComponents = {
  'slide-code': CodeBlock,
  'slide-surface': SlideSurface,
  'slide-grid': SlideGrid,
  'slide-cell': SlideCell,
  'slide-icon': SlideIcon,
  'slide-current-no': SlideCurrentNo,
  'slide-total': SlidesTotal,
};

// Bounds a range like `{1-100000000}` so a fence cannot allocate an enormous set.
const MAX_HIGHLIGHT_LINE = 10_000;

/**
 * Lines named by a fence's `{2,4-5}` meta; for click-stepped `{1|2-3}` only the first step applies.
 * Ranges are clamped to `lineCount`; returns undefined when every line is shown plainly.
 */
export const parseLineHighlights = (
  meta: string | undefined,
  lineCount = MAX_HIGHLIGHT_LINE,
): Set<number> | undefined => {
  const last = Math.min(lineCount, MAX_HIGHLIGHT_LINE);
  // The first `{…}` that is not an option block such as `{lines:true}`.
  const ranges = meta && /\{([^}:]*)\}/.exec(meta)?.[1].split('|')[0].trim();
  if (!ranges || ranges === '*' || ranges === 'all') {
    return undefined;
  }
  const lines = new Set<number>();
  for (const range of ranges.split(',')) {
    const [start, end = start] = range.split('-').map((value) => Number(value.trim()));
    if (Number.isInteger(start) && Number.isInteger(end)) {
      for (let line = Math.max(start, 1); line <= Math.min(end, last); line++) {
        lines.add(line);
      }
    }
  }
  return lines.size > 0 ? lines : undefined;
};

/** Whether a fence's meta turns on line numbers, as Slidev's `{lines:true}` option does. */
export const parseLineNumbers = (meta: string | undefined): boolean =>
  meta !== undefined && /\{[^}]*\blines\s*:\s*true\b[^}]*\}/.test(meta);

//
// hast preparation: click visibility, theme classes and custom elements.
//

const CLICK_TAGS = new Set(['slide-click', 'slide-clicks', 'slide-after']);

const BLOCK_TAGS = new Set([
  'blockquote',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'li',
  'ol',
  'p',
  'pre',
  'table',
  'ul',
  'slide-click',
  'slide-clicks',
  'slide-after',
  'slide-surface',
  'slide-box',
  'slide-grid',
  'slide-cell',
  'slide-card',
  'slide-body',
]);

const NODE_CLASSES: Record<string, string> = theme.nodes;

/** The element a `<List>`/`<Table>` variant lands on, and the kind of block it belongs to. */
const VARIANT_BLOCKS: Record<string, string> = {
  'ul': 'list',
  'ol': 'list',
  'table': 'table',
  'slide-box': 'box',
  'slide-grid': 'grid',
  'slide-cell': 'cell',
  'slide-card': 'card',
};

/**
 * The key a styled block's descendants take their classes under. A part is named by its tag, so a variant styles any
 * tag it holds by writing that tag's name; these are the aliases, where the key is not the tag: both list tags share
 * one part, and each custom element is named without its prefix.
 */
const VARIANT_PARTS: Record<string, string> = {
  'ul': 'list',
  'ol': 'list',
  'slide-box': 'box',
  'slide-grid': 'grid',
  'slide-cell': 'cell',
  'slide-card': 'card',
  'slide-icon': 'icon',
  'slide-body': 'body',
};

const variantPart = (tagName: string): string => VARIANT_PARTS[tagName] ?? tagName;

/**
 * The track counts a layout tag carries, and the custom property each becomes. A grid states the tracks it lays down
 * (`cols`/`rows`); its children state the tracks they cover (`colSpan`/`rowSpan`), named as the table attributes are.
 */
const TRACK_PROPERTIES: Record<string, Record<string, string>> = {
  'slide-grid': { cols: '--slide-grid-cols', rows: '--slide-grid-rows' },
  'slide-cell': { colSpan: '--slide-col-span', rowSpan: '--slide-row-span' },
  'slide-card': { colSpan: '--slide-col-span', rowSpan: '--slide-row-span' },
};

/** The track lists a written grid states, and the `data-*` each is handed to its view as. */
const TRACK_LISTS: Record<string, string> = { colTracks: 'dataCols', rowTracks: 'dataRows' };

/** The attributes a layout tag's classes read as `data-*`. */
const PLACEMENT_PROPERTIES: Record<string, Record<string, string>> = {
  'slide-grid': { align: 'dataAlign' },
  'slide-cell': { align: 'dataAlign', fit: 'dataFit', cellRole: 'dataRole' },
};

/** The headings a card takes as its title. */
const TITLE_TAGS = new Set(['h1', 'h2', 'h3']);

/**
 * An icon card's children as a header over a body: the icon and the title are the header, which the card's variant
 * lays out as a row, and everything else is the body under it. The two are the card's only children, so the cards of
 * a grid row can share one header track and start their bodies level. A card with no title still shows its icon.
 */
const withIconHeader = (children: ElementContent[], icon: string): ElementContent[] => {
  const glyph: Element = { type: 'element', tagName: 'slide-icon', properties: { icon }, children: [] };
  const index = children.findIndex((child) => child.type === 'element' && TITLE_TAGS.has(child.tagName));
  const title = index < 0 ? [] : [children[index]];
  const rest = index < 0 ? children : [...children.slice(0, index), ...children.slice(index + 1)];
  const header: Element = { type: 'element', tagName: 'header', properties: {}, children: [glyph, ...title] };
  const body: Element = { type: 'element', tagName: 'slide-body', properties: {}, children: rest };
  return [header, body];
};

const isBlank = (node: ElementContent): boolean => node.type === 'text' && node.value.trim().length === 0;

/**
 * A grid's children, with each click tag written straight inside the grid replaced by what it holds: a card revealed
 * on a click must stay the grid's own child to take a track and its share of the row's header. A `<v-click>` or
 * `<v-after>` passes its step to the elements it held; one holding bare text stays a box, as text carries no step.
 */
const withoutClickBoxes = (children: ElementContent[]): ElementContent[] =>
  children.flatMap((child) => {
    if (
      child.type !== 'element' ||
      !CLICK_TAGS.has(child.tagName) ||
      !child.children.every((inner) => inner.type === 'element' || isBlank(inner))
    ) {
      return [child];
    }
    const step = child.properties.step ?? undefined;
    return withoutClickBoxes(child.children).map((inner) =>
      inner.type === 'element' && step !== undefined && (inner.properties.step ?? undefined) === undefined
        ? { ...inner, properties: { ...inner.properties, step } }
        : inner,
    );
  });

/** A variant in force: the kind of block that set it and the name it carries. */
type ActiveVariant = { kind: string; name: string };

const classList = (value: Properties[string]): string[] =>
  Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.split(/\s+/) : [];

const textOf = (node: ElementContent): string =>
  node.type === 'text' ? node.value : node.type === 'element' ? node.children.map(textOf).join('') : '';

const hasContent = (root: Root): boolean =>
  root.children.some((child) => child.type !== 'text' || child.value.trim().length > 0);

/**
 * One line of slide markdown as inline content, for a part of the footer: a part is a phrase, so the paragraph
 * markdown puts around it is dropped and what it holds is drawn in the part's own type.
 */
const renderInline = (markdown: string | undefined): ReactNode => {
  if (!markdown?.trim()) {
    return null;
  }
  const root = parseSlide(markdown).slots.default;
  const blocks = root.children.filter((child) => child.type !== 'text' || child.value.trim().length > 0);
  const [only] = blocks;
  const children = blocks.length === 1 && only.type === 'element' && only.tagName === 'p' ? only.children : blocks;
  return toJsxRuntime(prepareRoot({ type: 'root', children }, Number.POSITIVE_INFINITY), {
    Fragment,
    jsx,
    jsxs,
    components,
  });
};

/** What a node holds that is drawn: its elements and its text, but for the white space between blocks. */
const drawnChildren = (children: readonly ElementContent[] | Root['children']) =>
  children.filter((child) => child.type === 'element' || (child.type === 'text' && child.value.trim().length > 0));

/**
 * The picture a region gives its box to: one image is all the region holds, and its title says how it fits. The
 * title is the region's, not the picture's, so it is not drawn as one.
 */
const regionPicture = (root: Root): { fit: ImageFit; root: Root } | undefined => {
  const [paragraph, ...others] = drawnChildren(root.children);
  if (others.length > 0 || paragraph?.type !== 'element' || paragraph.tagName !== 'p') {
    return undefined;
  }
  const [image, ...beside] = drawnChildren(paragraph.children);
  if (beside.length > 0 || image?.type !== 'element' || image.tagName !== 'img') {
    return undefined;
  }
  const { title, ...properties } = image.properties;
  if (!isImageFit(title)) {
    return undefined;
  }
  return {
    fit: title,
    root: { type: 'root', children: [{ ...paragraph, children: [{ ...image, properties }] }] },
  };
};

const prepareRoot = (root: Root, step: number): Root => ({
  ...root,
  children: root.children.map((child) => (child.type === 'element' ? prepareElement(child, step, false) : child)),
});

/** `variant` is the style of the `<List>`/`<Table>` this element sits in, which its parts take their classes from. */
const prepareElement = (element: Element, step: number, inPre: boolean, variant?: ActiveVariant): Element => {
  const properties: Properties = { ...element.properties };
  const ownStep = properties.step ?? undefined;
  delete properties.step;
  const withStep = (props: Properties): Properties =>
    ownStep === undefined ? props : stepProperties(props, ownStep, step);

  const [code] = element.children;
  if (element.tagName === 'pre' && element.children.length === 1 && code.type === 'element') {
    const block = codeElement(code, element.properties.dataSource);
    return ownStep === undefined
      ? block
      : { type: 'element', tagName: 'div', properties: withStep({}), children: [block] };
  }

  let tagName = element.tagName;
  if (CLICK_TAGS.has(tagName)) {
    delete properties.depth;
    delete properties.every;
    properties.dataClick = tagName;
    tagName = element.children.some((child) => child.type === 'element' && BLOCK_TAGS.has(child.tagName))
      ? 'div'
      : 'span';
  } else if (tagName === 'slide-box' || tagName === 'slide-body') {
    tagName = 'div';
  } else if (tagName === 'slide-grid') {
    // A written grid keeps its tag, which is drawn by the view every grid is drawn by; its track lists go with it.
    for (const [attribute, property] of Object.entries(TRACK_LISTS)) {
      if (typeof properties[attribute] === 'string') {
        properties[property] = properties[attribute];
      }
      delete properties[attribute];
    }
  } else if (tagName === 'slide-card') {
    // An article: a card is a titled, self-contained piece, which is what the element means.
    tagName = 'article';
  } else if (tagName === 'slide-surface') {
    // `ref` is reserved by React, so the object URI travels under another name.
    properties.uri = properties.ref;
    delete properties.ref;
  } else if (tagName === 'a') {
    // A sanitized link has an empty href, which a new tab would resolve to the app itself.
    if (typeof properties.href === 'string' && properties.href.length > 0) {
      properties.target = '_blank';
      properties.rel = ['noopener', 'noreferrer'];
    } else {
      delete properties.href;
    }
  }

  // A style tag restyles the whole block, so neither it nor the parts inside it take the plain markdown classes.
  const block = VARIANT_BLOCKS[element.tagName];
  const name = block ? asVariant(properties.variant) : undefined;
  delete properties.variant;
  // A nested list or table with no variant of its own starts clean rather than inheriting the one around it, unless
  // a block of another kind around it sets that part itself, as a card sets its own bullets.
  const part = variantPart(element.tagName);
  const inherited = variant && variant.kind !== block && theme.variants[variant.kind]?.[variant.name]?.[part];
  const activeVariant: ActiveVariant | undefined = block
    ? name
      ? { kind: block, name }
      : inherited
        ? variant
        : undefined
    : variant;
  const variantClass = activeVariant && theme.variants[activeVariant.kind]?.[activeVariant.name]?.[part];
  if (block && variantClass) {
    properties.dataVariant = name;
  }

  // The item a list marks as the one in hand; its own `data-active` is what the variant styles.
  const activeItem = block ? Number(properties.active) : NaN;
  delete properties.active;

  // A tone rebinds `--slide-accent` for this element and everything under it, so the variant's own classes follow it.
  const tone = block ? asVariant(properties.tone) : undefined;
  delete properties.tone;
  const declarations: string[] = [];
  if (SlideTheme.isTone(tone)) {
    properties.dataTone = tone;
    declarations.push(`--slide-accent: ${TONE_COLORS[tone]}`);
  }
  // The tracks a grid lays down, or the tracks its child covers; the theme's classes read them, so the markdown
  // supplies a count and never CSS of its own. Only a layout tag carries them, so no other tag loses an attribute.
  for (const [attribute, property] of Object.entries(TRACK_PROPERTIES[element.tagName] ?? {})) {
    const count = Number(properties[attribute]);
    delete properties[attribute];
    if (Number.isInteger(count) && count >= 1) {
      declarations.push(`${property}: ${count}`);
    }
  }
  const role = element.tagName === 'slide-cell' ? CELL_ROLES.find((role) => role === properties.cellRole) : undefined;
  if (role) {
    declarations.push(`--slide-cell-text: ${theme.cellText[role]}px`);
  }
  if (declarations.length > 0) {
    properties.style = declarations.join('; ');
  }

  // Where a grid stands in the space left to it, or a cell sets its text and its image, which their classes read.
  for (const [attribute, property] of Object.entries(PLACEMENT_PROPERTIES[element.tagName] ?? {})) {
    const value = asVariant(properties[attribute]);
    delete properties[attribute];
    if (value) {
      properties[property] = value;
    }
  }

  // A card's icon joins its title; the card says it has one, so its variant can set the bullets under it.
  const icon = element.tagName === 'slide-card' ? asVariant(properties.icon) : undefined;
  if (element.tagName === 'slide-card') {
    delete properties.icon;
  }
  if (icon) {
    properties.dataIcon = icon;
  }
  const children = icon
    ? withIconHeader(element.children, icon)
    : element.tagName === 'slide-grid'
      ? withoutClickBoxes(element.children)
      : element.children;

  const themed = tagName === 'code' && !inPre ? theme.nodes.inlineCode : (variantClass ?? NODE_CLASSES[tagName]);
  if (themed) {
    properties.className = [themed, ...classList(properties.className)];
  }

  return {
    ...element,
    tagName,
    properties: withStep(properties),
    children: markActive(
      children.map((child) =>
        child.type === 'element' ? prepareElement(child, step, inPre || tagName === 'pre', activeVariant) : child,
      ),
      activeItem,
    ),
  };
};

/** Marks the `item`-th list item (1-based), which a variant styles as the one in hand. */
const markActive = (children: ElementContent[], item: number): ElementContent[] => {
  if (!Number.isInteger(item)) {
    return children;
  }
  let index = 0;
  return children.map((child) => {
    if (child.type !== 'element' || child.tagName !== 'li') {
      return child;
    }
    index += 1;
    return index === item ? { ...child, properties: { ...child.properties, dataActive: '' } } : child;
  });
};

const asVariant = (value: Properties[string]): string | undefined => (typeof value === 'string' ? value : undefined);

const stepProperties = (properties: Properties, ownStep: Properties[string], step: number): Properties => {
  const hidden = Number(ownStep) > step;
  return {
    ...properties,
    dataStep: String(ownStep),
    className: hidden ? [...classList(properties.className), 'invisible'] : properties.className,
  };
};

// Fenced code becomes one element carrying its source, so the highlighter receives plain text.
const codeElement = (code: Element, dataSource: Properties[string]): Element => {
  const language = classList(code.properties.className)
    .find((name) => name.startsWith('language-'))
    ?.slice('language-'.length);
  return {
    type: 'element',
    tagName: 'slide-code',
    properties: {
      language,
      meta: code.data?.meta ?? undefined,
      source: code.children.map(textOf).join(''),
      dataSource,
    },
    children: [],
  };
};
