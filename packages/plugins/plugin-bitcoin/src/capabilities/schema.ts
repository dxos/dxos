//
// Copyright 2026 DXOS.org
//

import { Bitcoin } from '#types';

/**
 * Schemas this plugin registers, loaded on demand: the capability activates at idle, so naming them here keeps them out
 * of the plugin body's module graph. The finance types the chain data materializes into are plugin-finance's.
 */
export default [Bitcoin.RawTransaction];
