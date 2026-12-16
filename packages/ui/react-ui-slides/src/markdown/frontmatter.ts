//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import * as Yaml from 'yaml';

import * as SlideTheme from '../SlideTheme.ts';

/** Layout names supported by the Slidev subset. */
export const LAYOUTS = [
  'default',
  'cover',
  'center',
  'section',
  'intro',
  'end',
  'fact',
  'statement',
  'quote',
  'two-cols',
  'two-cols-header',
  'three-cols',
  'two-by-two',
  'image',
  'image-left',
  'image-right',
  'full',
  'none',
] as const;

export type LayoutName = (typeof LAYOUTS)[number];

/** True for a layout name. */
export const isLayout = (value: unknown): value is LayoutName => LAYOUTS.some((layout) => layout === value);

/** Sides a column layout's outer column can extend to the slide's edge on (`bleed:`). */
export const BLEED_SIDES = ['left', 'right'] as const;

export type BleedSide = (typeof BLEED_SIDES)[number];

/**
 * How a background image meets the slide (`backgroundFit:`): `cover` fills the slide and crops whatever does not
 * fit, `contain` draws the whole picture and leaves the rest to `backgroundColor:`.
 */
export const BACKGROUND_FITS = ['cover', 'contain'] as const;

export type BackgroundFit = (typeof BACKGROUND_FITS)[number];

/**
 * How a background picture is composited with the ground under it (`backgroundBlend:`). `screen` is the useful one
 * for art that carries its own dark backdrop: black composites away, so the glow lands on `backgroundColor:` instead
 * and the picture stops dictating the slide's color. A picture drawn on black is unchanged by it.
 */
export const BACKGROUND_BLENDS = ['normal', 'screen', 'multiply', 'overlay', 'lighten', 'darken'] as const;

export type BackgroundBlend = (typeof BACKGROUND_BLENDS)[number];

/** Theme colors a slide may override for itself, on top of the deck's theme. */
export const SLIDE_COLORS = ['accent', 'foreground', 'code', 'separator'] as const;

export type SlideColor = (typeof SLIDE_COLORS)[number];

const Color = Schema.String.check(Schema.isPattern(SlideTheme.COLOR_PATTERN));

/** A problem found while parsing or validating a slide; the slide still renders. */
export type SlideIssue = {
  kind: 'frontmatter' | 'layout' | 'theme' | 'html';
  message: string;
};

const fields = {
  layout: Schema.String,
  image: Schema.String,
  background: Schema.String,
  class: Schema.String,
  title: Schema.String,
  backgroundVideo: Schema.String,
  backgroundOpacity: Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  backgroundPosition: Schema.String,
  backgroundFit: Schema.Literals(BACKGROUND_FITS),
  backgroundColor: Color,
  backgroundBlend: Schema.Literals(BACKGROUND_BLENDS),
  scrim: Color,
  bleed: Schema.Literals(BLEED_SIDES),
  hide: Schema.Boolean,
  footer: Schema.Boolean,
  autosize: Schema.Boolean,
  theme: Schema.String,
  accent: Color,
  foreground: Color,
  code: Color,
  separator: Color,
};

/** Every key a slide's frontmatter takes, in the order an author meets them rather than alphabetically. */
export const FRONTMATTER_KEYS = Object.keys(fields) as readonly FrontmatterKey[];

export type FrontmatterKey = keyof typeof fields;

/** The values a key takes, for the keys whose values are a fixed set; the rest are free text. */
export const FRONTMATTER_VALUES: Partial<Record<FrontmatterKey, readonly string[]>> = {
  layout: LAYOUTS,
  backgroundFit: BACKGROUND_FITS,
  backgroundBlend: BACKGROUND_BLENDS,
  bleed: BLEED_SIDES,
  theme: SlideTheme.NAMES,
  hide: ['true', 'false'],
  footer: ['true', 'false'],
  autosize: ['true', 'false'],
};

/** Per-slide frontmatter; unknown keys are dropped. */
export const SlideFrontmatter = Schema.Struct({
  layout: Schema.optionalKey(fields.layout),
  image: Schema.optionalKey(fields.image),
  background: Schema.optionalKey(fields.background),
  class: Schema.optionalKey(fields.class),
  title: Schema.optionalKey(fields.title),
  backgroundVideo: Schema.optionalKey(fields.backgroundVideo),
  backgroundOpacity: Schema.optionalKey(fields.backgroundOpacity),
  backgroundPosition: Schema.optionalKey(fields.backgroundPosition),
  /** DXOS: `contain` draws the whole background picture rather than cropping it to the slide. */
  backgroundFit: Schema.optionalKey(fields.backgroundFit),
  /** DXOS: painted under the background picture, so `contain` leaves no gap and a transparent picture has a ground. */
  backgroundColor: Schema.optionalKey(fields.backgroundColor),
  /** DXOS: how the picture meets that ground; `screen` composites away a picture's own black so the color shows. */
  backgroundBlend: Schema.optionalKey(fields.backgroundBlend),
  /** DXOS: outside the slide — the inset void in the editor and the letterbox bands when presenting. */
  scrim: Schema.optionalKey(fields.scrim),
  /** DXOS: the outer column on this side reaches the slide's edges, with no padding (`two-cols`, `three-cols`). */
  bleed: Schema.optionalKey(fields.bleed),
  /** The slide is left out when the deck is presented; it still shows in the grid. */
  hide: Schema.optionalKey(fields.hide),
  /** DXOS: `false` leaves the deck's footer off this slide, `true` draws it on a layout that shows none (`cover`, `end`). */
  footer: Schema.optionalKey(fields.footer),
  /** DXOS: the slide's body, all but its headings, shrinks until each region fits its cell. */
  autosize: Schema.optionalKey(fields.autosize),
  /** Deck theme; read only from the first slide (Slidev headmatter). */
  theme: Schema.optionalKey(fields.theme),
  /** DXOS: theme colors this slide overrides for itself; a deck-wide change belongs in the deck's theme settings. */
  accent: Schema.optionalKey(fields.accent),
  foreground: Schema.optionalKey(fields.foreground),
  code: Schema.optionalKey(fields.code),
  separator: Schema.optionalKey(fields.separator),
});

export type SlideFrontmatter = Schema.Schema.Type<typeof SlideFrontmatter>;

/**
 * Parses a slide's YAML frontmatter, keeping each valid known field and reporting the rest;
 * malformed YAML yields empty frontmatter so the slide body still renders.
 */
export const parseFrontmatter = (yaml: string): { frontmatter: SlideFrontmatter; issues: SlideIssue[] } => {
  const issues: SlideIssue[] = [];
  let data: unknown;
  try {
    data = Yaml.parse(yaml);
  } catch (error) {
    return { frontmatter: {}, issues: [{ kind: 'frontmatter', message: `Invalid YAML: ${String(error)}` }] };
  }

  if (data === null || data === undefined) {
    return { frontmatter: {}, issues };
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    return { frontmatter: {}, issues: [{ kind: 'frontmatter', message: 'Frontmatter must be a YAML mapping.' }] };
  }

  const frontmatter: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(fields)) {
    if (!(key in data)) {
      continue;
    }
    const result = Schema.decodeUnknownResult(schema)(Reflect.get(data, key));
    if (Result.isSuccess(result)) {
      frontmatter[key] = result.success;
    } else {
      issues.push({ kind: 'frontmatter', message: `Invalid "${key}": ${result.failure.message}` });
    }
  }

  return { frontmatter: Schema.decodeUnknownSync(SlideFrontmatter)(frontmatter), issues };
};
