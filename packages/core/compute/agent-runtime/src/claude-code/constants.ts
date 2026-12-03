//
// Copyright 2026 DXOS.org
//

/**
 * `AccessToken.source` of a Claude subscription token made by `claude setup-token`. Distinct from the Anthropic API
 * key's source because the token is an OAuth bearer, not an API key: sent as `x-api-key` it is refused, so nothing that
 * reads the API key may pick it up.
 */
export const CLAUDE_CODE_TOKEN_SOURCE = 'claude.ai';

/** The variable Claude Code reads a subscription token from. */
export const CLAUDE_CODE_OAUTH_TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN';

/** Prefix of the keys coding agents write to chats and to this device's storage; changing it would orphan them. */
export const AGENT_KEY_PREFIX = 'org.dxos.plugin.code';
