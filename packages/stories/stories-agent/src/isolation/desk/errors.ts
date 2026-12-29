//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** The desk could not be set up, or something it waits for did not arrive. */
export class DeskError extends BaseError.extend('DeskError', 'The client desk failed') {}
