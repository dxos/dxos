//
// Copyright 2026 DXOS.org
//

import { type DimensionConfig } from './config.ts';

/**
 * A preset of how much of the editor a host shows (a whiteboard's, a diagram editor's): the tools and actions it lists,
 * and how a selection is inspected. A list left unset shows everything the config offers.
 */
export type EditorProfile = {
  /** The rail's tools, by id (`node:rect`, `link:ortho`), in the config's order; every tool when unset. */
  tools?: readonly string[];
  /** The actions bar's commands, by id (`delete`, `undo`), in the bar's order; every command when unset. */
  actions?: readonly string[];
  /** Where a selection is edited: the inspector panel with all its sections, or a card of its properties alone. */
  inspector?: 'panel' | 'card';
  /** The Properties form's one group shown, without its heading (`overrides`, the look); every field when unset. */
  propertyGroup?: string;
};

/** The whole editor. */
export const FULL_PROFILE: EditorProfile = {};

/** The config with only the profile's tools, so a tool it leaves out has neither a rail button nor a key. */
export const profileConfig = <C>(config: DimensionConfig<C>, { tools }: EditorProfile): DimensionConfig<C> =>
  tools === undefined ? config : { ...config, tools: config.tools.filter((tool) => tools.includes(tool.id)) };
