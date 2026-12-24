//
// Copyright 2026 DXOS.org
//

import { ScriptedLanguageModel } from '@dxos/ai/testing';

import { type ScriptedResponder } from '../demo.ts';

/**
 * The outline after each line that changes it, by words of that line. Condensed from what the real model wrote for this
 * call; `{…}` is a name the space knows, which becomes a link when the request offers it as a candidate.
 */
const makeOutlines = (): readonly (readonly [heard: string, outline: string])[] => {
  const billing: string[] = [];
  const cache: string[] = [];
  const decisions: string[] = [];
  const actions: string[] = [];
  const section = (title: string, points: readonly string[]) =>
    points.length > 0 ? [`- ${title}`, ...points.map((point) => `  - ${point}`)] : [];
  const outline = () =>
    [
      ...section('Usage billing launch', billing),
      ...section('Cache version two', cache),
      ...section('Decisions', decisions),
      ...section('Action items', actions),
    ].join('\n');
  const after = (heard: string, change: () => void) => {
    change();
    return [heard, outline()] as const;
  };

  return [
    after('second of November', () => {
      billing.push('{Billing migration plan} moves every account to usage pricing on 2 November');
    }),
    after('tight for Northpine', () => {
      billing.push("Tight for {Northpine Robotics}: {Grace Liu} needs 30 days' written notice");
    }),
    after('November sixteenth', () => {
      billing[0] = '{Billing migration plan} moves every account to usage pricing on 16 November';
      billing[1] = "{Grace Liu} at {Northpine Robotics} needs 30 days' written notice";
      decisions.push('Usage billing starts 16 November, for everyone');
    }),
    after('I will update the billing', () => {
      actions.push('[ ] {Lucía Ferreira}: update the {Billing migration plan} today');
    }),
    after('count storage twice', () => {
      billing.push('Storage is counted twice when a cache entry is rewritten; {June Okonkwo} has a fix in review');
    }),
    after('six hundred dollars last month', () => {
      billing.push('The error is about 4%: {Okapi Payments} would have been overcharged $600 last month');
    }),
    after('nobody is billed', () => {
      decisions.push('Nobody is billed until the storage fix is verified');
      actions.push('[ ] {Omar Haddad}: check the fix against the September data of {Okapi Payments}');
    }),
    after('numbers by Thursday', () => {
      actions[1] = '[ ] {Omar Haddad}: check the fix against the September data of {Okapi Payments} by Thursday';
    }),
    after('Nine teams', () => {
      cache.push('9 teams are in the beta; the hit rate rose from 71% to 88%');
    }),
    after('Under load it drops', () => {
      cache.push('Reads are solid, but under load eviction drops hot entries and latency doubles');
    }),
    after('has a light load', () => {
      cache.push(
        'Eviction blocks general availability',
        '{Meridian Health Data} has a light load and could start this week',
      );
    }),
    after('Meridian gets it this week', () => {
      cache.splice(2);
      decisions.push(
        '{Meridian Health Data} gets the cache this week; general availability waits for the eviction fix',
      );
      actions.push('[ ] {Omar Haddad}: switch the cache on for {Meridian Health Data} this week');
    }),
    after('keep them apart', () => {
      decisions.push('Billing and the cache are announced separately');
      actions.push('[ ] {Lucía Ferreira}: draft the billing email');
    }),
    after('gets a draft to read', () => {
      actions[3] = '[ ] {Lucía Ferreira}: draft the billing email for {Kofi Mensah} to read by Wednesday';
    }),
    after('four hundred dollars, not', () => {
      billing[3] = 'The error is about 4%: {Okapi Payments} would have been overcharged $400 last month';
    }),
    after('worth a credit', () => {
      actions.push('[ ] {Kofi Mensah}: call {Nadia Petrov} this afternoon about a credit');
    }),
    after('Meridian is switched on', () => {
      actions[2] = '[x] {Omar Haddad}: switch the cache on for {Meridian Health Data} this week';
    }),
  ];
};

const OUTLINES = makeOutlines();

/** How the instructions of a summary request open; the request also names the tool when it is to edit. */
const SUMMARY = 'You keep the live notes of a meeting';
const EDIT_TOOL = 'edit_outline';

/** The outline with its names linked to the ids the request lists for them (`c1 person "Omar Haddad"`). */
const link = (outline: string, system: string): string => {
  const ids = new Map([...system.matchAll(/^(c\d+) .*?"([^"]+)"/gm)].map(([, id, name]) => [name, id]));
  return outline.replace(/\{([^}]+)\}/g, (_, name: string) => {
    const id = ids.get(name);
    return id ? `[${name}](${id})` : name;
  });
};

const messagesOf = ({ prompt }: ScriptedLanguageModel.ScriptedRequest, role: 'user' | 'assistant'): string[] =>
  prompt.content.flatMap((message) =>
    message.role === role && (message.role === 'user' || message.role === 'assistant')
      ? [message.content.map((part) => (part.type === 'text' ? part.text : '')).join('')]
      : [],
  );

/** Answers the summary's requests, of either strategy, with the outline as it stands after the last line said. */
export const makeSummarizer = (): ScriptedResponder => (request) => {
  const { system } = request;
  if (!system.includes(SUMMARY)) {
    return undefined;
  }

  const said = messagesOf(request, 'user').at(-1) ?? '';
  const outline = OUTLINES.findLast(([heard]) => said.includes(heard))?.[1];
  const next = outline === undefined ? undefined : link(outline, system);
  if (!system.includes(EDIT_TOOL)) {
    const last = messagesOf(request, 'assistant').at(-1);
    return { parts: [ScriptedLanguageModel.text(next ?? last ?? '-')], delay: '1 second' };
  }

  const current = /<outline>\n([\s\S]*?)\n<\/outline>/.exec(said)?.[1] ?? '';
  return {
    parts:
      next === undefined || next === current
        ? [ScriptedLanguageModel.text('ok')]
        : [ScriptedLanguageModel.toolCall(EDIT_TOOL, { edits: [{ oldString: current, newString: next }] })],
    delay: '1 second',
  };
};
