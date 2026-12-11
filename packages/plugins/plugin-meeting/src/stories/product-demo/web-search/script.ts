//
// Copyright 2026 DXOS.org
//

import { type Reply, type Script } from '../script.ts';

/** What Astrid asks Kai to look up, as the search tool is called with it. */
export const QUERY = 'Okapi Payments Series B funding round';

/** One result of the provider's web search, as the provider returns it: a page, not its text. */
export type SearchResult = {
  readonly type: 'web_search_result';
  readonly title: string;
  readonly url: string;
  readonly page_age: string;
  /** The page's text, which only the provider can read. */
  readonly encrypted_content: string;
};

const result = (title: string, url: string, age: string): SearchResult => ({
  type: 'web_search_result',
  title,
  url,
  page_age: age,
  encrypted_content: 'scripted',
});

/** The pages the scripted search finds: invented, on `.example` hosts, which resolve nowhere. */
export const RESULTS: readonly SearchResult[] = [
  result(
    'Okapi Payments raises $40M Series B to expand in Brazil',
    'https://press.okapipay.example/series-b',
    'September 9, 2026',
  ),
  result(
    'Tidewater Ventures leads $40M round in Okapi Payments',
    'https://fintechledger.example/news/okapi-payments-series-b',
    'September 9, 2026',
  ),
  result(
    'Okapi Payments: funding rounds and investors',
    'https://dealregistry.example/companies/okapi-payments',
    'October 2, 2026',
  ),
];

/** What Kai writes in its chat once the search returns, citing the pages it read. */
export const FINDINGS = [
  '**Okapi Payments** closed a **$40M Series B** on September 9, led by Tidewater Ventures.',
  '',
  `- The company says the round pays for its expansion into Brazil ([press release](${RESULTS[0].url})).`,
  `- Headcount is planned to grow from 120 to 200 over the next year ([Fintech Ledger](${RESULTS[1].url})).`,
  `- It follows a $12M Series A in 2024 ([Deal Registry](${RESULTS[2].url})).`,
].join('\n');

export const REPLIES = {
  search: {
    text: 'Okapi Payments closed a 40 million dollar Series B on September 9, led by Tidewater Ventures. They say it pays for expanding into Brazil, and they plan to grow from 120 people to 200.',
    // Nothing is made, so nothing is linked.
    mention: '',
    work: 10,
  },
} as const satisfies Record<string, Reply>;

/** The revenue call cut down to one ask: Astrid has Kai look a customer up on the web. */
export const SCRIPT: Script = {
  cues: [
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Before we write to Okapi about the seats they dropped, I want to know where the company stands.',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'I heard they raised money last month, but I do not have the numbers.',
    },
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Kai, can you search the web for the latest funding round of Okapi Payments?',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'If they just raised, then cutting twelve seats was not about money.',
    },
    { kind: 'kai', job: 'search' },
  ],
  replies: REPLIES,
};
