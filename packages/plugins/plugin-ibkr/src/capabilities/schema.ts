//
// Copyright 2026 DXOS.org
//

import { Ibkr } from '#types';

/**
 * Schemas this plugin registers, loaded on demand: the capability activates at idle,
 * so naming them here keeps them out of the plugin body's module graph. The finance types the reports
 * materialize into are registered by plugin-finance.
 */
export default [Ibkr.Report];
