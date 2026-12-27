//
// Copyright 2026 DXOS.org
//

import { type ClientFixture } from '../fixtures/index.ts';
import {
  type Citation,
  CITATION_SCOPES,
  type CitationScope,
  type Reason,
  type SearchScope,
  citationLabel,
} from './model.ts';

const POLICIES: readonly { readonly reason: Reason; readonly pattern: RegExp }[] = [
  {
    reason: 'incident',
    pattern: /\b(outage|breach|incident|leaked|lost|stolen|missed|overdue)\b/i,
  },
  {
    reason: 'money-or-contract',
    pattern: /\b(retainer|invoice|discount|contract|refund|fees?)\b/i,
  },
];

/** The rule that sends a message to a person whatever the evidence says; read from the whole message. */
export const policyOf = (text: string): Reason | undefined =>
  POLICIES.find(({ pattern }) => pattern.test(text))?.reason;

export type StepKey = 'client' | 'general' | 'analyst' | 'operator' | 'reply';

export const STEP_TITLES: Record<StepKey, string> = {
  client: "Check the client's records",
  general: 'Check the general rules',
  analyst: 'Ask the Rules analyst',
  operator: 'Get the operator to decide',
  reply: 'Draft the reply',
};

/** The steps of one request: a search per kind of knowledge it needs, a person where a policy asks for one, a reply. */
export const planOf = (needs: readonly SearchScope[], policy: Reason | undefined): StepKey[] => [
  ...needs,
  ...(policy ? (['operator'] as const) : []),
  'reply',
];

/** What the agent looks up: an incident turns on the reporting rules, money on nothing it can read. */
export const needsUnder = (policy: Reason | undefined, needs: readonly SearchScope[]): readonly SearchScope[] =>
  policy === 'incident' ? ['general'] : policy === 'money-or-contract' ? [] : needs;

/** Whether a text names a client, its address or a person there: such a text may not leave the client's space. */
export const namesClient = (text: string, { name, domain, contact }: ClientFixture): boolean =>
  [name, domain, contact.email, ...contact.name.split(' ')].some((word) =>
    text.toLowerCase().includes(word.toLowerCase()),
  );

const SCOPE_HEADINGS: Record<CitationScope, string> = {
  client: 'From your own records:',
  general: 'From the rules for every firm:',
  rulebook: "From the Authority's full guidance, checked by our Rules analyst:",
};

const cite = (citation: Citation): string => `${citation.quote} (${citationLabel(citation)})`;

/** One passage runs on from its heading; several are a list under it. */
const section = (heading: string, passages: readonly string[]): string =>
  passages.length === 1
    ? `${heading} ${passages[0]}`
    : [heading, ...passages.map((passage) => `- ${passage}`)].join('\n');

const FOOTER =
  'This reply was generated automatically. If you would like to speak with a specialist, please reply to this email.';

const letter = (name: string | undefined, paragraphs: readonly string[]): string =>
  [`Hi ${name?.split(' ')[0] ?? 'there'},`, ...paragraphs].join('\n\n');

/** The scripted wording of an agent's reply: the passages found, by kind of knowledge. No model writes it. */
export const replyBody = (name: string | undefined, citations: readonly Citation[], lead?: string): string => {
  const sections = CITATION_SCOPES.flatMap((scope) => {
    const cited = citations.filter((citation) => citation.scope === scope);
    return cited.length > 0 ? [section(SCOPE_HEADINGS[scope], cited.map(cite))] : [];
  });
  return letter(name, [...(lead ? [lead] : []), ...sections, FOOTER]);
};

/** A reply in the operator's own words, which a person wrote and so carries no notice that it was generated. */
export const operatorReplyBody = (name: string | undefined, answer: string): string => letter(name, [answer]);

/** The lead of a proposed answer, which a person reads before it goes anywhere. */
export const PROPOSAL_LEADS: Record<Reason, string> = {
  'unknown-sender': '',
  'money-or-contract': 'Thank you for asking. Your adviser will confirm the terms with you.',
  'incident': 'Thank you for telling us. Your adviser will call you today about the next step.',
  'no-evidence': 'We have nothing on record about this. Your adviser will look into it.',
  'low-confidence': 'We cannot confirm this yet. This is the closest we have on record.',
  'failed': 'Your adviser will look into this.',
};
