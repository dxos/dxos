//
// Copyright 2026 DXOS.org
//

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Skill from '@dxos/compute/Skill';
import { type Database, Filter, Obj, Ref } from '@dxos/echo';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as DrawingOperation from '@dxos/plugin-illustrator/DrawingOperation';
import * as MeetingOperation from '@dxos/plugin-meeting/MeetingOperation';

import { type JobContext, type KaiJob, PACE, type Turn } from '../kai.ts';
import { DIAGRAM, DIAGRAM_SOURCE, REPLY } from './script.ts';

const { text, reasoning, toolCall } = ScriptedLanguageModel;

const READ_DRAWING = Skill.toolName(DrawingOperation.Read);
const CREATE_DRAWING = Skill.toolName(DrawingOperation.Create);
const DRAW = Skill.toolName(DrawingOperation.Draw);
const REPLY_TOOL = Skill.toolName(MeetingOperation.Reply);

// Filtered by name: a type-only query first run before the new drawing exists did not show it once it did.
const findDrawing = (db: Database.Database, name: string): Drawing.Drawing | undefined =>
  db.query(Filter.type(Drawing.Drawing, { name })).runSync().at(0);

const uriOf = (object: Obj.Unknown | undefined): string | undefined => object && Obj.getURI(object);

const diagramTurns = ({ db, header }: JobContext): Turn[] => [
  {
    delay: PACE,
    parts: [text(`Starting a new drawing, **${DIAGRAM.name}**.`), toolCall(CREATE_DRAWING, { name: DIAGRAM.name })],
  },
  {
    delay: PACE,
    parts: [
      text(`Reading the **${DIAGRAM.app}** drawing in this space.`),
      toolCall(READ_DRAWING, { drawing: uriOf(findDrawing(db, DIAGRAM.app)) }),
    ],
  },
  {
    delay: PACE,
    parts: [
      text(`And **${DIAGRAM.edge}**, for the EDGE services.`),
      toolCall(READ_DRAWING, { drawing: uriOf(findDrawing(db, DIAGRAM.edge)) }),
    ],
  },
  {
    delay: PACE,
    parts: [
      reasoning('Three layers: the app, the SDK and data, and EDGE. One group each, and the engine lays them out.'),
      text('Three layers, from the app down to EDGE. Drawing the boxes and arrows.'),
      toolCall(DRAW, { drawing: uriOf(findDrawing(db, DIAGRAM.name)), source: DIAGRAM_SOURCE }),
    ],
  },
  {
    delay: PACE,
    parts: [toolCall(REPLY_TOOL, { meeting: header.meeting, replyTo: header.line, text: REPLY.text })],
  },
  {
    delay: PACE,
    parts: [
      text(
        [
          'One diagram of DXOS in three layers.',
          '',
          '- **Composer**: the app boots the framework, and plugins build on both.',
          '- **SDK and data**: the client owns ECHO and HALO; compute reads and writes ECHO.',
          '- **EDGE**: ECHO syncs and compute invokes through the edge router, which fronts the services.',
          '',
          `![${DIAGRAM.name}](${uriOf(findDrawing(db, DIAGRAM.name))})`,
        ].join('\n'),
      ),
    ],
  },
];

/** Kai reads the space's two overview drawings and draws DXOS from Composer to EDGE with the illustrator's tools. */
export const diagramJob: KaiJob = {
  id: 'diagram',
  asks: (said) => said.includes('diagram'),
  turns: diagramTurns,
  reply: REPLY,
  made: ({ db }) => {
    const drawing = findDrawing(db, DIAGRAM.name);
    return drawing && Ref.make<Obj.Unknown>(drawing);
  },
};
