//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, EID, Feed, type Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { type Actor, Message, Organization, Person } from '@dxos/types';
import { trim } from '@dxos/util';

import { Mailbox } from '#types';

const SUBJECT = 'Meridian paid plan proposal';

const HOUR = 60 * 60 * 1000;

/** An inline markdown link to an object, which the summary viewer draws as a chip with a hover card. */
const link = (label: string, object: Obj.Unknown) => `[${label}](${EID.make({ entityId: object.id })})`;

const actorFor = (person: Person.Person): Actor.Actor => ({
  role: 'user',
  name: person.fullName,
  email: person.emails?.[0]?.value,
  contact: Ref.make(person),
});

const address = (person: Person.Person) => `${person.fullName} <${person.emails?.[0]?.value}>`;

/**
 * Seeds a mailbox holding one customer thread (adapted from plugin-debug's Alien Labs space template) and a
 * generated summary of it, filed in the mailbox's annotation feed against the newest message. The summary links
 * the people, organizations and documents it mentions as ECHO objects, so each renders as a chip with a card
 * on hover.
 */
export const initializeSummarizedThread = async (db: Database.Database): Promise<Mailbox.Mailbox> => {
  const alienLabs = db.add(
    Organization.make({
      name: 'Alien Labs',
      website: 'https://alienlabs.io',
      description: 'Makers of Cairn, a remote build cache.',
    }),
  );
  const meridian = db.add(
    Organization.make({
      name: 'Meridian Health Data',
      status: 'qualified',
      website: 'https://meridianhealthdata.com',
      description: 'Enterprise trial. Paid plan blocked on their vendor security review.',
    }),
  );

  const person = (fullName: string, email: string, jobTitle: string, organization: Organization.Organization) =>
    db.add(
      Person.make({
        fullName,
        jobTitle,
        emails: [{ label: 'Work', value: email }],
        organization: Ref.make(organization),
      }),
    );
  const lucia = person('Lucía Ferreira', 'lucia@alienlabs.io', 'Product Manager', alienLabs);
  const astrid = person('Astrid Holm', 'astrid@alienlabs.io', 'Engineering Manager', alienLabs);
  const aisha = person('Aisha Bello', 'aisha.bello@meridianhealthdata.com', 'Head of Platform', meridian);
  const kenji = person('Kenji Moreau', 'kenji.moreau@meridianhealthdata.com', 'Compliance Officer', meridian);

  const orderForm = db.add(
    Markdown.make({
      name: 'Meridian order form',
      content: trim`
        # Meridian order form

        - Plan: Enterprise, $40 a seat per month, billed annually.
        - Seats: 60 at signature, ramping to 90 by June at the same rate, prorated monthly.
        - Clause 7: Alien Labs delivers its SOC 2 Type I report within 60 days of signature.
      `,
    }),
  );
  const soc2 = db.add(
    Markdown.make({
      name: 'SOC 2 Type I readiness',
      content: trim`
        # SOC 2 Type I readiness

        The auditor's fieldwork is booked; the report date is the one open dependency for the Meridian order form.
      `,
    }),
  );

  // The newest message is an hour old, so the thread reads as current and the summary follows it.
  const now = Date.now();
  const mail: { from: Person.Person; to: Person.Person[]; cc: Person.Person[]; hoursAgo: number; body: string }[] = [
    {
      from: lucia,
      to: [aisha],
      cc: [astrid, kenji],
      hoursAgo: 44,
      body: trim`
        Aisha,

        Following Kenji's sign-off, here is our proposal for the paid plan: 60 seats on Enterprise at $40 a seat per month, $28,800 a year, billed annually. It includes SAML, audit-log export and the SOC 2 Type I report within the 60 days Kenji asked for.

        If you expect the trial to grow, we can price a ramp: seats added in the first year at the same rate, prorated monthly.

        The order form follows once you confirm the seat count.

        Lucía
      `,
    },
    {
      from: aisha,
      to: [lucia, astrid],
      cc: [kenji],
      hoursAgo: 20,
      body: trim`
        Lucía,

        60 to start, but two more teams join in Q2, so call it 90 by June. Please add the ramp. Procurement will also ask for the SOC 2 condition to be written into the order form rather than an email.

        Can we review it together next week before it goes to them?

        Aisha
      `,
    },
    {
      from: lucia,
      to: [aisha],
      cc: [astrid, kenji],
      hoursAgo: 1,
      body: trim`
        > Please add the ramp.

        Done: 60 seats now, up to 90 at the same rate, and the SOC 2 Type I delivery date as a clause in the order form. I've sent an invite for Wednesday to walk through it with you and Kenji.

        Lucía
      `,
    },
  ];

  const threadId = 'thread-meridian-paid-plan';
  const messages: Message.Message[] = [];
  for (const { from, to, cc, hoursAgo, body } of mail) {
    const parent = messages.at(-1);
    messages.push(
      Message.make({
        created: new Date(now - hoursAgo * HOUR).toISOString(),
        sender: actorFor(from),
        blocks: [{ _tag: 'text', text: body }],
        threadId,
        ...(parent ? { parentMessage: parent.id } : {}),
        properties: {
          subject: parent ? `Re: ${SUBJECT}` : SUBJECT,
          threadId,
          to: to.map(address).join(', '),
          cc: cc.map(address).join(', '),
        },
      }),
    );
  }

  const summary = trim`
    ${link('Lucía Ferreira', lucia)} has revised the ${link('Meridian order form', orderForm)} as ${link('Aisha Bello', aisha)} asked: 60 seats now with a ramp to 90 at the same rate, and the SOC 2 Type I delivery date written in as a contract clause. She has invited Aisha and ${link('Kenji Moreau', kenji)} to a Wednesday review before the form goes to ${link('Meridian Health Data', meridian)}'s procurement.

    **Key points**
    - Seat ramp added: 60 seats today, up to 90 by June, at $40 a seat per month on Enterprise.
    - The SOC 2 Type I condition from Kenji's sign-off is now clause 7 of the order form, not an email.
    - Review call set for Wednesday with Aisha and Kenji.

    **Asks and deadlines**
    - No ask of ${link('Astrid Holm', astrid)} in this thread. ${link('Alien Labs', alienLabs)} must deliver the SOC 2 Type I report within 60 days of signature.

    **Suggested next actions**
    - Confirm the auditor's report date in ${link('SOC 2 Type I readiness', soc2)} before Wednesday, since it is now contractual.
    - Update the Meridian deal: proposal sent with ramp, review on Wednesday.
  `;

  const mailbox = db.add(Mailbox.make());
  const feed = await mailbox.feed?.tryLoad();
  if (!feed) {
    throw new Error('Mailbox missing backing feed');
  }
  const annotations = Mailbox.findOrCreateAnnotations(mailbox, db);
  const newest = messages[messages.length - 1];
  await EffectEx.runAndForwardErrors(
    Effect.gen(function* () {
      yield* Feed.append(feed, messages);
      yield* Feed.append(annotations, [
        Mailbox.makeSummary({
          message: newest,
          text: summary,
          model: 'com.anthropic.model.claude-haiku-4-5.default',
          created: new Date(now - HOUR / 2).toISOString(),
        }),
      ]);
    }).pipe(Effect.provide(Database.layer(db))),
  );

  return mailbox;
};
