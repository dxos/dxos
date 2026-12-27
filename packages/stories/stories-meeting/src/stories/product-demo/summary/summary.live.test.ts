//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DirectAiServiceLayer } from '@dxos/ai/testing';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { EntityId } from '@dxos/keys';
import { Cursor } from '@dxos/link';
import { Pipeline } from '@dxos/pipeline';
import { SummaryStage, TranscriptFeed, Workspace } from '@dxos/pipeline-transcription/meeting';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { Text } from '@dxos/schema';
import { Organization, Outline, Person, Transcript } from '@dxos/types';

import { PEOPLE } from '../script.ts';
import { CALL } from './script.ts';

// The demo's call summarized by the real model, line by line as it is said, once with each strategy. It costs a few
// cents, so it runs only when asked:
//   DX_LIVE_SUMMARY=<out dir> npx vitest run --project node src/stories/product-demo/summary/summary.live.test.ts
// Every outline is written to <out dir>/<strategy>.md in order, under the lines it follows and how long it took.
const OUT = process.env.DX_LIVE_SUMMARY;

/** Characters said a second, and the pause after a line: which lines arrive while a request is in flight. */
const SPEECH_RATE = 15;
const GAP = 0.45;

const TYPES = [
  Cursor.Cursor,
  Feed.Feed,
  Markdown.Document,
  Organization.Organization,
  Outline.Outline,
  Person.Person,
  Text.Text,
  Transcript.Transcript,
  Transcript.TranscriptEntry,
];

const PERSONS = [
  ...Object.values(PEOPLE),
  'June Okonkwo',
  'Grace Liu',
  'Nadia Petrov',
  'Ted Kowalski',
  'Felix Andersen',
  'Marcus Bell',
];
const ORGANIZATIONS = ['Northpine Robotics', 'Okapi Payments', 'Meridian Health Data', 'Stripe', 'Alien Labs'];
const DOCUMENTS = ['Billing migration plan', 'Remote cache v2 design', 'Cairn 1.8 release notes', 'Offsite agenda'];

describe.skipIf(!OUT)('Meeting outline (live)', () => {
  it.live.each(['rewrite', 'edit'] as const)(
    '%s keeps the outline of the demo call',
    (strategy) =>
      Effect.gen(function* () {
        yield* Effect.forEach(PERSONS, (fullName) => Database.add(Obj.make(Person.Person, { fullName })));
        yield* Effect.forEach(ORGANIZATIONS, (name) => Database.add(Obj.make(Organization.Organization, { name })));
        yield* Effect.forEach(DOCUMENTS, (name) => Database.add(Markdown.make({ name })));
        const outline = yield* Database.add(Outline.make({ name: 'Summary' }));
        const feed = yield* Database.add(Feed.make());
        const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(feed) }));
        const content = yield* Database.load(outline.content);

        let clock = 0;
        const pending = CALL.flatMap((cue) => {
          if (cue.kind !== 'say') {
            return [];
          }
          clock += cue.text.length / SPEECH_RATE + GAP;
          return [{ at: clock, name: PEOPLE[cue.speaker], text: cue.text }];
        });

        const report: string[] = [];
        const times: number[] = [];
        let now = 0;
        while (pending.length > 0) {
          // The clock is the call's: idle until the next line, then moved by what each request really took.
          now = Math.max(now, pending[0].at);
          const due = pending.splice(0, pending.filter(({ at }) => at <= now).length);
          yield* Feed.append(
            feed,
            due.map(({ at, name, text }) =>
              Transcript.makeEntry({
                _tag: 'utterance',
                id: EntityId.random(),
                final: true,
                text,
                start: Math.round(at * 1_000),
                speaker: { id: name, actor: { name } },
              }),
            ),
          );
          yield* Database.flush({ indexes: true });
          const started = performance.now();
          const transcript = yield* TranscriptFeed.open({ feed: Ref.make(feed), cursor: Ref.make(cursor) });
          const workspace = yield* Workspace.load();
          yield* TranscriptFeed.lines(transcript).pipe(
            SummaryStage[strategy]({ transcript, workspace, outline }),
            Pipeline.run(),
            TranscriptFeed.commit(transcript),
          );
          const took = (performance.now() - started) / 1_000;
          times.push(took);
          now += took;
          report.push(
            `## ${now.toFixed(1)} s (took ${took.toFixed(1)} s)\n\n${due.map(({ name, text }) => `> ${name}: ${text}`).join('\n')}\n\n${content.content}\n`,
          );
        }

        const sorted = times.toSorted((left, right) => left - right);
        const total = times.reduce((sum, time) => sum + time, 0);
        report.unshift(
          `# ${strategy}: ${times.length} updates, median ${sorted[Math.floor(sorted.length / 2)].toFixed(1)} s, max ${sorted[sorted.length - 1].toFixed(1)} s, total ${total.toFixed(0)} s\n`,
        );
        mkdirSync(OUT ?? '', { recursive: true });
        writeFileSync(join(OUT ?? '', `${strategy}.md`), report.join('\n'));
      }).pipe(Effect.provide(Layer.merge(TestDatabaseLayer({ types: TYPES }), DirectAiServiceLayer))),
    4 * 60 * 1_000,
  );
});
