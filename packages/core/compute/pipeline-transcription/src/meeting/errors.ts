//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** The outline could not be brought up to date with the transcript's new lines. */
export class SummaryError extends BaseError.extend('SummaryError', 'The meeting outline was not updated.') {}
