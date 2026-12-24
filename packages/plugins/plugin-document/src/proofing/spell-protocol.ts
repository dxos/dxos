//
// Copyright 2026 DXOS.org
//

export type SpellQuery = { type: 'check'; words: readonly string[] } | { type: 'suggest'; word: string; limit: number };

export type SpellResult =
  | { type: 'check'; known: boolean[] }
  | { type: 'suggest'; suggestions: string[] }
  | { type: 'error'; message: string };

/** A message to the spelling worker; `id` pairs it with its response. */
export type SpellRequest = { id: number; query: SpellQuery };

export type SpellResponse = { id: number; result: SpellResult };
