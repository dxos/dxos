//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** The chat the assistant works in is no longer read for facts, so it may not look any up there. */
export class FactLookupOffError extends BaseError.extend(
  'FactLookupOffError',
  'Fact extraction is turned off for this chat, so its assistant cannot look up facts.',
) {}

/** An open document or outline could not be read. */
export class ArticleNotReadError extends BaseError.extend('ArticleNotReadError', 'The article could not be read.') {}
