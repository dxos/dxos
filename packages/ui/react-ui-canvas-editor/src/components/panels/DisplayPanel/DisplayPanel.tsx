//
// Copyright 2026 DXOS.org
//

import React, { type CSSProperties } from 'react';

import {
  BACKGROUND_FILLS,
  type BackgroundGrid,
  type LookTone,
  RADIUS_CLASSES,
  type Theme,
  type ThemeMode,
  type ThemeRegistry,
  neuVars,
  resolveBackground,
  resolveStyleSet,
  shortcutFor,
  styleVariant,
  variantClasses,
} from '@dxos/react-ui-canvas';
import { type ActionGraphProps, ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Menu from '@dxos/react-ui/Menu';
import type * as Util from '@dxos/react-ui/Util';
import { type Scene } from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { menuBarClasses } from '../../Toolbar/index.ts';
import { type PanelProps } from '../types.ts';

/** The canvas colour behind a swatch in its theme's mode. */
const SWATCH_CANVAS: Record<LookTone, string> = {
  theme: 'bg-base-surface',
  light: 'bg-white',
  dark: 'bg-neutral-900',
};

/** A wash in a swatch, as the background draws it across the field: a soft spot of its hue. */
/** The Neu tokens at a swatch's size, since the picker's menu is portalled out of the canvas that sets them. */
const SWATCH_NEU = neuVars(0.2);

const washGradient = (theme: Theme, registry: ThemeRegistry): CSSProperties | undefined => {
  const background = resolveBackground(registry, theme.background);
  if (background.washes.length === 0) {
    return undefined;
  }
  return {
    backgroundImage: background.washes
      .map(
        (wash) =>
          `radial-gradient(circle at ${wash.x * 100}% ${wash.y * 100}%, color-mix(in oklch, var(--color-${wash.hue}-500) ${Math.round(wash.strength * 200)}%, transparent), transparent 70%)`,
      )
      .join(', '),
  };
};

export type ThemeSwatchProps = Util.ThemedClassName<{ theme: Theme; registry: ThemeRegistry }>;

/** A theme in miniature: its background, and two shapes in its style set's default variant. */
export const ThemeSwatch = ({ classNames, theme, registry }: ThemeSwatchProps) => {
  const tone: LookTone = theme.mode ?? 'theme';
  const background = resolveBackground(registry, theme.background);
  const styleSet = resolveStyleSet(registry, theme.styleSet);
  const variant = styleVariant(styleSet, undefined);
  const shape = (hue: string) => {
    const classes = variantClasses(hue, variant, tone);
    return mx('w-2 h-1.5 border', classes.surface, classes.border, RADIUS_CLASSES.sm);
  };
  return (
    <span
      aria-hidden
      className={mx(
        // Shorter than the trigger, so it sits inside the trigger's inset focus ring rather than over it.
        'inline-flex shrink-0 items-center justify-center gap-0.5 w-7 h-3.5 rounded-xs border border-separator overflow-hidden',
        BACKGROUND_FILLS[background.surface] || SWATCH_CANVAS[tone],
        classNames,
      )}
      style={{ ...SWATCH_NEU, ...washGradient(theme, registry) }}
      data-testid={`theme-swatch-${theme.id}`}
    >
      <span className={shape('blue')} />
      <span className={shape('amber')} />
    </span>
  );
};

/** A registry theme, which a swatch can draw, rather than a plain option. */
const isTheme = (theme: Theme | ThemeOption): theme is Theme => 'background' in theme;

/** The value of the option that clears the override, so the drawing takes the user's default. */
const DEFAULT_VALUE = '';

/** The grids the switch offers; pressing the one drawn turns the grid off, so no option of its own is needed. */
const GRID_OPTIONS: readonly { grid: Exclude<BackgroundGrid, 'none'>; icon: string; label: string }[] = [
  { grid: 'dots', icon: 'ph--dots-nine--regular', label: 'Dots on the minor grid' },
  { grid: 'lines', icon: 'ph--grid-four--regular', label: 'Lines on the minor and major grid' },
];

/** A theme a view without a theme registry offers (e.g. a 3D scene's looks), by id and name, and the mode it holds. */
export type ThemeOption = { id: string; name: string; mode?: ThemeMode };

/** The light or dark icon after a theme held in that mode whatever the app's. */
const ModeIcon = ({ mode }: { mode?: ThemeMode }) =>
  mode ? (
    <Icon.Icon icon={mode === 'dark' ? 'ph--moon--regular' : 'ph--sun--regular'} size='sm' classNames='text-fg-muted' />
  ) : null;

export type DisplayPanelProps = PanelProps & {
  /** The 2D canvas's themes, drawn as swatches; without it the panel offers `themes` by name. */
  registry?: ThemeRegistry;
  /** The theme drawn, override or default; with a `registry`, one of its themes. */
  theme: Theme | ThemeOption;
  /** Themes by name, for a view without a registry. */
  themes?: readonly ThemeOption[];
  /** The theme chosen here, over the default; unset, the default is in use. */
  override?: string;
  /** The grid drawn, the background's own or the override. */
  grid: BackgroundGrid;
  /** The grids offered, by default dots and lines; a view with one kind of grid offers a single toggle. */
  gridOptions?: readonly Exclude<BackgroundGrid, 'none'>[];
  /** Picks a theme; `undefined` clears the override. Absent, the theme is shown but cannot be changed. */
  onThemeChange?: (id: string | undefined) => void;
  /** Picks a grid over the background's own; `undefined` clears the override. */
  onGridChange?: (grid: BackgroundGrid | undefined) => void;
  /** The grid the theme's background draws, so picking it again clears the override; none by default. */
  themeGrid?: BackgroundGrid;
  /** Whether the lattice cells are drawn; with `onGuidesToggle`, a toggle, which on a lattice scene picks the lattice over the grid. */
  guides?: boolean;
  onGuidesToggle?: () => void;
  /** Whether the axes are drawn (3D's in red, green and blue, 2D's in a stronger grid colour); with `onAxesToggle`, a toggle. */
  axes?: boolean;
  onAxesToggle?: () => void;
  /** Whether the hidden geometry is drawn, a debugging aid (3D: every triangle's edges); with `onDebugToggle`, a toggle. */
  debug?: boolean;
  onDebugToggle?: () => void;
  /** Whether collaborators' pointers are drawn; with `onCursorsToggle`, a toggle in its own group after the grid's. */
  cursors?: boolean;
  onCursorsToggle?: () => void;
  /** The scene's dimension, which picks the axes icon; 2D by default. */
  dim?: Scene.Dimension;
  /** Whether moves, resizes and new nodes snap to the grid; with `onSnapToggle`, a toggle leads the grid controls. */
  snap?: boolean;
  onSnapToggle?: () => void;
  /** A lattice scene: the grid switch picks between the lattice's cells (the guides) and the grid, drawn and snapped to. */
  lattice?: boolean;
  /** Whether the Timeline panel shows; with `onTimelineToggle`, a toggle before the theme selector. */
  timeline?: boolean;
  onTimelineToggle?: () => void;
};

/** The grid a lattice scene's switch draws on its grid side: lines, where the view offers them. */
const latticeGrid = (offered?: readonly Exclude<BackgroundGrid, 'none'>[]): Exclude<BackgroundGrid, 'none'> =>
  !offered || offered.includes('lines') ? 'lines' : (offered[0] ?? 'lines');

type ThemeMenuProps = Pick<DisplayPanelProps, 'registry' | 'theme' | 'themes' | 'override' | 'onThemeChange'>;

/** The theme selector: the drawn theme's swatch and name, opening the registry's themes (or the view's by name). */
const ThemeMenu = ({ registry, theme, themes, override, onThemeChange }: ThemeMenuProps) => (
  <Menu.Root positioning={{ placement: 'top-end', gutter: 4 }}>
    {/* A way of viewing, as the axes are: open in a read-only scene. */}
    <Menu.Trigger asChild disabled={!onThemeChange}>
      <Button.Root variant='ghost' classNames='gap-2 px-2' data-testid='theme-trigger'>
        {registry && isTheme(theme) && <ThemeSwatch theme={theme} registry={registry} />}
        <span className='truncate'>{theme.name}</span>
        <Icon.Icon icon='ph--caret-up-down--regular' size='xs' />
      </Button.Root>
    </Menu.Trigger>
    <Menu.Content>
      <Menu.RadioItemGroup
        value={override ?? DEFAULT_VALUE}
        onValueChange={({ value }) => onThemeChange?.(value === DEFAULT_VALUE ? undefined : value)}
      >
        <Menu.RadioItem item={{ value: DEFAULT_VALUE, label: 'Default' }} data-testid='theme-option-default'>
          <span className='w-7 shrink-0' />
          <Menu.ItemText />
          <Menu.ItemIndicator />
        </Menu.RadioItem>
        {registry &&
          Object.values(registry.themes).map((option) => (
            <Menu.RadioItem
              key={option.id}
              item={{ value: option.id, label: option.name }}
              data-testid={`theme-option-${option.id}`}
            >
              <ThemeSwatch theme={option} registry={registry} />
              <Menu.ItemText />
              <ModeIcon mode={option.mode} />
              <Menu.ItemIndicator />
            </Menu.RadioItem>
          ))}
        {!registry &&
          themes?.map((option) => (
            <Menu.RadioItem
              key={option.id}
              item={{ value: option.id, label: option.name }}
              data-testid={`theme-option-${option.id}`}
            >
              <Menu.ItemText />
              <ModeIcon mode={option.mode} />
              <Menu.ItemIndicator />
            </Menu.RadioItem>
          ))}
      </Menu.RadioItemGroup>
    </Menu.Content>
  </Menu.Root>
);

export type DisplayItemsProps = Omit<DisplayPanelProps, 'classNames'>;

/**
 * The canvas's look: the snap, guides and axes toggles, a switch over what is drawn behind the shapes (dots or lines;
 * on a lattice scene its cells or the grid), the cursors toggle in a group of its own, and the theme selector last. Pressing the option that is drawn turns it
 * off, so the switch has three states with two buttons. Narrowed, the grid kinds collapse first, then guides and axes,
 * the Timeline toggle and snap; the theme selector stays.
 */
export const displayItems = ({
  readonly,
  registry,
  theme,
  themes,
  override,
  grid,
  gridOptions,
  themeGrid = 'none',
  onThemeChange,
  onGridChange,
  guides,
  onGuidesToggle,
  axes,
  onAxesToggle,
  debug,
  onDebugToggle,
  cursors,
  onCursorsToggle,
  dim = '2d',
  snap,
  onSnapToggle,
  lattice,
  timeline,
  onTimelineToggle,
}: DisplayItemsProps): ActionGraphProps => {
  const builder = MenuBuilder.make();
  // Snapping is to the grid, so its toggle leads the grid's; it is behaviour, the rest is what the canvas draws.
  onSnapToggle &&
    builder
      .action(
        'snap',
        {
          label: `Snap (${shortcutFor('snap')}): snap moves, resizes and new nodes to the ${lattice && guides ? "lattice's cells" : 'major grid'}`,
          icon: 'ph--magnet--regular',
          variant: 'toggle',
          checked: snap === true,
          disabled: readonly,
          testId: 'toolbar-snap',
          placement: { collapse: 1 },
        },
        onSnapToggle,
      )
      .separator('line');
  // A guide is drawn on the grid, so the toggle leads the grid options; on a lattice scene it is one side of the switch.
  onGuidesToggle &&
    lattice !== true &&
    builder.action(
      'guides',
      {
        label: `Guides (${shortcutFor('guides')}): show the lattice cells`,
        icon: 'ph--squares-four--regular',
        variant: 'toggle',
        checked: guides === true,
        disabled: readonly,
        testId: 'toolbar-guides',
        placement: { collapse: 3 },
      },
      onGuidesToggle,
    );
  // A viewing aid, not an edit, so a read-only scene offers it too.
  onAxesToggle &&
    builder.action(
      'axes',
      {
        label: 'Axes: show the axes through the origin',
        icon: dim === '3d' ? 'ph--vector-three--regular' : 'ph--vector-two--regular',
        variant: 'toggle',
        checked: axes === true,
        testId: 'toolbar-axes',
        placement: { collapse: 3 },
      },
      onAxesToggle,
    );
  // A viewing aid too, for whoever is finding out why a face will not pick.
  onDebugToggle &&
    builder.action(
      'debug',
      {
        label: 'Debug: show hidden geometry',
        icon: 'ph--bug--regular',
        variant: 'toggle',
        checked: debug === true,
        testId: 'toolbar-debug',
        placement: { collapse: 3 },
      },
      onDebugToggle,
    );
  if (lattice === true) {
    // A lattice scene snaps to its cells or to the grid, so at most one of the two is drawn.
    const cells = guides === true;
    const gridded = guides !== true && grid !== 'none';
    builder
      .action(
        'lattice',
        {
          label: `Lattice (${shortcutFor('guides')}): show the lattice cells and snap to them`,
          icon: 'ph--squares-four--regular',
          variant: 'toggle',
          checked: cells,
          disabled: readonly || !onGuidesToggle,
          testId: 'toolbar-lattice',
          placement: { collapse: 4 },
        },
        () => {
          onGuidesToggle?.();
          // Pressed again it goes off, and off draws no grid in its place either.
          cells && grid !== 'none' && onGridChange?.(themeGrid === 'none' ? undefined : 'none');
        },
      )
      .action(
        'lattice-grid',
        {
          label: `Grid (${shortcutFor('guides')}): show the grid and snap to it, off the lattice`,
          icon: 'ph--grid-four--regular',
          variant: 'toggle',
          checked: gridded,
          disabled: readonly || !onGuidesToggle,
          testId: 'toolbar-lattice-grid',
          placement: { collapse: 4 },
        },
        () => {
          const next: BackgroundGrid = gridded ? 'none' : latticeGrid(gridOptions);
          !gridded && cells && onGuidesToggle?.();
          next !== grid && onGridChange?.(next === themeGrid ? undefined : next);
        },
      );
  } else {
    // At most one grid pressed: pressing the one drawn turns the grid off.
    for (const option of GRID_OPTIONS.filter((option) => !gridOptions || gridOptions.includes(option.grid))) {
      builder.action(
        `grid-${option.grid}`,
        {
          label: option.label,
          icon: option.icon,
          variant: 'toggle',
          checked: grid === option.grid,
          disabled: readonly || !onGridChange,
          testId: `theme-grid-${option.grid}`,
          placement: { collapse: 4 },
        },
        () => {
          const next: BackgroundGrid = grid === option.grid ? 'none' : option.grid;
          onGridChange?.(next === themeGrid ? undefined : next);
        },
      );
    }
  }
  // Other people, not the drawing's geometry, so a group of its own after the grid's; viewing, so offered read-only too.
  onCursorsToggle &&
    builder.separator('line').action(
      'cursors',
      {
        label: "Cursors: show collaborators' pointers",
        icon: 'ph--users-three--regular',
        variant: 'toggle',
        checked: cursors === true,
        testId: 'toolbar-cursors',
        placement: { collapse: 3 },
      },
      onCursorsToggle,
    );
  // Playing a shot is viewing, as the axes are, so a read-only scene offers it too.
  onTimelineToggle &&
    builder.separator('line').action(
      'timeline',
      {
        label: 'Timeline: show the shots staging the scene',
        icon: 'ph--film-strip--regular',
        variant: 'toggle',
        checked: timeline === true,
        testId: 'toolbar-timeline',
        placement: { collapse: 2 },
      },
      onTimelineToggle,
    );
  return builder
    .separator('line')
    .custom('theme', { label: 'Theme' }, () => (
      <ThemeMenu registry={registry} theme={theme} themes={themes} override={override} onThemeChange={onThemeChange} />
    ))
    .build();
};

/** The display items as a bar of their own. */
export const DisplayPanel = ({ classNames, ...props }: DisplayPanelProps) => {
  const menu = useMenuBuilder(() => displayItems(props), [props]);
  return (
    <ActionToolbar
      {...menu}
      alwaysActive
      // Visible overflow, so the focused trigger's ring is not clipped by the bar's horizontal scroll.
      classNames={mx(menuBarClasses, 'overflow-visible', classNames)}
      data-testid='canvas-display'
    />
  );
};
