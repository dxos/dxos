//
// Copyright 2026 DXOS.org
//

import type { Properties } from 'hast';
import type { Data, Html, Paragraph, Parent, Root, RootContent, Text } from 'mdast';

import { EID } from '@dxos/keys';

import * as SlideTheme from '../SlideTheme.ts';
import { type SlideIssue } from './frontmatter.ts';
import { MAX_TRACKS, formatTracks, parseTracks } from './grid.ts';
import { REGION_NAMES } from './split.ts';

/** Content regions of a slide, selected by `::name::` markers. */
export const SLOTS = ['default', 'left', 'middle', 'right', 'bottom-left', 'bottom-right'] as const;

export type SlotName = (typeof SLOTS)[number];

/** Named list styles a `<List>` may request; the first is the plain markdown list. */
export const LIST_VARIANTS = ['default', 'cards', 'steps', 'outline', 'flow'] as const;

export type ListVariant = (typeof LIST_VARIANTS)[number];

/** Named box styles a `<Box>` may request; the first is an undecorated container. */
export const BOX_VARIANTS = [
  'default',
  'card',
  'outline',
  'hero',
  'brand',
  'fill',
  'lockup',
  'spread',
  'title',
  'caption',
] as const;

export type BoxVariant = (typeof BOX_VARIANTS)[number];

/** Named card styles a `<Card>` may request; the first is a filled surface, as the brand's own cards are. */
export const CARD_VARIANTS = ['default', 'outline', 'plain'] as const;

export type CardVariant = (typeof CARD_VARIANTS)[number];

/**
 * Named grid styles a `<Grid>` may request; the first is the bare grid, and `flow` draws an arrow in each gap between
 * the children of a row, for a progression.
 */
export const GRID_VARIANTS = ['default', 'flow'] as const;

export type GridVariant = (typeof GRID_VARIANTS)[number];

/**
 * Where a `<Grid>` stands in the space left to it; the first fills that space, and each of the others takes the
 * height of what the grid holds and places it at the start, the middle or the end.
 */
export const GRID_ALIGNMENTS = ['stretch', 'start', 'center', 'end'] as const;

export type GridAlignment = (typeof GRID_ALIGNMENTS)[number];

/** Where `<Cell align>` sets a cell's text across its width, as a table cell's `align` does; the first is the default. */
export const CELL_ALIGNMENTS = ['start', 'center', 'end'] as const;

export type CellAlignment = (typeof CELL_ALIGNMENTS)[number];

/**
 * What `<Cell role>` says a cell is for, which sets the size its text is drawn at: a slide's title, its content, or
 * the line at its foot. The first is what a cell is when it says nothing.
 */
export const CELL_ROLES = ['body', 'header', 'footer'] as const;

export type CellRole = (typeof CELL_ROLES)[number];

/**
 * How `<Cell fit>` sizes an image to its cell: `cover` fills the cell and crops what falls outside, `contain` shows
 * the whole image inside it. A cell that states neither draws the image no larger than it is.
 */
export const IMAGE_FITS = ['cover', 'contain'] as const;

export type ImageFit = (typeof IMAGE_FITS)[number];

/** The icon set a bare `<Card icon>` name belongs to, and the weight it is drawn at. */
const ICON_SET = 'ph';
const ICON_WEIGHT = 'regular';

/** A glyph's bare name, as Phosphor writes it: `brain`, `shield-check`. */
const ICON_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A whole icon symbol (`set--name--weight`), as the icon registry resolves one. */
const ICON_SYMBOL = /^[a-z0-9]+--[a-z0-9]+(?:-[a-z0-9]+)*--[a-z]+$/;

/**
 * The icon symbol a `<Card icon>` value names, or `undefined` when it names none: a bare Phosphor name (`brain`) is
 * the regular glyph, and a whole symbol (`ph--brain--duotone`) is taken as written. Only the form is checked, since
 * the host's icon registry is what knows which glyphs exist.
 */
export const iconSymbol = (value: string): string | undefined => {
  if (ICON_NAME.test(value)) {
    return `${ICON_SET}--${value}--${ICON_WEIGHT}`;
  }
  return ICON_SYMBOL.test(value) ? value : undefined;
};

