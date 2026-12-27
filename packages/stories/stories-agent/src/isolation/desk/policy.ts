//
// Copyright 2026 DXOS.org
//

import { type Citation, type CitationScope, type Reason, citationLabel } from './model.ts';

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

export type StepKey = 'client' | 'general' | 'operator' | 'reply';

export const STEP_TITLES: Record<StepKey, string> = {
  client: "Check the client's records",
  general: 'Check the general rules',
  operator: 'Get the operator to decide',
  reply: 'Draft the reply',
};

/** The steps of one request: a search per kind of knowledge it needs, a person where a policy asks for one, a reply. */
export const planOf = (needs: readonly CitationScope[], policy: Reason | undefined): StepKey[] => [
  ...needs,
  ...(policy ? (['operator'] as const) : []),
  'reply',
];

/** What the agent looks up: an incident turns on the reporting rules, money on nothing it can read. */
export const needsUnder = (policy: Reason | undefined, needs: readonly CitationScope[]): readonly CitationScope[] =>
  policy === 'incident' ? ['general'] : policy === 'money-or-contract' ? [] : needs;

const SCOPE_HEADINGS: Record<CitationScope, string> = {
  client: 'From your own records:',
  general: 'From the rules for every firm:',
};

const cite = (citation: Citation): string => `- ${citation.quote} (${citationLabel(citation)})`;

/** The scripted wording of a reply: the passages found, each kind under its own heading. No model writes it. */
export const replyBody = (name: string | undefined, citations: readonly Citation[], lead?: string): string => {
  const groups = (['client', 'general'] as const).flatMap((scope) => {
    const cited = citations.filter((citation) => citation.scope === scope);
    return cited.length > 0 ? [[SCOPE_HEADINGS[scope], ...cited.map(cite)].join('\n')] : [];
  });
  return [`Hi ${name?.split(' ')[0] ?? 'there'},`, ...(lead ? [lead] : []), ...groups].join('\n\n');
};

/** The lead of a proposed answer, which a person reads before it goes anywhere. */
export const PROPOSAL_LEADS: Record<Reason, string> = {
  'unknown-sender': '',
  'money-or-contract': 'Thank you for asking. Your adviser will confirm the terms with you.',
  'incident': 'Thank you for telling us. Your adviser will call you today about the next step.',
  'no-evidence': 'We have nothing on record about this. Your adviser will look into it.',
  'low-confidence': 'We cannot confirm this yet. This is the closest we have on record.',
  'failed': 'Your adviser will look into this.',
};
