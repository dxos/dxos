//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Schema from 'effect/Schema';

/** Where the search should be localized, per Anthropic's `web_search_20250305` tool. */
const UserLocation = Schema.Struct({
  type: Schema.Literal('approximate'),
  city: Schema.optional(Schema.NullOr(Schema.String)),
  region: Schema.optional(Schema.NullOr(Schema.String)),
  country: Schema.optional(Schema.NullOr(Schema.String)),
  timezone: Schema.optional(Schema.NullOr(Schema.String)),
});

const WebSearchResult = Schema.Struct({
  type: Schema.Literal('web_search_result'),
  url: Schema.String,
  title: Schema.String,
  encrypted_content: Schema.String,
  page_age: Schema.optional(Schema.NullOr(Schema.String)),
});

const WebSearchError = Schema.Struct({
  type: Schema.Literal('web_search_tool_result_error'),
  error_code: Schema.String,
});

/**
 * Provider-defined Anthropic web search tool with per-call `parameters`.
 * Declared with its own schemas so callers name it without the provider SDK; the protocol carries it as a
 * provider tool and whichever client serves Anthropic maps it.
 */
export const AnthropicWebSearchTool = Tool.providerDefined({
  id: 'anthropic.web_search_20250305',
  customName: 'AnthropicWebSearch',
  providerName: 'web_search',
  parameters: Schema.Struct({
    query: Schema.String,
  }),
  args: Schema.Struct({
    allowed_domains: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
    blocked_domains: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
    max_uses: Schema.optional(Schema.NullOr(Schema.Number)),
    user_location: Schema.optional(Schema.NullOr(UserLocation)),
  }),
  success: Schema.Array(WebSearchResult),
  failure: WebSearchError,
})({});