/** Named table styles a `<Table>` may request; the first is the plain markdown table. */
export const TABLE_VARIANTS = ['default', 'rows', 'cards', 'outline'] as const;

export type TableVariant = (typeof TABLE_VARIANTS)[number];

/** Roles a `<Surface>` may request; the first is the default. */
export const SURFACE_ROLES = ['slide', 'section', 'card'] as const;

export type SurfaceRole = (typeof SURFACE_ROLES)[number];

/** An allowlisted Slidev/DXOS tag, converted to a hast element by `remark-rehype` via `data.hName`. */
export interface SlideElement extends Parent {
  type: 'slideElement';
  data: Data & { hName: string; hProperties: Properties };
}

/** Results of `remarkSlidev`, attached to the root's `data.slidev`. */
export type SlidevData = {
  /** Raw YAML of the slide's frontmatter block, without delimiters. */
  frontmatter?: string;
  notes?: string;
  clicks: number;
  issues: SlideIssue[];
  slots: Record<SlotName, Root>;
  /** The same content by the cells its markers name, for a slide on a template; the first has no keys. */
  regions: SlideRegionRoot[];
};

/** What a slide says under one marker, which may name several cells; with no keys, what it says before the first. */
export type SlideRegionRoot = {
  keys: readonly string[];
  content: Root;
  /** Where its marker starts in the text that was parsed; none for what is said before the first. */
  marker?: number;
};

declare module 'mdast' {
  interface RootContentMap {
    slideElement: SlideElement;
  }
  interface BlockContentMap {
    slideElement: SlideElement;
  }
  interface PhrasingContentMap {
    slideElement: SlideElement;
  }
  interface RootData {
    slidev?: SlidevData;
  }
}

const CONTAINER_TAGS = {
  'v-click': 'slide-click',
  'v-clicks': 'slide-clicks',
  'v-after': 'slide-after',
  // A style tag leaves no element of its own; it names a style for the block it wraps (see `STYLE_TAGS`).
  'list': '',
  'table': '',
  // `<Box>` is the one style tag with an element of its own: it wraps whatever it holds.
  'box': 'slide-box',
  // Layout tags, each an element of its own: a grid of tracks, a cell spanning them, and a card to fill one.
  'grid': 'slide-grid',
  'cell': 'slide-cell',
  'card': 'slide-card',
} as const;

type ContainerTag = keyof typeof CONTAINER_TAGS;

/** The tags that style the block they wrap: the mdast node each one looks for, and the variants it takes. */
const STYLE_TAGS = {
  list: { node: 'list', variants: LIST_VARIANTS as readonly string[] },
  table: { node: 'table', variants: TABLE_VARIANTS as readonly string[] },
} as const;

type StyleTag = keyof typeof STYLE_TAGS;

const isStyleTag = (tag: ContainerTag): tag is StyleTag => Object.hasOwn(STYLE_TAGS, tag);

/**
 * The tone a style tag asks for, or none when it asks for no tone: an untoned block inherits the tone of the block
 * around it, while `tone="accent"` is a request to return to the slide's own accent. An unknown name falls back.
 */
const toneName = (tag: ContainerTag, value: string | undefined, issues: SlideIssue[]): SlideTheme.Tone | undefined => {
  if (value === undefined || SlideTheme.isTone(value)) {
    return value;
  }
  issues.push({
    kind: 'html',
    message: `Invalid ${tagLabel(tag)} tone "${value}"; using "${SlideTheme.TONES[0]}".`,
  });
  return SlideTheme.TONES[0];
};

/** The symbol of the icon a tag asks for, or none when it asks for none or for one that is not an icon's name. */
const iconName = (tag: ContainerTag, value: string | undefined, issues: SlideIssue[]): string | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const symbol = iconSymbol(value);
  if (symbol === undefined) {
    issues.push({ kind: 'html', message: `Invalid ${tagLabel(tag)} icon "${value}"; ignored.` });
  }
  return symbol;
};

/** A tag's name as it is written, for an issue message. */
const tagLabel = (tag: ContainerTag): string => `<${tag[0].toUpperCase()}${tag.slice(1)}>`;

