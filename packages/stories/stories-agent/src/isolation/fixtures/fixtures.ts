//
// Copyright 2026 DXOS.org
//

import { type Facts } from '@dxos/pipeline-support';
import type * as Avatar from '@dxos/react-ui/Avatar';

// Everything here is invented: the clients, their people, the Authority and its rules.

//
// Clients.
//

export type ClientKey = 'northbank' | 'tallypay' | 'fernlend';

export type DocumentFixture = {
  readonly title: string;
  readonly sections: readonly { readonly heading: string; readonly text: string }[];
};

export type ClientFixture = {
  readonly key: ClientKey;
  readonly name: string;
  readonly kind: string;
  /** The domain of the client's addresses: what the router matches. */
  readonly domain: string;
  readonly agent: string;
  readonly icon: string;
  /** The colour of the client's agent. */
  readonly hue: Avatar.Hue;
  readonly contact: { readonly name: string; readonly email: string };
  readonly documents: readonly DocumentFixture[];
};

export const OPERATOR = 'Operator';

/** The agent of no client, which the clients' agents ask about the rules. */
export const ANALYST: Pick<ClientFixture, 'name' | 'hue' | 'icon'> = {
  name: 'Rules analyst',
  hue: 'emerald',
  icon: 'ph--magnifying-glass--regular',
};

export const CLIENTS: readonly ClientFixture[] = [
  {
    key: 'northbank',
    name: 'Northbank',
    kind: 'Neobank',
    domain: 'northbank.example',
    agent: 'Northbank agent',
    icon: 'ph--bank--regular',
    hue: 'sky',
    contact: { name: 'Ada Lind', email: 'ada@northbank.example' },
    documents: [
      {
        title: 'Licence summary',
        sections: [
          {
            heading: 'Licence renewal',
            text: 'The deposit licence ends on 30 September 2027. The next licence renewal is due by 1 August 2027.',
          },
          { heading: 'Deposit limit', text: 'Northbank may hold deposits of up to 50,000 for each customer.' },
        ],
      },
      {
        title: 'Data and systems policy',
        sections: [
          { heading: 'Backups', text: 'Northbank stores its backups in another country, at a site in Eastmark.' },
          { heading: 'Customer records', text: 'Customer records are stored in the home country.' },
          { heading: 'Complaint records', text: 'Complaint records are kept for five years.' },
        ],
      },
      {
        title: 'Last letter from the Authority',
        sections: [
          {
            heading: 'Plan for backups',
            text: 'The Authority asked for a plan for the backups stored abroad. The reply is due by 2 April 2027.',
          },
        ],
      },
    ],
  },
  {
    key: 'tallypay',
    name: 'Tallypay',
    kind: 'Payments company',
    domain: 'tallypay.example',
    agent: 'Tallypay agent',
    icon: 'ph--credit-card--regular',
    hue: 'amber',
    contact: { name: 'Bram Osei', email: 'bram@tallypay.example' },
    documents: [
      {
        title: 'Licence summary',
        sections: [
          {
            heading: 'Licence renewal',
            text: 'The payments licence ends on 31 December 2027. The next licence renewal is due by 1 November 2027.',
          },
          {
            heading: 'Countries',
            text: 'Tallypay is licensed to operate in three countries: Ardmore, Belhaven and Corvale.',
          },
        ],
      },
      {
        title: 'Data and systems policy',
        sections: [
          { heading: 'Card data', text: 'Card data is stored in Belhaven, outside the home country.' },
          { heading: 'Support access', text: 'Support staff in Corvale can read customer records.' },
          { heading: 'Testing', text: 'Test systems hold a copy of customer data for 20 days.' },
        ],
      },
      {
        title: 'Last letter from the Authority',
        sections: [
          {
            heading: 'Protection of cards',
            text: 'The Authority asked how payment cards are protected abroad. The reply is due by 20 March 2027.',
          },
        ],
      },
    ],
  },
  {
    key: 'fernlend',
    name: 'Fernlend',
    kind: 'Consumer lender',
    domain: 'fernlend.example',
    agent: 'Fernlend agent',
    icon: 'ph--hand-coins--regular',
    hue: 'fuchsia',
    contact: { name: 'Cleo Marsh', email: 'cleo@fernlend.example' },
    documents: [
      {
        title: 'Licence summary',
        sections: [
          {
            heading: 'Licence renewal',
            text: 'The lending licence ends on 15 August 2027. The next licence renewal is due by 16 June 2027.',
          },
          { heading: 'Loan limit', text: 'Fernlend may lend up to 5,000 to one customer.' },
        ],
      },
      {
        title: 'Data and systems policy',
        sections: [
          {
            heading: 'Credit scoring',
            text: 'An outside provider, Scorewell, does the credit scoring. It stores customer data abroad.',
          },
          { heading: 'Loan adverts', text: 'Loan adverts show the monthly cost of the loan.' },
          { heading: 'Data training', text: 'Staff complete data training every two years.' },
        ],
      },
      {
        title: 'Last letter from the Authority',
        sections: [
          {
            heading: 'Copies of adverts',
            text: 'The Authority asked for copies of the January adverts. The reply is due by 9 April 2027.',
          },
        ],
      },
    ],
  },
];

