//
// Copyright 2026 DXOS.org
//

//
// The spelling worker: holds the en_US dictionary off the page, since finding suggestions takes up to half a second a
// word. A host starts it with `new Worker(new URL('@dxos/plugin-document/spell-worker', import.meta.url), { type: 'module' })`.
//

import Typo from 'typo-js';
import aff from 'typo-js/dictionaries/en_US/en_US.aff?raw';
import dic from 'typo-js/dictionaries/en_US/en_US.dic?raw';

import { type SpellQuery, type SpellRequest, type SpellResult } from './spell-protocol.ts';

const typo = new Typo('en_US', aff, dic);

const run = (query: SpellQuery): SpellResult => {
  switch (query.type) {
    case 'check':
      return { type: 'check', known: query.words.map((word) => typo.check(word)) };
    case 'suggest':
      return { type: 'suggest', suggestions: typo.suggest(query.word, query.limit) };
  }
};

globalThis.addEventListener('message', ({ data: { id, query } }: MessageEvent<SpellRequest>) => {
  let result: SpellResult;
  try {
    result = run(query);
  } catch (error) {
    result = { type: 'error', message: String(error) };
  }
  globalThis.postMessage({ id, result });
});