/** The requested variant, or the first (plain) one when it is not a name this tag knows. */
const variantName = (
  tag: ContainerTag,
  value: string | undefined,
  variants: readonly string[],
  issues: SlideIssue[],
): string => {
  const variant = value ?? variants[0];
  if (variants.includes(variant)) {
    return variant;
  }
  issues.push({
    kind: 'html',
    message: `Invalid ${tagLabel(tag)} variant "${variant}"; using "${variants[0]}".`,
  });
  return variants[0];
};

// Parents whose children are inline, so escaped HTML stays a bare text node instead of a paragraph.
const PHRASING_PARENTS = new Set([
  'paragraph',
  'heading',
  'emphasis',
  'strong',
  'delete',
  'link',
  'linkReference',
  'tableCell',
]);

const COMMENT = /^<!--((?:(?!-->)[\s\S])*)-->$/;
const TAG = /<!--[\s\S]*?-->|<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ATTRIBUTE = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const URL_SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'echo']);
const DATA_IMAGE = /^data:image\//i;

type Token =
  | { kind: 'open'; tag: ContainerTag; attributes: Record<string, string>; raw: string }
  | { kind: 'close'; tag: ContainerTag; raw: string }
  | { kind: 'node'; node: RootContent };

const isContainerTag = (name: string): name is ContainerTag => Object.hasOwn(CONTAINER_TAGS, name);

/** Tags the renderer draws with nothing inside them: a line break, an embedded object, and the deck's counters. */
const BR_TAG = 'br';
const SURFACE_TAG = 'surface';

/**
 * The deck's counters, under Slidev's names: the number of the slide they are drawn on, and how many slides the deck
 * presents. Each is the element the renderer draws it with.
 */
const COUNTER_TAGS = {
  slidecurrentno: 'slide-current-no',
  slidestotal: 'slide-total',
} as const;

type CounterTag = keyof typeof COUNTER_TAGS;

const isCounterTag = (name: string): name is CounterTag => Object.hasOwn(COUNTER_TAGS, name);

/** How a tag is written, which decides whether the renderer draws it at all. */
export type SlideTagForm = {
  /** A closing tag, `</Box>`. */
  closing: boolean;
  /** A tag that closes itself, `<Box />`. */
  selfClosing: boolean;
};

/** What the renderer makes of a tag it draws. */
export type SlideTag =
  | { kind: 'container'; tag: ContainerTag }
  | { kind: 'br' }
  | { kind: 'surface' }
  | { kind: 'counter'; tag: CounterTag };

/**
 * What the renderer draws for a tag, or `undefined` for one it leaves as literal text — the single rule for which
 * tags the slide dialect allows, shared with the editor's highlighting so the two cannot disagree. A container tag
 * may open or close but never close itself, since it styles what it wraps; `<br>`, `<Surface>` and the counters only
 * ever open.
 * The name is matched case-insensitively, as a browser matches an HTML tag.
 */
export const slideTag = (name: string, { closing, selfClosing }: SlideTagForm): SlideTag | undefined => {
  const lower = name.toLowerCase();
  if (isContainerTag(lower)) {
    return selfClosing ? undefined : { kind: 'container', tag: lower };
  }
  if (closing) {
    return undefined;
  }
  if (lower === BR_TAG) {
    return { kind: 'br' };
  }
  if (lower === SURFACE_TAG) {
    return { kind: 'surface' };
  }
  if (isCounterTag(lower)) {
    return { kind: 'counter', tag: lower };
  }
  return undefined;
};

export const isSlotName = (name: string): name is SlotName => SLOTS.some((slot) => slot === name);

const isSurfaceRole = (role: string): role is SurfaceRole => SURFACE_ROLES.some((value) => value === role);

const isSlideElement = (node: RootContent): node is SlideElement => node.type === 'slideElement';

