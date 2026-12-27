//
// Copyright 2026 DXOS.org
//

import { type Reply, type Script } from '../script.ts';

//
// One agent, three channels: every question is about DXOS, and every answer is in a document of the seeded space.
//

/** The meeting the call chapter plays in. */
export const MEETING_NAME = 'Plugin loading review';

/** The mailbox the support address delivers to, and the routine that drafts its replies. */
export const MAILBOX_NAME = 'Support inbox';
export const ROUTINE_NAME = 'Draft replies';

/** The session of Kai's the routine works in, so its work is on screen as a chat. */
export const EMAIL_CHAT_NAME = 'Kai: support inbox';

/** A question, the document of the space that answers it, and the answer Kai gives from it. */
export type Answer = {
  /** The name of the Markdown document Kai opens. */
  readonly doc: string;
  /** What Kai notes before it opens the document. */
  readonly reasoning: string;
};

/** The email that arrives in the support inbox. */
export const EMAIL = {
  sender: { name: 'Priya Raman', email: 'priya.raman@lumenbio.example' },
  subject: 'Lost my laptop: can I get my identity back?',
  body: [
    'Hi,',
    '',
    'My laptop was stolen last week, and it was the only device I used Composer on. Is there a way to get my identity and my spaces back on a new machine, or are they gone with the laptop?',
    '',
    'Thanks,',
    'Priya',
  ].join('\n'),
  doc: 'HALO',
  reasoning: 'Priya asks about recovering an identity. The HALO document covers identities, devices and recovery.',
  reply: [
    'Hi Priya,',
    '',
    'Sorry to hear about the laptop. Whether you can get the identity back depends on what was set up before:',
    '',
    '- If you registered a recovery code or a passkey, a new device can recover the identity. It asks EDGE for a challenge, signs it with the recovery key, and EDGE admits the new device. This needs a DXOS account.',
    '- If another device of yours is still signed in, start a device invitation there and redeem its code on the new machine. Your spaces then sync to it.',
    '- With neither, the keys were only on the laptop, and the identity cannot be recovered.',
    '',
    'Once you are back in, register a passkey so this cannot happen again.',
    '',
    'Source: the HALO document, sections "Recovery" and "Adding a device and inviting people".',
    '',
    'Kai',
  ].join('\n'),
} as const;

/** The Discord server the community asks in; the ids are invented snowflakes. */
export const DISCORD = {
  applicationId: '1300000000000000001',
  guildId: '1300000000000000002',
  channelId: '1300000000000000003',
  botUserId: '1300000000000000004',
  guild: 'DXOS Community',
  channel: 'help',
} as const;

export type DiscordAuthor = { readonly id: string; readonly name: string; readonly hue: string };

export const DISCORD_AUTHORS = {
  mira: { id: '1300000000000000011', name: 'mira.k', hue: 'bg-emerald-600' },
  jonas: { id: '1300000000000000012', name: 'jonas', hue: 'bg-amber-600' },
} as const satisfies Record<string, DiscordAuthor>;

/** What the channel already holds when the story opens. */
export const DISCORD_HISTORY: readonly { readonly author: DiscordAuthor; readonly text: string }[] = [
  { author: DISCORD_AUTHORS.jonas, text: 'Shipped my first plugin last night. The surface API is nice.' },
  { author: DISCORD_AUTHORS.mira, text: 'Nice! I am still getting two phones to sync on the train.' },
];

/** The question a community member asks Kai on Discord. */
export const DISCORD_QUESTION = {
  author: DISCORD_AUTHORS.mira,
  text: 'Kai, do two devices still sync if they are never online at the same time?',
  doc: 'MESH',
  reasoning: 'A question about sync between devices that are never online together. The MESH document covers it.',
  reply: [
    'Yes. A change leaves a device two ways: over direct links to peers in the space, and over its WebSocket to EDGE.',
    'EDGE keeps a copy and passes it on, so two devices that are never online together still sync.',
    'With EDGE replication off, changes wait on the device for the next direct link.',
    '(Source: the MESH document, "Offline devices and EDGE".)',
  ].join(' '),
} as const;

/** The document the call's question is answered from. */
export const CALL_ANSWER: Answer = {
  doc: 'Plugins',
  reasoning: 'They ask what happens to a slow plugin module. The Plugins document has a section on activation.',
};

export const REPLIES = {
  activation: {
    text: "A module that fails, or does not finish activating within 30 seconds, goes on the plugin manager's failed list, and its plugin is disabled. That is in the Plugins document, under Activation.",
    mention: 'the Plugins document',
    work: 12,
  },
} as const satisfies Record<string, Reply>;

/** The call: two people on a plugin's slow start, and one question for Kai. */
export const SCRIPT: Script = {
  cues: [
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'The importer plugin takes forever to start on my machine. Sometimes it never shows up at all.',
    },
    {
      kind: 'say',
      speaker: 'kofi',
      text: 'It loads a large index when it activates. I think the app gives up on it, but I do not know when.',
    },
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Kai, what happens when a plugin module takes too long to activate?',
    },
    {
      kind: 'say',
      speaker: 'kofi',
      text: 'If there is a limit, we should make that module lazy and load the index later.',
    },
    { kind: 'kai', job: 'activation' },
    { kind: 'say', speaker: 'astrid', text: 'Thirty seconds explains it. Let us make the index lazy.' },
  ],
  replies: REPLIES,
};
