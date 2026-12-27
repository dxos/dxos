//
// Copyright 2026 DXOS.org
//

import type * as SystemTags from '@dxos/plugin-inbox/SystemTags';

/**
 * JMAP mailbox role → canonical system tag ({@link SystemTags.SystemTag}). Roles absent here are
 * intentionally dropped: `archive` is derived as "not in inbox" (Gmail's model), and
 * `drafts`/`trash`/`junk` are never synced.
 */
export const JMAP_ROLE_TAGS: Partial<Record<string, SystemTags.SystemTagId>> = {
  inbox: 'inbox',
  sent: 'sent',
};

/**
 * JMAP keyword → canonical system tag ({@link SystemTags.SystemTag}) the email carries while the keyword
 * is SET. Only `$flagged` (starred) is projected; read state is {@link JMAP_ABSENT_KEYWORD_TAGS}, and the
 * rest (`$answered`, `$draft`, `$forwarded`, …) are intentionally dropped as noisier than useful.
 */
export const JMAP_KEYWORD_TAGS: Partial<Record<string, SystemTags.SystemTagId>> = {
  $flagged: 'starred',
};

/**
 * JMAP keyword → canonical system tag the email carries while the keyword is ABSENT: `$seen` marks an
 * email read, so its absence is `unread`. These are also pushed back (opening a message sets `$seen`).
 */
export const JMAP_ABSENT_KEYWORD_TAGS: Partial<Record<string, SystemTags.SystemTagId>> = {
  $seen: 'unread',
};