const parseAttributes = (source: string): Record<string, string> => {
  const attributes: Record<string, string> = {};
  for (const match of source.matchAll(ATTRIBUTE)) {
    attributes[match[1]] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attributes;
};

/**
 * True for relative/fragment URLs and allowlisted schemes; `data:image/*` and `blob:` only where it is an image source
 * (an object URL is minted by this origin, e.g. for a stored file, and an image cannot run script).
 */
export const isSafeUrl = (url: string, image: boolean): boolean => {
  // Browsers ignore control characters and spaces when reading a scheme, so `java\tscript:` must not slip past.
  const normalized = [...url].filter((char) => char.charCodeAt(0) > 0x20 && char.charCodeAt(0) !== 0x7f).join('');
  const scheme = URL_SCHEME.exec(normalized)?.[1];
  if (scheme === undefined) {
    return true;
  }
  return (
    SAFE_SCHEMES.has(scheme.toLowerCase()) ||
    (image && (DATA_IMAGE.test(normalized) || scheme.toLowerCase() === 'blob'))
  );
};

const sanitizeUrl = (node: RootContent, issues: SlideIssue[]) => {
  if (
    (node.type === 'link' || node.type === 'definition' || node.type === 'image') &&
    !isSafeUrl(node.url, node.type === 'image')
  ) {
    issues.push({ kind: 'html', message: `Unsafe URL removed: ${node.url}` });
    node.url = '';
  }
};

const slideElement = (hName: string, hProperties: Properties, children: RootContent[] = []): SlideElement => ({
  type: 'slideElement',
  children,
  data: { hName, hProperties },
});

const setStep = (node: RootContent, step: number) => {
  node.data = { ...node.data, hProperties: { ...node.data?.hProperties, step: String(step) } };
};

/**
 * Transforms the HTML, slot markers, notes and frontmatter of one slide's mdast; the `data.slidev` it attaches is
 * read by `parseSlide` and is the plugin's only output. Raw HTML outside the allowlist becomes text so it is shown,
 * never executed.
 */
export const remarkSlidev = () => (tree: Root) => {
  tree.data = { ...tree.data, slidev: transformSlide(tree) };
};

const transformSlide = (tree: Root): SlidevData => {
  const issues: SlideIssue[] = [];

  const [first] = tree.children;
  const frontmatter = first?.type === 'yaml' ? first.value : undefined;
  const children = first?.type === 'yaml' ? tree.children.slice(1) : [...tree.children];

  let notes: string | undefined;
  const last = children.at(-1);
  const comment = last?.type === 'html' ? COMMENT.exec(last.value.trim()) : null;
  if (comment) {
    notes = comment[1].trim();
    children.pop();
  }

  const body: Root = { type: 'root', children };
  transformChildren(body, issues);
  const clicks = assignSteps(body.children, 0);

  const slots: Record<SlotName, Root> = {
    'default': { type: 'root', children: [] },
    'left': { type: 'root', children: [] },
    'middle': { type: 'root', children: [] },
    'right': { type: 'root', children: [] },
    'bottom-left': { type: 'root', children: [] },
    'bottom-right': { type: 'root', children: [] },
  };
  let slot: SlotName = 'default';
  const regions: SlideRegionRoot[] = [{ keys: [], content: { type: 'root', children: [] } }];
  for (const node of body.children) {
    const keys = regionMarker(node);
    const name = keys?.length === 1 && isSlotName(keys[0]) ? keys[0] : undefined;
    if (name) {
      slot = name;
    } else {
      // A marker no layout knows is text to a layout, and a region to a template.
      slots[slot].children.push(node);
    }
    if (keys) {
      regions.push({ keys, content: { type: 'root', children: [] }, marker: node.position?.start.offset });
    } else {
      regions[regions.length - 1].content.children.push(node);
    }
  }

  return { frontmatter, notes, clicks, issues, slots, regions };
};

const regionMarker = (node: RootContent): string[] | undefined => {
  if (node.type !== 'paragraph' || node.children.length !== 1 || node.children[0].type !== 'text') {
    return undefined;
  }
  const text = node.children[0].value.trim();
  const names = text.startsWith('::') && text.endsWith('::') ? REGION_NAMES.exec(text.slice(2, -2))?.[1] : undefined;
  return names === undefined ? undefined : [...new Set(names.split('+'))];
};

const OBJECT_URI = /^(echo|eid):/i;

/**
 * `![label](echo:///<id>)` embeds the object like `<Surface ref>`; an image alone in its paragraph replaces the
 * paragraph, so the surface can fill its slot.
 */
const objectEmbed = (node: RootContent): SlideElement | undefined => {
  if (node.type === 'image' && OBJECT_URI.test(node.url)) {
    return slideElement('slide-surface', { ref: node.url, role: SURFACE_ROLES[0] });
  }
  if (node.type === 'paragraph') {
    const content = node.children.filter((child) => child.type !== 'text' || child.value.trim().length > 0);
    return content.length === 1 ? objectEmbed(content[0]) : undefined;
  }
  return undefined;
};

/** Rewrites raw HTML in `parent` (bottom-up) into allowlisted elements or escaped text. */
const transformChildren = (parent: Parent, issues: SlideIssue[]) => {
  parent.children = parent.children.map((child) => objectEmbed(child) ?? child);
  for (const child of parent.children) {
    sanitizeUrl(child, issues);
    if ('children' in child) {
      transformChildren(child, issues);
    }
  }

  const phrasing = PHRASING_PARENTS.has(parent.type);
  const escaped = (value: string): RootContent => {
    const text: Text = { type: 'text', value };
    const paragraph: Paragraph = { type: 'paragraph', children: [text] };
    return phrasing ? text : paragraph;
  };

  const tokens = parent.children.flatMap((child) =>
    child.type === 'html' ? tokenize(child, phrasing, escaped, issues) : [{ kind: 'node' as const, node: child }],
  );
  if (tokens.length === parent.children.length && tokens.every((token) => token.kind === 'node')) {
    parent.children = tokens.map((token) => token.node);
    return;
  }

  type Frame = { open?: Extract<Token, { kind: 'open' }>; children: RootContent[] };
  const stack: Frame[] = [{ children: [] }];
  const top = () => stack[stack.length - 1];
  for (const token of tokens) {
    switch (token.kind) {
      case 'node': {
        top().children.push(token.node);
        break;
      }
      case 'open': {
        stack.push({ open: token, children: [] });
        break;
      }
      case 'close': {
        const frame = top();
        if (frame.open?.tag === token.tag) {
          stack.pop();
          top().children.push(...containerNodes(frame.open, frame.children, issues));
        } else {
          issues.push({ kind: 'html', message: `Unmatched closing tag: ${token.raw}` });
          top().children.push(escaped(token.raw));
        }
        break;
      }
    }
  }

  while (stack.length > 1) {
    const frame = stack.pop();
    if (frame?.open) {
      issues.push({ kind: 'html', message: `Unclosed tag: ${frame.open.raw}` });
      top().children.push(escaped(frame.open.raw), ...frame.children);
    }
  }

  parent.children = stack[0].children;
};

const tokenize = (
  node: Html,
  phrasing: boolean,
  escaped: (value: string) => RootContent,
  issues: SlideIssue[],
): Token[] => {
  const tokens: Token[] = [];
  let pending = '';
  let disallowed = false;
  const flush = () => {
    if (phrasing ? pending.length > 0 : pending.trim().length > 0) {
      tokens.push({ kind: 'node', node: escaped(phrasing ? pending : pending.trim()) });
    }
    pending = '';
  };

  let index = 0;
  for (const match of node.value.matchAll(TAG)) {
    pending += node.value.slice(index, match.index);
    index = match.index + match[0].length;
    const [raw, closing, rawName, attributes] = match;
    if (rawName === undefined) {
      // Comments render nothing in a browser either.
      continue;
    }

    const tag = slideTag(rawName, {
      closing: Boolean(closing),
      selfClosing: attributes?.trimEnd().endsWith('/') ?? false,
    });
    if (tag === undefined) {
      disallowed = true;
      pending += raw;
      continue;
    }

    flush();
    switch (tag.kind) {
      case 'container': {
        tokens.push(
          closing
            ? { kind: 'close', tag: tag.tag, raw }
            : { kind: 'open', tag: tag.tag, attributes: parseAttributes(attributes ?? ''), raw },
        );
        break;
      }
      case 'br': {
        tokens.push({ kind: 'node', node: slideElement('br', {}) });
        break;
      }
      case 'surface': {
        tokens.push({ kind: 'node', node: surfaceElement(parseAttributes(attributes ?? ''), issues) });
        break;
      }
      case 'counter': {
        tokens.push({ kind: 'node', node: slideElement(COUNTER_TAGS[tag.tag], {}) });
        break;
      }
    }
  }
  pending += node.value.slice(index);
  flush();

  if (disallowed) {
    issues.push({ kind: 'html', message: `Raw HTML is not rendered: ${node.value}` });
  }
  return tokens;
};

const surfaceElement = (attributes: Record<string, string>, issues: SlideIssue[]): SlideElement => {
  const ref = attributes.ref;
  if (!ref) {
    issues.push({ kind: 'html', message: '<Surface> requires a ref attribute.' });
  } else if (EID.tryParse(ref) === undefined) {
    issues.push({ kind: 'html', message: `<Surface> has an invalid object reference: ${ref}` });
  }
  const requested = attributes.role ?? SURFACE_ROLES[0];
  if (!isSurfaceRole(requested)) {
    issues.push({ kind: 'html', message: `Invalid <Surface> role "${requested}"; using "${SURFACE_ROLES[0]}".` });
  }
  const role: SurfaceRole = isSurfaceRole(requested) ? requested : SURFACE_ROLES[0];
  return slideElement('slide-surface', { ref: ref ?? '', role });
};

const positiveInteger = (value: string | undefined, name: string, issues: SlideIssue[]): number => {
  if (value === undefined) {
    return 1;
  }
  const number = Number(value);
  if (Number.isInteger(number) && number >= 1) {
    return number;
  }
  issues.push({ kind: 'html', message: `Invalid <v-clicks> ${name} "${value}"; using 1.` });
  return 1;
};

/**
 * `<List>` and `<Table>` style the block they wrap and contribute no element, so a styled list is still a `<ul>` and
 * a styled table still a `<table>`; the variant travels on the node for the renderer to turn into classes.
 */
/** The 1-based item a list marks as the one in hand (`<List active="3">`), or none. */
const activeItem = (tag: ContainerTag, value: string | undefined, issues: SlideIssue[]): number | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const item = Number(value);
  if (Number.isInteger(item) && item >= 1) {
    return item;
  }
  issues.push({ kind: 'html', message: `Invalid ${tagLabel(tag)} active "${value}"; ignored.` });
  return undefined;
};