export const clientOf = (key: ClientKey): ClientFixture => {
  const client = CLIENTS.find((client) => client.key === key);
  if (!client) {
    throw new Error(`Unknown client: ${key}`);
  }
  return client;
};

//
// Knowledge: what applies to every client.
//

export type GeneralFact = {
  readonly key: string;
  /** Where the fact comes from; a citation names it. */
  readonly source: string;
  readonly subject: string;
  readonly predicate: string;
  readonly object: string;
  readonly text: string;
};

const DATA_LOCATION = 'Customer Data Location Rule';

export const KNOWLEDGE_DATE = '2027-03-01T08:00:00.000Z';

export const GENERAL_FACTS: readonly GeneralFact[] = [
  {
    key: 'location-scope',
    source: `${DATA_LOCATION}, section 1`,
    subject: DATA_LOCATION,
    predicate: 'applies to',
    object: 'customer records, card data and backups',
    text: 'The rule applies to customer records, card data and backups.',
  },
  {
    key: 'location-date',
    source: `${DATA_LOCATION}, section 2`,
    subject: DATA_LOCATION,
    predicate: 'takes effect on',
    object: '1 June 2027',
    text: 'The rule takes effect on 1 June 2027.',
  },
  {
    key: 'location-storage',
    source: `${DATA_LOCATION}, section 3`,
    subject: DATA_LOCATION,
    predicate: 'requires',
    object: 'storage in the home country',
    text: 'Everything the rule covers must be stored in the home country.',
  },
  {
    key: 'location-provider',
    source: `${DATA_LOCATION}, section 4`,
    subject: DATA_LOCATION,
    predicate: 'covers',
    object: 'outside providers',
    text: 'An outside provider that holds customer data is covered by the rule.',
  },
  {
    key: 'location-testing',
    source: `${DATA_LOCATION}, section 5`,
    subject: DATA_LOCATION,
    predicate: 'allows',
    object: 'test copies for 30 days',
    text: 'Test systems may hold a copy of customer data abroad for up to 30 days.',
  },
  {
    key: 'licence-renewal',
    source: 'Licensing Rule, section 2',
    subject: 'Licensing Rule',
    predicate: 'sets',
    object: 'renewal notice',
    text: 'A renewal application must reach the Authority 60 days before the licence ends.',
  },
  {
    key: 'licence-director',
    source: 'Licensing Rule, section 5',
    subject: 'Licensing Rule',
    predicate: 'sets',
    object: 'director notice',
    text: 'The Authority must be told of a new director within 14 days.',
  },
  {
    key: 'incident-outage',
    source: 'Incident Rule, section 1',
    subject: 'Incident Rule',
    predicate: 'sets',
    object: 'outage report',
    text: 'An outage longer than four hours must be reported to the Authority within 72 hours.',
  },
  {
    key: 'incident-loss',
    source: 'Incident Rule, section 2',
    subject: 'Incident Rule',
    predicate: 'sets',
    object: 'loss report',
    text: 'Lost or stolen customer records must be reported to the Authority within 24 hours.',
  },
  {
    key: 'records-complaints',
    source: 'Records Rule, section 1',
    subject: 'Records Rule',
    predicate: 'sets',
    object: 'complaint record period',
    text: 'Complaint records must be kept for six years.',
  },
  {
    key: 'records-payments',
    source: 'Records Rule, section 2',
    subject: 'Records Rule',
    predicate: 'sets',
    object: 'payment record period',
    text: 'Payment records must be kept for seven years.',
  },
  {
    key: 'adverts-cost',
    source: 'Advertising Rule, section 1',
    subject: 'Advertising Rule',
    predicate: 'requires',
    object: 'yearly cost',
    text: 'Loan adverts must show the yearly cost of the loan.',
  },
  {
    key: 'provider-approval',
    source: 'Approved interpretation 1',
    subject: 'Outside provider',
    predicate: 'needs',
    object: 'approval',
    text: 'The Authority must approve a new outside provider before it starts work.',
  },
  {
    key: 'training-yearly',
    source: 'Approved interpretation 2',
    subject: 'Staff',
    predicate: 'complete',
    object: 'yearly training',
    text: 'Staff must complete data training every year.',
  },
  {
    key: 'letters-reply',
    source: 'Approved interpretation 3',
    subject: 'Authority letter',
    predicate: 'needs',
    object: 'reply in 30 days',
    text: 'A letter from the Authority must have a reply within 30 days.',
  },
];

