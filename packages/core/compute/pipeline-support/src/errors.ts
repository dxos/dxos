//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** A stage could not do its work for one message; the stage reports the message as failed and passes it on. */
export class StageError extends BaseError.extend('StageError', 'The stage failed.') {}