const styleBlocks = (
  tag: StyleTag,
  children: RootContent[],
  attributes: Record<string, string>,
  issues: SlideIssue[],
): RootContent[] => {
  const { node, variants } = STYLE_TAGS[tag];
  const variant = variantName(tag, attributes.variant, variants, issues);
  const tone = toneName(tag, attributes.tone, issues);
  const active = activeItem(tag, attributes.active, issues);
  const blocks = children.filter((child) => child.type === node);
  if (blocks.length === 0) {
    issues.push({ kind: 'html', message: `${tagLabel(tag)} has no ${node} to style.` });
  }
  for (const block of blocks) {
    block.data = {
      ...block.data,
      hProperties: { ...block.data?.hProperties, variant, ...(tone && { tone }), ...(active && { active }) },
    };
  }
  return children;
};

/**
 * A count of grid tracks: how many a `<Grid>` lays down, or how many a cell spans. Bounded by {@link MAX_TRACKS}, and
 * absent when the tag does not ask for one, so the theme's own default applies.
 */
const trackCount = (
  tag: ContainerTag,
  name: string,
  value: string | undefined,
  issues: SlideIssue[],
): number | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const count = Number(value);
  if (Number.isInteger(count) && count >= 1 && count <= MAX_TRACKS) {
    return count;
  }
  issues.push({
    kind: 'html',
    message: `Invalid ${tagLabel(tag)} ${name} "${value}"; 1 to ${MAX_TRACKS} expected, ignored.`,
  });
  return undefined;
};

