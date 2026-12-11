//
// Copyright 2026 DXOS.org
//

/** The two people on the call; both are in the Alien Labs template, with a headshot each. */
export const SPEAKERS = {
  astrid: 'Astrid Holm',
  lucia: 'Lucía Ferreira',
} as const;

export type Speaker = keyof typeof SPEAKERS | 'kai';

export const AGENT_NAME = 'Kai';

export const MEETING_NAME = 'Q3 revenue review';
export const PROJECT_NAME = 'Revenue review';
export const MAILBOX_SENDER = { name: 'Stripe', email: 'receipts@stripe.com' };

/** The sheet Kai builds, and the task it files for it. */
export const REPORT = {
  task: 'Build the Q3 sales report',
  sheet: 'Q3 sales by customer',
} as const;

/** The email Kai drafts, and the task it files for it. */
export const FOLLOW_UP = {
  task: 'Draft the seat follow-up to Nadia Petrov',
  subject: 'Your Cairn seats, and a credit for September',
  to: 'nadia.petrov@okapipay.com',
  body: [
    'Hi Nadia,',
    '',
    'Thank you for staying with us through the cache incident in September. I saw that Okapi moved from 60 seats',
    'to 48 at the end of the quarter, and I would like to make that right.',
    '',
    'We are crediting the September invoice in full for the days the cache was degraded, and I can hold your',
    'previous per-seat price if you restore the 12 seats before the end of the month.',
    '',
    'Would Thursday work for a short call with Omar, who led the fix?',
    '',
    'Astrid',
  ].join('\n'),
} as const;

export const MONTHS = ['July', 'August', 'September'] as const;

/** Third-quarter receipts, one per customer per month; 0 is a month with no invoice. */
export const SALES: readonly { customer: string; plan: string; monthly: readonly [number, number, number] }[] = [
  { customer: 'Northpine Robotics', plan: 'Enterprise, 140 seats', monthly: [28_000, 28_000, 28_000] },
  { customer: 'Okapi Payments', plan: 'Team, 60 seats (48 from September)', monthly: [18_000, 18_000, 14_400] },
  { customer: 'Meridian Health Data', plan: 'Enterprise pilot', monthly: [6_000, 6_000, 6_000] },
  { customer: 'Lumen Biotech', plan: 'Team, 40 seats', monthly: [0, 0, 12_000] },
  { customer: 'Vantage Aerospace', plan: 'Enterprise pilot', monthly: [0, 4_500, 4_500] },
];

export const usd = (amount: number) => `$${amount.toLocaleString('en-US')}`;

/** A span of a line that names an object in the space, for lines the story annotates itself. */
export type Mention = {
  readonly quote: string;
  readonly target: 'sheet' | 'draft' | { readonly organization: string };
};

export type Cue =
  /** A person speaks: the line is voiced and lands in the transcript as it starts. */
  | { readonly kind: 'say'; readonly speaker: keyof typeof SPEAKERS; readonly text: string }
  /** Kai is handed what was just asked, and works while the call goes on. */
  | { readonly kind: 'ask'; readonly job: 'report' | 'followUp'; readonly prompt: string }
  /** Kai answers on the call once that job is done, naming what it made. */
  | {
      readonly kind: 'reply';
      readonly job: 'report' | 'followUp';
      readonly text: string;
      readonly mentions: readonly Mention[];
    };

/**
 * The call. People name the space's contacts and companies the way they talk (a first name, part of a company's
 * name), which is what the entity extraction links.
 */
export const CALL: readonly Cue[] = [
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'Thanks for joining, Lucía. Before the board update I want to go through third quarter revenue.',
  },
  {
    kind: 'say',
    speaker: 'lucia',
    text: 'Sure. Northpine is still our largest account, and Grace Liu confirmed the renewal last week.',
  },
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'Good. What about Okapi? Nadia Petrov was not happy after the cache incident.',
  },
  {
    kind: 'say',
    speaker: 'lucia',
    text: 'Okapi paid the September invoice, but they dropped twelve seats. Lumen Biotech signed, which helps.',
  },
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'The Stripe receipts are all in my inbox. Kai, can you put together a report of third quarter sales by customer?',
  },
  {
    kind: 'ask',
    job: 'report',
    prompt:
      'Astrid Holm asked on the call: "Kai, can you put together a report of third quarter sales by customer?" ' +
      'The Stripe receipts are in the Alien Labs mailbox.',
  },
  {
    kind: 'say',
    speaker: 'lucia',
    text: 'While Kai does that: Meridian is still blocked on the security review. Ted Kowalski owes us the questionnaire.',
  },
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'I will chase Ted today. Vantage Aerospace started paying for the pilot in August, so that one is on track.',
  },
  {
    kind: 'reply',
    job: 'report',
    text: 'The report is ready: Q3 sales by customer. Revenue was $173,400. Northpine Robotics leads at $84,000, and Okapi Payments fell 20 percent in September.',
    mentions: [
      { quote: 'Q3 sales by customer', target: 'sheet' },
      { quote: 'Northpine Robotics', target: { organization: 'Northpine Robotics' } },
      { quote: 'Okapi Payments', target: { organization: 'Okapi Payments' } },
    ],
  },
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'Okapi is the one to watch. Kai, draft a note to Nadia about restoring those seats.',
  },
  {
    kind: 'ask',
    job: 'followUp',
    prompt:
      'Astrid Holm asked on the call: "Kai, draft a note to Nadia about restoring those seats." ' +
      'Lucía Ferreira added that the September incident credit should be offered.',
  },
  {
    kind: 'say',
    speaker: 'lucia',
    text: 'Offer her the incident credit we discussed, and a call with Omar.',
  },
  {
    kind: 'reply',
    job: 'followUp',
    text: 'I drafted the note to Nadia. It offers the September credit and a call with Omar, and it is waiting in your drafts.',
    mentions: [{ quote: 'the note to Nadia', target: 'draft' }],
  },
  { kind: 'say', speaker: 'astrid', text: 'Perfect. That is everything I needed. Thanks, both.' },
];
