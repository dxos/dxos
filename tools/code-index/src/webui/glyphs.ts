//
// Copyright 2026 DXOS.org
//

import type * as Protocol from '../workspace/Protocol.ts';
import {
  DEFAULT_FILE_ICON,
  FILE_ICONS,
  type Glyph,
  PACKAGE_ICON,
  SYMBOL_ICONS,
} from './react/vscode-icons.generated.ts';

/** Codicons are one colour; VS Code tints each declaration kind, light theme first, then dark. */
const SYMBOL_GLYPHS: Record<string, { readonly icon: string; readonly className?: string }> = {
  function: { icon: 'symbol-method', className: 'text-[#652d90] dark:text-[#b180d7]' },
  method: { icon: 'symbol-method', className: 'text-[#652d90] dark:text-[#b180d7]' },
  class: { icon: 'symbol-class', className: 'text-[#d67e00] dark:text-[#ee9d28]' },
  enum: { icon: 'symbol-enum', className: 'text-[#d67e00] dark:text-[#ee9d28]' },
  interface: { icon: 'symbol-interface', className: 'text-[#007acc] dark:text-[#75beff]' },
  variable: { icon: 'symbol-variable', className: 'text-[#007acc] dark:text-[#75beff]' },
  property: { icon: 'symbol-field', className: 'text-[#007acc] dark:text-[#75beff]' },
  // Members: an accessor reads as the property it stands for, a constructor as a method.
  getter: { icon: 'symbol-field', className: 'text-[#007acc] dark:text-[#75beff]' },
  setter: { icon: 'symbol-field', className: 'text-[#007acc] dark:text-[#75beff]' },
  constructor: { icon: 'symbol-method', className: 'text-[#652d90] dark:text-[#b180d7]' },
  // A type alias and an interface are written interchangeably, so they read alike.
  type: { icon: 'symbol-interface', className: 'text-[#007acc] dark:text-[#75beff]' },
  namespace: { icon: 'symbol-namespace' },
};

/** Seti's glyph for a file: by its exact name first, then by its longest matching extension, as VS Code resolves it. */
export const fileGlyph = (path: string): Glyph => {
  const name = path.split('/').at(-1) ?? path;
  if (FILE_ICONS[name]) {
    return FILE_ICONS[name];
  }
  for (let dot = name.indexOf('.'); dot >= 0; dot = name.indexOf('.', dot + 1)) {
    const glyph = FILE_ICONS[name.slice(dot)];
    if (glyph) {
      return glyph;
    }
  }
  return DEFAULT_FILE_ICON;
};

/** A JavaScript or TypeScript source file. */
const MODULE_FILE = /\.[cm]?[jt]sx?$/;

/**
 * What a node is called wherever it is listed: the tree row, the palette row, the card's title. A
 * package entry is a module, named without its extension (`./Obj`) as an import names it; a file in
 * `src` that no entry exposes is a file, and keeps its extension.
 */
export const displayName = (node: Protocol.TreeNode, label: string = node.label): string =>
  node.kind === 'entry' && MODULE_FILE.test(node.label) ? label.replace(MODULE_FILE, '') : label;

/** Stories, tests, errors and components are no declaration kind VS Code has a codicon for; Phosphor's read as what they are. */
const SUITE_GLYPHS: Record<string, Glyph> = {
  error: { icon: 'ph--warning-octagon--regular', className: 'text-[#cf222e] dark:text-[#f85149]' },
  component: { icon: 'ph--atom--regular', className: 'text-[#0969da] dark:text-[#58a6ff]' },
  story: { icon: 'ph--book-open--regular', className: 'text-[#c2185b] dark:text-[#f06292]' },
  describe: { icon: 'ph--list-checks--regular', className: 'text-[#1a7f37] dark:text-[#3fb950]' },
  test: { icon: 'ph--flask--regular', className: 'text-[#1a7f37] dark:text-[#3fb950]' },
  block: { icon: 'ph--brackets-curly--regular', className: 'text-[#8250df] dark:text-[#d2a8ff]' },
};

/** A package's Stories and Tests groups are no folder on disk; each reads as what it holds. */
const GROUP_GLYPHS: Record<string, Glyph> = {
  stories: { icon: 'ph--books--regular', className: SUITE_GLYPHS.story.className },
  tests: { icon: 'ph--test-tube--regular', className: SUITE_GLYPHS.test.className },
};

/**
 * A node the reasoner gave a role (`workspace/Roles.ts`) is drawn as that role: an Effect schema as the
 * type it declares, the rest by what they are to Composer.
 */
const ROLE_GLYPHS: Record<string, { readonly glyph: Glyph; readonly label: string }> = {
  'schema': {
    glyph: { icon: SYMBOL_ICONS['symbol-interface'], className: SYMBOL_GLYPHS.type.className },
    label: 'schema',
  },
  'echo-type': {
    glyph: { icon: 'ph--cube--regular', className: 'text-[#0a7f74] dark:text-[#2dd4bf]' },
    label: 'ECHO type',
  },
  'echo-relation': {
    glyph: { icon: 'ph--arrows-left-right--regular', className: 'text-[#0a7f74] dark:text-[#2dd4bf]' },
    label: 'ECHO relation',
  },
  'operation': {
    glyph: { icon: 'ph--lightning--regular', className: 'text-[#b35900] dark:text-[#f0a35e]' },
    label: 'operation',
  },
  'plugin': { glyph: { icon: 'ph--plug--regular', className: 'text-[#8250df] dark:text-[#d2a8ff]' }, label: 'plugin' },
};

/** What a row says a node is: its role where it has one, else its detail (a declaration kind, a directory). */
export const detailOf = (node: Protocol.TreeNode): string | undefined =>
  // A package keeps its directory name: its glyph already says it is a plugin's.
  node.kind !== 'package' && node.role !== undefined ? (ROLE_GLYPHS[node.role]?.label ?? node.detail) : node.detail;

const MODULE_GLYPH: Glyph = { icon: SYMBOL_ICONS['symbol-namespace'] };
const REPO_GLYPH: Glyph = { icon: SYMBOL_ICONS.repo };
const FOLDER_GLYPH: Glyph = { icon: SYMBOL_ICONS.folder };

/**
 * The VS Code glyph for a node, as a sprite icon and its colour class: Seti's for files, codicons for
 * declarations and for the repository and its folders. The tree and the Cmd+P palette both use it,
 * so a thing looks the same wherever it is listed.
 */
export const glyphOf = (node: Protocol.TreeNode): Glyph | undefined => {
  const role = node.role === undefined ? undefined : ROLE_GLYPHS[node.role];
  if (role) {
    return role.glyph;
  }
  switch (node.kind) {
    case 'repo':
      return REPO_GLYPH;
    case 'dir':
    case 'folder':
      return (node.detail === undefined ? undefined : GROUP_GLYPHS[node.detail]) ?? FOLDER_GLYPH;
    case 'package':
      return PACKAGE_ICON;
    // An entry is a module of the package's public surface, `{}`; anything else is the file it is.
    case 'entry':
      return MODULE_FILE.test(node.label) ? MODULE_GLYPH : fileGlyph(node.label);
    case 'file':
      return fileGlyph(node.label);
    default: {
      const suite = node.detail === undefined ? undefined : SUITE_GLYPHS[node.detail];
      if (suite) {
        return suite;
      }
      const symbol = SYMBOL_GLYPHS[node.kind === 'namespace' ? 'namespace' : (node.detail ?? '')] ?? {
        icon: 'symbol-misc',
      };
      return { icon: SYMBOL_ICONS[symbol.icon], className: symbol.className };
    }
  }
};