const isGridAlignment = (value: string): value is GridAlignment => GRID_ALIGNMENTS.some((align) => align === value);

/** The alignment a `<Grid>` asks for, or none when it asks for the default, which fills the space it is given. */
const gridAlignment = (
  tag: ContainerTag,
  value: string | undefined,
  issues: SlideIssue[],
): GridAlignment | undefined => {
  if (value === undefined || value === GRID_ALIGNMENTS[0]) {
    return undefined;
  }
  if (isGridAlignment(value)) {
    return value;
  }
  issues.push({
    kind: 'html',
    message: `Invalid ${tagLabel(tag)} align "${value}"; using "${GRID_ALIGNMENTS[0]}".`,
  });
  return undefined;
};

/** A value that sizes tracks one by one, as against a count of even ones. */
const TRACK_LIST = /fr|rem|px|auto/;

/**
 * The tracks an axis of a `<Grid>` lays down: a count of even tracks, which the theme's classes lay down, or a list
 * sizing each (`2fr 1fr`, `8rem auto`), which the grid states itself.
 */
const gridTracks = (
  tag: ContainerTag,
  name: string,
  value: string | undefined,
  issues: SlideIssue[],
): { count?: number; tracks?: string } => {
  if (value === undefined || !TRACK_LIST.test(value)) {
    const count = trackCount(tag, name, value, issues);
    return count ? { count } : {};
  }
  const tracks = parseTracks(value);
  if (!tracks) {
    issues.push({
      kind: 'html',
      message: `Invalid ${tagLabel(tag)} ${name} "${value}"; up to ${MAX_TRACKS} sizes in fr, rem or px, or auto, expected, ignored.`,
    });
    return {};
  }
  const written = formatTracks(tracks);
  return written === String(tracks.length) ? { count: tracks.length } : { tracks: written };
};