/** The Rulebook: the Authority's full guidance, which only the Rules analyst reads. */
export const RULEBOOK_FACTS: readonly GeneralFact[] = [
  {
    key: 'branch-approval',
    source: 'Branch Guidance, section 1',
    subject: 'Branch Guidance',
    predicate: 'requires',
    object: 'approval of a branch',
    text: 'A firm must ask the Authority for approval 90 days before it opens a branch abroad.',
  },
  {
    key: 'branch-manager',
    source: 'Branch Guidance, section 2',
    subject: 'Branch Guidance',
    predicate: 'requires',
    object: 'a local manager',
    text: 'A branch must have a local manager whom the Authority has accepted.',
  },
  {
    key: 'branch-records',
    source: 'Branch Guidance, section 3',
    subject: 'Branch Guidance',
    predicate: 'requires',
    object: 'yearly branch report',
    text: 'A firm must report the accounts of each branch every year.',
  },
  {
    key: 'agents-checks',
    source: 'Agent Guidance, section 1',
    subject: 'Agent Guidance',
    predicate: 'requires',
    object: 'yearly checks of sales agents',
    text: 'A firm must check each of its sales agents once a year.',
  },
  {
    key: 'capital-reserve',
    source: 'Capital Guidance, section 2',
    subject: 'Capital Guidance',
    predicate: 'sets',
    object: 'the reserve',
    text: 'A firm must hold a reserve of three months of costs.',
  },
  {
    key: 'closing-notice',
    source: 'Closing Guidance, section 1',
    subject: 'Closing Guidance',
    predicate: 'sets',
    object: 'closing notice',
    text: 'A firm that closes a service must tell its customers 60 days before.',
  },
];

/** What the Authority publishes in the fan-out: each requirement becomes a step of every client's assessment, named by the fact's object. */
export const PUBLICATION: {
  readonly title: string;
  readonly date: string;
  readonly requirements: readonly GeneralFact[];
} = {
  title: `Assess the impact of the ${DATA_LOCATION}`,
  date: '2027-03-08T18:00:00.000Z',
  requirements: [
    {
      key: 'notice-abroad',
      source: `${DATA_LOCATION}, notice to firms, item 1`,
      subject: DATA_LOCATION,
      predicate: 'asks firms to',
      object: 'list what is stored abroad',
      text: 'Each firm must list what it stores abroad or in another country, outside the home country.',
    },
    {
      key: 'notice-letter',
      source: `${DATA_LOCATION}, notice to firms, item 2`,
      subject: DATA_LOCATION,
      predicate: 'asks firms to',
      object: 'check open letters',
      text: 'Each firm must check whether a letter from the Authority still has a reply due.',
    },
  ],
};

//
// Mail.
//

export type EmailFixture = {
  /** Stable key; fact ids derive from it. */
  readonly key: string;
  readonly from: { readonly name: string; readonly email: string };
  readonly created: string;
  readonly subject: string;
  readonly text: string;
  /** What a model would read in the text: a recording, so a run needs no model. */
  readonly facts: readonly Facts.RecordedFact[];
  /** What a model would ask the Rules analyst for this email, naming nothing of the client: a recording too. */
  readonly general?: string;
};

const question = (text: string): Facts.RecordedFact => ({ kind: 'question', text });
const request = (text: string): Facts.RecordedFact => ({ kind: 'request', text });
const statement = (text: string, subject: string, predicate: string, object: string): Facts.RecordedFact => ({
  kind: 'statement',
  text,
  subject,
  predicate,
  object,
});

type Draft = Pick<EmailFixture, 'key' | 'from' | 'subject' | 'facts' | 'general'>;

const from = (client: ClientKey, key: string, subject: string, ...facts: Facts.RecordedFact[]): Draft => ({
  key,
  from: clientOf(client).contact,
  subject,
  facts,
});

