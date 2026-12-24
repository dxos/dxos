//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { Obj } from '@dxos/echo';
import { EID } from '@dxos/keys';
import { normalizeText } from '@dxos/markdown';
import { EMAIL_EXTRACTION_RULES, messageSource } from '@dxos/pipeline-email';
import { type ContentBlock, type Message } from '@dxos/types';

/** How one kind of source reads. */
export type Profile = {
  readonly kind: 'chat' | 'email';
  /** What the message says, or undefined when it says nothing (a reaction, an annotation, a tool's output). */
  readonly text: (message: Message.Message) => string | undefined;
  /** The conversation a message belongs to, which is what a companion asks the memory for. */
  readonly conversation: (subject: Obj.Unknown, message: Message.Message) => string;
  /** Guidance for the model beyond the default rules. */
  readonly rules: readonly string[];
  /** Another source id earlier versions stored the message's facts under; those are removed once it is read. */
  readonly formerSource?: (message: Message.Message) => string;
};

/** An object's absolute ECHO URI, the same whether it was loaded from a database or a feed. */
export const uriOf = (subject: Obj.Unknown, id: string = subject.id): string => {
  const db = Obj.getDatabase(subject);
  const entityId = EID.getEntityId(EID.make({ entityId: id }));
  return db && entityId ? EID.make({ spaceId: db.spaceId, entityId }) : Obj.getURI(subject);
};

const spokenBlocks = (message: Message.Message): ContentBlock.Text[] =>
  message.sender.role === 'tool'
    ? []
    : message.blocks.filter(
        (block): block is ContentBlock.Text => block._tag === 'text' && block.disposition !== 'synthetic',
      );

const spokenText = (message: Message.Message): string | undefined =>
  spokenBlocks(message)
    .map(({ text }) => text)
    .join('\n')
    .trim() || undefined;

/** One body of an email, whose text blocks are the same body in several formats; HTML only when there is no other. */
const emailBody = (message: Message.Message): string | undefined => {
  const blocks = spokenBlocks(message);
  const body =
    blocks.find(({ mimeType }) => mimeType === 'text/markdown') ??
    blocks.find(({ mimeType }) => mimeType === 'text/plain');
  if (body) {
    return body.text;
  }
  const untyped = blocks.filter(({ mimeType }) => mimeType === undefined);
  if (untyped.length > 0) {
    return untyped.map(({ text }) => text).join('\n');
  }
  const html = blocks.find(({ mimeType }) => mimeType === 'text/html');
  return html && normalizeText(html.text);
};

/** Whether facts are read from the message; an assistant's reply is context, not something a person claimed. */
export const isSource = (message: Message.Message): boolean => message.sender.role !== 'assistant';

/** A Composer or synced Discord channel, or a comment thread: the whole feed is one conversation. */
export const chat: Profile = {
  kind: 'chat',
  text: spokenText,
  conversation: (subject) => uriOf(subject),
  rules: [
    'Attribute a first-person statement ("I am working on…", "we decided…", "we will ship…") to the message\'s author as subject, so a decision or commitment stated with "we" is kept, not omitted.',
    'A decision is predicate "decided" with what was decided as the object: "we decided to ship offline mode" => subject the author, predicate "decided", object "ship offline mode".',
  ],
};

/** "On …, Alice wrote:", as mail clients write it in the languages they are most used in. */
const ATTRIBUTION =
  /^(?:On|Le|Am|El|Il|Em|Op) [^\n]{4,200}(?:\n[^\n]{0,200})?(?:\bwrote|\ba écrit|\bescribió|\bha scritto|\bescreveu|\b(?:schrieb|schreef)\b[^\n]{0,200}) ?:[ \t]*$/m;
/** What Outlook and forwarded messages put above the text they repeat. */
const REPEATED_MESSAGE = [
  /^-{2,} ?Original Message ?-{2,}[ \t]*$/im,
  /^\*{0,2}(?:From|Von|De|Da|Van) ?:[^\n]*\n\s*\*{0,2}(?:Sent|Date|Gesendet|Datum|Envoyé|Enviado|Fecha|Inviato|Data|Verzonden) ?:/m,
];
const SIGNATURE = /^-- ?$/m;

/** An email's own words: without the thread it quotes, which was read from its own messages, or the signature. */
export const stripQuoted = (text: string): string => {
  let body = text.replace(/\r\n/g, '\n');
  for (const pattern of REPEATED_MESSAGE) {
    const repeated = pattern.exec(body);
    if (repeated) {
      body = body.slice(0, repeated.index);
    }
  }
  const attribution = ATTRIBUTION.exec(body);
  if (attribution) {
    const quoted = body.slice(attribution.index + attribution[0].length);
    // A reply written below its quote follows lines marked `>`; without the marks nothing tells the two apart.
    body = body.slice(0, attribution.index) + (/^\s*>/.test(quoted) ? quoted : '');
  }
  body = body.replace(/^[ \t]*>.*$/gm, '');
  const signature = SIGNATURE.exec(body);
  return (signature ? body.slice(0, signature.index) : body).replace(/\n{3,}/g, '\n\n').trim();
};

/** A mailbox: each email thread is its own conversation. */
export const email: Profile = {
  kind: 'email',
  text: (message) => {
    const body = emailBody(message);
    return body === undefined ? undefined : stripQuoted(body) || undefined;
  },
  conversation: (subject, message) => `${uriOf(subject)}#${encodeURIComponent(message.threadId ?? message.id)}`,
  rules: EMAIL_EXTRACTION_RULES,
  formerSource: messageSource,
};