/** The tracks a `<Grid>` lays down, and where it stands in the space left to it. */
const gridProperties = (tag: ContainerTag, attributes: Record<string, string>, issues: SlideIssue[]): Properties => {
  const cols = gridTracks(tag, 'cols', attributes.cols, issues);
  const rows = gridTracks(tag, 'rows', attributes.rows, issues);
  const align = gridAlignment(tag, attributes.align, issues);
  return {
    ...(cols.count && { cols: cols.count }),
    ...(rows.count && { rows: rows.count }),
    ...(cols.tracks && { colTracks: cols.tracks }),
    ...(rows.tracks && { rowTracks: rows.tracks }),
    ...(align && { align }),
  };
};

/** One of `values` a tag asks for by `name`, or none when it asks for none or for something else. */
const oneOf = <T extends string>(
  tag: ContainerTag,
  name: string,
  value: string | undefined,
  values: readonly T[],
  issues: SlideIssue[],
): T | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const found = values.find((candidate) => candidate === value);
  if (found === undefined) {
    issues.push({
      kind: 'html',
      message: `Invalid ${tagLabel(tag)} ${name} "${value}"; ${values.join(', ')} expected, ignored.`,
    });
  }
  return found;
};

/** What a `<Cell>` is for, where it sets its text across its width, and how an image fills it. */
const cellProperties = (tag: ContainerTag, attributes: Record<string, string>, issues: SlideIssue[]): Properties => {
  const align = oneOf(tag, 'align', attributes.align, CELL_ALIGNMENTS, issues);
  const fit = oneOf(tag, 'fit', attributes.fit, IMAGE_FITS, issues);
  // Named apart from the ARIA attribute, which the role of a cell is not.
  const cellRole = oneOf(tag, 'role', attributes.role, CELL_ROLES, issues);
  // Text starts at the cell's edge unless it says otherwise, so the default is not carried.
  return {
    ...(align && align !== CELL_ALIGNMENTS[0] && { align }),
    ...(fit && { fit }),
    ...(cellRole && { cellRole }),
  };
};

/**
 * The tracks a grid's child covers, as `colSpan`/`rowSpan` — named as the table attributes and CSS's
 * `grid-column: span n` are, so a count of tracks laid down never reads the same as a count of tracks covered.
 */
