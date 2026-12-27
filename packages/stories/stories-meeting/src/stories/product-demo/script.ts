//
// Copyright 2026 DXOS.org
//

/** The two people on the call; both are in the Alien Labs template, with a headshot each. */
export const SPEAKERS = {
  astrid: 'Astrid Holm',
  kofi: 'Kofi Mensah',
} as const;

/** Everyone a story may put on its call; a script that wants more than the two above names its speakers. */
export const PEOPLE = {
  ...SPEAKERS,
  lucia: 'Lucía Ferreira',
  omar: 'Omar Haddad',
} as const;

export type Person = keyof typeof PEOPLE;

export type Speaker = Person | 'kai';

/** The person at the screen: a transcript line of theirs is headed by it, as their tile in the call is. */
export const LOCAL_USER = 'Sam Rivera';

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

/**
 * What Kai says on the call when a job is done. The story links `mention` to what the job made. `work` is the seconds
 * from the end of the line that asks to Kai's answer, where the tracks put its voice: the process waits 5 s for the
 * speaker to go on, then each of Kai's steps before the reply takes about 2 s.
 */
export type Reply = { readonly text: string; readonly mention: string; readonly work: number };

/** Kai's replies in the product demo, by job. */
export const REPLIES = {
  report: {
    text: 'The report is ready: Q3 sales by customer. Revenue was $173,400. Northpine Robotics leads at $84,000, and Okapi Payments fell 20 percent in September.',
    mention: REPORT.sheet,
    work: 20,
  },
  followUp: {
    text: 'I drafted the note to Nadia Petrov. It offers the September credit and a call with Omar, and it is waiting in your drafts.',
    mention: 'the note',
    work: 13,
  },
} as const satisfies Record<string, Reply>;

/** Names one of a script's replies, and the scripted job of Kai's that ends with it. */
export type Job = string;

export type Cue =
  /** A person speaks: the line is voiced, and the call's transcription delivers it. A line that names Kai addresses it. */
  | { readonly kind: 'say'; readonly speaker: Person; readonly text: string }
  /** The call waits here for Kai's answer to that job, which is then voiced. */
  | { readonly kind: 'kai'; readonly job: Job };

/** A story's call: its lines in order, and Kai's replies by the job each `kai` cue names. */
export type Script = {
  readonly cues: readonly Cue[];
  readonly replies: Readonly<Record<Job, Reply>>;
  /** Who is on the call, in the order the grid shows them; Astrid and Kofi unless the script says. */
  readonly speakers?: readonly Person[];
};

/** The people on a script's call, by id, with their names. */
export const speakersOf = ({ speakers }: Pick<Script, 'speakers'>): [id: Person, name: string][] =>
  (speakers ?? (['astrid', 'kofi'] as const)).map((id) => [id, PEOPLE[id]]);

/**
 * The call. People name the space's contacts and companies the way they talk (a first name, part of a company's
 * name), which is what the entity extraction links. Only the two lines that ask Kai for something name it: any line
 * that does is handed to the agent.
 */
export const CALL: readonly Cue[] = [
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'Thanks for joining, Kofi. Before the board update I want to go through third quarter revenue.',
  },
  {
    kind: 'say',
    speaker: 'kofi',
    text: 'Sure. Northpine is still our largest account, and Grace Liu confirmed the renewal last week.',
  },
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'Good. What about Okapi? Nadia Petrov was not happy after the cache incident.',
  },
  {
    kind: 'say',
    speaker: 'kofi',
    text: 'Okapi paid the September invoice, but they dropped twelve seats. Lumen Biotech signed, which helps.',
  },
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'The Stripe receipts are all in my inbox. Kai, can you put together a report of third quarter sales by customer?',
  },
  {
    kind: 'say',
    speaker: 'kofi',
    text: 'While that is running: Meridian is still blocked on the security review. Ted Kowalski owes us the questionnaire.',
  },
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'I will chase Ted today. Vantage Aerospace started paying for the pilot in August, so that one is on track.',
  },
  { kind: 'kai', job: 'report' },
  {
    kind: 'say',
    speaker: 'astrid',
    text: 'Okapi is the one to watch. Kai, draft a note to Nadia about restoring those seats.',
  },
  {
    kind: 'say',
    speaker: 'kofi',
    text: 'Offer her the incident credit we discussed, and a call with Omar.',
  },
  { kind: 'kai', job: 'followUp' },
  { kind: 'say', speaker: 'astrid', text: 'Perfect. That is everything I needed. Thanks, both.' },
];

/** The product demo's call, as its story and the track renderer read it. */
export const SCRIPT: Script = { cues: CALL, replies: REPLIES };