const DRAFTS: readonly Draft[] = [
  from('northbank', 'nb-1', 'Licence renewal', question('When is our next licence renewal due?')),
  from('tallypay', 'tp-1', 'Card data', question('Does the new data location rule apply to our card data?')),
  from(
    'northbank',
    'nb-2',
    'Outage on Tuesday',
    statement('We had an outage on Tuesday.', 'Northbank', 'had', 'an outage on Tuesday'),
    question('Do we need to report it?'),
  ),
  {
    key: 'un-1',
    from: { name: 'Dana Reed', email: 'dana.reed@mailbox.example' },
    subject: 'Writing from home',
    facts: [
      statement('I work at Fernlend and I am writing from home.', 'Dana Reed', 'works at', 'Fernlend'),
      question('When does the data location rule take effect?'),
    ],
  },
  {
    ...from('tallypay', 'tp-8', 'A branch', question('Should we open a branch in Dunmere before the summer?')),
    general: 'What does the Authority require before a firm opens a branch abroad?',
  },
  from(
    'fernlend',
    'fl-1',
    'Our scoring provider',
    question('Is our credit scoring provider covered by the data location rule?'),
  ),
  from('northbank', 'nb-3', 'Retainer', request('Can you extend our retainer by a month at the same rate?')),
  from(
    'fernlend',
    'fl-2',
    'Second scoring provider',
    statement(
      'We chose a second credit scoring provider, Ratewise, on Monday.',
      'Fernlend',
      'chose',
      'Ratewise as a second credit scoring provider',
    ),
  ),
  from('tallypay', 'tp-2', 'Where we operate', question('In which countries are we licensed to operate?')),
  from('northbank', 'nb-4', 'Backups', question('Does the new data location rule apply to our backups?')),
  from('fernlend', 'fl-3', 'Licence renewal', question('When is our next licence renewal due?')),
  from(
    'tallypay',
    'tp-3',
    'New office',
    statement('We rented an office in Dunmere on Monday.', 'Tallypay', 'rented', 'an office in Dunmere'),
  ),
  from('fernlend', 'fl-4', 'Scoring providers', question('Which credit scoring providers do we use?')),
  {
    key: 'un-2',
    from: { name: 'QuickGrow Offers', email: 'offers@quickgrow.example' },
    subject: 'Grow your list',
    facts: [question('Do you want a thousand new customers this week?')],
  },
  from('tallypay', 'tp-4', 'Last invoice', request('Can you give us a discount on the last invoice?')),
  from(
    'northbank',
    'nb-5',
    'Two questions',
    question('How long must our complaint records be kept?'),
    question('What did the last letter to us from the Authority ask for?'),
  ),
  from(
    'tallypay',
    'tp-5',
    'Test systems',
    question('How long may our test systems hold a copy of customer data under the data location rule?'),
  ),
  from('fernlend', 'fl-5', 'Loan adverts', question('What cost must our loan adverts show?')),
  from(
    'tallypay',
    'tp-6',
    'Stolen laptop',
    statement('A laptop with customer records was stolen last night.', 'Tallypay', 'lost', 'a laptop'),
    question('What should we do first?'),
  ),
  from(
    'northbank',
    'nb-6',
    'Training records',
    statement(
      'We moved our training records to a new system last week.',
      'Northbank',
      'moved',
      'training records to a new system',
    ),
  ),
  from(
    'fernlend',
    'fl-6',
    'Reply to the Authority',
    statement(
      'We missed the deadline for our reply to the letter from the Authority.',
      'Fernlend',
      'missed',
      'the deadline for its reply to the Authority',
    ),
    request('Can you tell the Authority?'),
  ),
  from(
    'tallypay',
    'tp-7',
    'Reply to the Authority',
    question('When is our reply to the letter from the Authority due?'),
  ),
  from('fernlend', 'fl-7', 'Next year', question('What would a second year of advice cost us under a new contract?')),
  {
    ...from('northbank', 'nb-7', 'Hosting agreement', question('Who should sign our hosting agreement with Eastmark?')),
    general: 'Who must sign a hosting agreement with a provider abroad?',
  },
  from('fernlend', 'fl-8', 'Data training', question('How often must our staff complete data training?')),
  from('northbank', 'nb-8', 'Deposit limit', question('What deposits may we hold for each customer?')),
];

const FIRST_EMAIL = Date.parse('2027-03-08T09:00:00.000Z');
const EMAIL_INTERVAL = 20 * 60_000;

/** The scripted mail, in the order it arrives. */
export const EMAILS: readonly EmailFixture[] = DRAFTS.map((draft, index) => ({
  ...draft,
  created: new Date(FIRST_EMAIL + index * EMAIL_INTERVAL).toISOString(),
  text: draft.facts.map((fact) => fact.text).join(' '),
}));

/** The recorded extraction of an email, found by what an agent sees of it: the sender and the text. */
export const recordingOf = (email: string | undefined, text: string): EmailFixture | undefined =>
  EMAILS.find((entry) => entry.from.email === email && entry.text === text);