const spanProperties = (tag: ContainerTag, attributes: Record<string, string>, issues: SlideIssue[]): Properties => {
  const colSpan = trackCount(tag, 'colSpan', attributes.colSpan, issues);
  const rowSpan = trackCount(tag, 'rowSpan', attributes.rowSpan, issues);
  return { ...(colSpan && { colSpan }), ...(rowSpan && { rowSpan }) };
};

const containerNodes = (
  open: Extract<Token, { kind: 'open' }>,
  children: RootContent[],
  issues: SlideIssue[],
): RootContent[] => {
  if (open.tag === 'grid') {
    const variant = variantName(open.tag, open.attributes.variant, GRID_VARIANTS, issues);
    const tracks = gridProperties(open.tag, open.attributes, issues);
    return [slideElement(CONTAINER_TAGS[open.tag], { variant, ...tracks }, children)];
  }
  if (open.tag === 'cell') {
    // A cell takes no named style, but carries the only one it has so the renderer finds its classes where every
    // other tag's live.
    const tracks = spanProperties(open.tag, open.attributes, issues);
    const placement = cellProperties(open.tag, open.attributes, issues);
    return [slideElement(CONTAINER_TAGS[open.tag], { variant: 'default', ...tracks, ...placement }, children)];
  }
  if (open.tag === 'box' || open.tag === 'card') {
    const variants = open.tag === 'box' ? BOX_VARIANTS : CARD_VARIANTS;
    const variant = variantName(open.tag, open.attributes.variant, variants, issues);
    const tone = toneName(open.tag, open.attributes.tone, issues);
    // A card is a grid child as often as not, so it takes a span of its own rather than needing a `<Cell>` around it.
    const tracks = open.tag === 'card' ? spanProperties(open.tag, open.attributes, issues) : {};
    const icon = open.tag === 'card' ? iconName(open.tag, open.attributes.icon, issues) : undefined;
    return [
      slideElement(
        CONTAINER_TAGS[open.tag],
        { variant, ...(tone && { tone }), ...(icon && { icon }), ...tracks },
        children,
      ),
    ];
  }
  if (isStyleTag(open.tag)) {
    return styleBlocks(open.tag, children, open.attributes, issues);
  }
  const hName = CONTAINER_TAGS[open.tag];
  if (open.tag !== 'v-clicks') {
    return [slideElement(hName, {}, children)];
  }
  const depth = positiveInteger(open.attributes.depth, 'depth', issues);
  const every = positiveInteger(open.attributes.every, 'every', issues);
  return [slideElement(hName, { depth, every }, children)];
};

/** Nodes revealed one by one by `<v-clicks>`: list items down to `depth`, otherwise each child. */
const clickTargets = (children: RootContent[], depth: number, level = 1): RootContent[] =>
  children.flatMap((child) => {
    if (child.type !== 'list') {
      return level === 1 ? [child] : [];
    }
    return child.children.flatMap((item) => [
      item,
      ...(level < depth
        ? clickTargets(
            item.children.filter((node) => node.type === 'list'),
            depth,
            level + 1,
          )
        : []),
    ]);
  });

/** Assigns click steps in document order; returns the last step used. */
const assignSteps = (children: RootContent[], start: number): number => {
  let counter = start;
  for (const node of children) {
    if (isSlideElement(node)) {
      switch (node.data.hName) {
        case 'slide-click': {
          counter += 1;
          node.data.hProperties.step = String(counter);
          break;
        }
        case 'slide-after': {
          node.data.hProperties.step = String(counter);
          break;
        }
        case 'slide-clicks': {
          // Text carries no properties into hast, so inline targets are wrapped to hold their step.
          node.children = node.children.map((child) =>
            child.type === 'text' || child.type === 'break' ? slideElement('span', {}, [child]) : child,
          );
          const { depth, every } = node.data.hProperties;
          const targets = clickTargets(node.children, typeof depth === 'number' ? depth : 1);
          const group = typeof every === 'number' ? every : 1;
          targets.forEach((target, index) => setStep(target, counter + 1 + Math.floor(index / group)));
          counter += Math.ceil(targets.length / group);
          break;
        }
      }
    }
    if ('children' in node) {
      counter = assignSteps(node.children, counter);
    }
  }
  return counter;
};
