//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** A coding agent could not be started, or its ACP connection failed. */
export class AgentError extends BaseError.extend('AgentError', 'Coding agent failed.') {}
