//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { Obj, Ref } from '@dxos/echo';
import { Doc, applyEdits } from '@dxos/echo-doc';
import { invariant } from '@dxos/invariant';
import { addCanvasDrawing, canvasDrawingSchemas } from '@dxos/plugin-canvas/Architecture';
import * as CanvasPlugin from '@dxos/plugin-canvas/CanvasPlugin';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as DrawingOperation from '@dxos/plugin-illustrator/DrawingOperation';
import * as IllustratorPlugin from '@dxos/plugin-illustrator/IllustratorPlugin';

import { type ActorFlow, seedDocument } from '../actors/index.ts';

/**
 * Four people on one new document. Ada and Ben write their own sections, starting and stopping seconds apart so
 * their typing overlaps only in part; Cleo copy edits the typos they leave; Dev reads along, highlighting phrases and
 * opening comment threads, which Ben answers once his section is done. `diagramRequest` is Dev's comment on the line
 * about syncing.
 */
const makeMarkdownFlow = (diagramRequest: string): ActorFlow<void> => ({
  actors: [
    { name: 'Ada', hue: 'blue', role: 'Writing the overview' },
    { name: 'Ben', hue: 'amber', role: 'Writing the timeline', companions: ['comments'] },
    { name: 'Cleo', hue: 'emerald', role: 'Copy editing' },
    { name: 'Dev', hue: 'rose', role: 'Reviewing', companions: ['comments'] },
  ],
  document: { name: 'Launch notes' },
  seed: seedDocument({ name: 'Launch notes', content: '# Launch notes\n\n## Overview\n\n\n\n## Timeline\n\n' }),
  duration: 46_000,
  steps: [
    {
      actor: 0,
      name: 'Overview',
      run: async ({ actor }) => {
        await actor.pause(1_000);
        await actor.moveTo({ after: '## Overview\n\n' });
        await actor.type('Composer 1.0 brings real-time collaboration to every document in a space. ');
        await actor.pause(4_500);
        await actor.type('Teams can write, review and coment together without leaving teh editor. ');
        await actor.pause(3_000);
        await actor.type('Every change syncs peer to peer, so work continues offline and merges when you reconnect.');
      },
    },
    {
      actor: 1,
      name: 'Timeline',
      run: async ({ actor }) => {
        await actor.pause(6_500);
        await actor.moveTo({ end: true });
        await actor.type('The private beta opens on 4 November for existing spaces. ');
        await actor.pause(5_000);
        await actor.type('Public launch follows two weeks later, once we recieve feedback from the beta. ');
        await actor.pause(2_000);
        await actor.type('Mobile apps ship in the same release.');
      },
    },
    {
      actor: 1,
      name: 'Answers',
      run: async ({ actor }) => {
        await actor.pause(2_500);
        await actor.reply('private beta', 'Design partners first, then every team on the waitlist.');
        await actor.pause(4_000);
        await actor.reply('Mobile apps', 'Yes: iOS is in review and Android follows the same week.');
      },
    },
    {
      actor: 2,
      name: 'Corrections',
      run: async ({ actor }) => {
        await actor.pause(16_000);
        await actor.waitFor('coment together');
        await actor.replace('coment', 'comment');
        await actor.waitFor('teh editor');
        await actor.pause(2_500);
        await actor.replace('teh editor', 'the editor');
        await actor.waitFor('recieve');
        await actor.pause(3_000);
        await actor.replace('recieve', 'receive');
        await actor.waitFor('two weeks later');
        await actor.pause(2_000);
        await actor.replace('two weeks later', 'a fortnight later');
      },
    },
    {
      actor: 3,
      name: 'Review',
      run: async ({ actor }) => {
        await actor.pause(18_000);
        await actor.waitFor('private beta');
        await actor.comment('private beta', 'Which spaces are in the first cohort?');
        await actor.pause(5_000);
        await actor.waitFor('peer to peer');
        await actor.comment('peer to peer', diagramRequest);
        await actor.pause(4_000);
        await actor.waitFor('Mobile apps');
        await actor.comment('Mobile apps', 'Is this still on track?');
      },
    },
  ],
});

export const markdownFlow = makeMarkdownFlow('A diagram would help here.');

/** The diagram's name, which its embed is labelled with. */
export const DIAGRAM_NAME = 'Sync';

/** What Kai answers once the diagram is in the document. */
export const DIAGRAM_REPLY = 'I added a diagram under the overview.';

/** Boxes on the canvas's 64px major grid, so that every edge lands on a grid line. */
const DIAGRAM_SOURCE = [
  'diagram box=128x128',
  'node laptop "Laptop"',
  'node phone "Phone" right-of laptop',
  'node desktop "Desktop" right-of phone',
  'edge laptop <-> phone',
  'edge phone <-> desktop',
].join('\n');

/** Stands in for the assistant with no model, but makes the drawing and edits the document as the assistant does. */
const diagramAgent: AppCapabilities.CommentsAgentRunner = {
  run: ({ subject, onStatus }) =>
    Effect.gen(function* () {
      const db = Obj.getDatabase(subject);
      invariant(db && Obj.instanceOf(Markdown.Document, subject), 'the comment is not on a stored document');
      onStatus?.('Drawing the diagram…');
      const drawing = addCanvasDrawing(db, { name: DIAGRAM_NAME, commands: [] });
      const { invokePromise } = yield* Capability.get(Capabilities.OperationInvoker);
      const { error } = yield* Effect.promise(() =>
        invokePromise(
          DrawingOperation.Draw,
          { drawing: Ref.make(drawing), source: DIAGRAM_SOURCE },
          { spaceId: db.spaceId },
        ),
      );
      if (error) {
        return yield* Effect.fail(error);
      }
      const text = yield* Effect.promise(() => subject.content.load());
      // Before the next heading rather than after the paragraph, whose end someone may still be typing at.
      const heading = '## Timeline';
      const embed = `![${DIAGRAM_NAME}](${Obj.getURI(drawing)})`;
      applyEdits(Doc.createAccessor(text, ['content']), [{ oldString: heading, newString: `${embed}\n\n${heading}` }]);
      return DIAGRAM_REPLY;
    }),
};

/** The same scene, in which Dev asks Kai for the diagram and Kai puts it in the document. */
export const markdownDiagramFlow: ActorFlow<void> = {
  ...makeMarkdownFlow('@kai add a canvas diagram of how changes sync'),
  types: [...canvasDrawingSchemas],
  plugins: () => [IllustratorPlugin.make(), CanvasPlugin.make()],
  agent: diagramAgent,
};
