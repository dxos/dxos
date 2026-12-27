//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** `runPromptInChat` was given neither a chat nor an object whose companion chat should run it. */
export class ChatNotSpecifiedError extends BaseError.extend('ChatNotSpecifiedError', 'Pass `chat` or `companionTo`.') {}

/** `sendToSession` was given an id that no chat in the space has. */
export class ChatNotFoundError extends BaseError.extend('ChatNotFoundError', 'No such chat in the space.') {}

/** `readRepositorySkill` found no such skill, or no repository to look in. */
export class RepositorySkillNotFoundError extends BaseError.extend(
  'RepositorySkillNotFoundError',
  'No such skill in the repository.',
) {}

/** A comment-thread agent turn was asked for on a thread that is not yet saved. */
export class CommentThreadNotPersistedError extends BaseError.extend(
  'CommentThreadNotPersistedError',
  'The comment thread is not in a database.',
) {}

/** An agent turn was asked for in a chat between people that is not yet saved. */
export class ChatNotPersistedError extends BaseError.extend(
  'ChatNotPersistedError',
  'The chat is not in a database.',
) {}

export class ReadOnlyHostError extends BaseError.extend('ReadOnlyHostError', 'A read-only host runs no agent turns.') {}
