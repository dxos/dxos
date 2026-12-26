//
// Copyright 2026 DXOS.org
//

import { ScriptedScene } from '@dxos/ai/testing';
import { Steps } from '@dxos/assistant';
import * as PlanningSkill from '@dxos/assistant-toolkit/PlanningSkill';
import * as Skill from '@dxos/compute/Skill';
import * as MarkdownOperation from '@dxos/plugin-document/MarkdownOperation';

import { composerAsides, threadPrompt } from '../testing/scripted.ts';
import { LAUNCH_TASKS } from './launch-kit.ts';

const UPDATE_TASKS = Skill.toolName(PlanningSkill.Operations.UpdateTasks);
const CREATE_DOCUMENT = Skill.toolName(MarkdownOperation.Create);
const UPDATE_DOCUMENT = Skill.toolName(MarkdownOperation.Update);

/** The steps the session breaks its task into, in the order it adds them, `s1` first; the drafting has two of its own. */
export const TASK_STEPS = {
  brief: 'Settle who it is for',
  draft: 'Write the draft',
  outline: 'Outline the sections',
  sections: 'Fill in the sections',
  images: 'Commission an illustration',
} as const;

const [{ document, brief, outline, body }] = LAUNCH_TASKS;

const add = (title: string, options: { parent: string; status?: Steps.Status }) =>
  ScriptedScene.toolCall(Steps.STEP_ADD, { title, ...options });

const update = (id: string, status: Steps.Status, note?: string) =>
  ScriptedScene.toolCall(Steps.STEP_UPDATE, { id, status, ...(note ? { note } : {}) });

/**
 * A session assigned one task, whichever the reader picks: it breaks the task into steps of its own, works them, drops
 * one, and hands the task back for review.
 */
const session = ScriptedScene.conversation('session', [
  // The prompt `DelegateTaskToChat` opens a session with, which gives the task by address.
  ScriptedScene.turn('user', /You have been assigned the tasks below\.\s+- "[^"]*": (?<task>echo:[^\s;]+)/),
  ScriptedScene.turn(
    'assistant',
    [
      ScriptedScene.reasoning('One task. I will break it into steps of my own before I start.'),
      add(TASK_STEPS.brief, { parent: ScriptedScene.capture('task') }),
      add(TASK_STEPS.draft, { parent: ScriptedScene.capture('task') }),
      add(TASK_STEPS.outline, { parent: 's2' }),
      add(TASK_STEPS.sections, { parent: 's2' }),
      add(TASK_STEPS.images, { parent: ScriptedScene.capture('task') }),
    ],
    { delay: '2 seconds' },
  ),
  ScriptedScene.turn('assistant', [update('s1', 'started')], { delay: '1500 millis' }),
  ScriptedScene.turn('assistant', [ScriptedScene.text(brief), update('s1', 'done')], { delay: '4 seconds' }),
  ScriptedScene.turn('assistant', [update('s2', 'started'), update('s3', 'started')], { delay: '500 millis' }),
  ScriptedScene.turn(
    'assistant',
    [
      ScriptedScene.text('Outline first, so the structure is settled before any wording.'),
      ScriptedScene.toolCall(CREATE_DOCUMENT, { name: document, content: outline }),
    ],
    { delay: '4 seconds' },
  ),
  ScriptedScene.turn('tool', `"id":"${ScriptedScene.objectId('doc')}"`),
  ScriptedScene.turn('assistant', [update('s3', 'done'), update('s4', 'started'), update('s5', 'started')], {
    delay: '500 millis',
  }),
  ScriptedScene.turn('assistant', [update('s5', 'cancelled', 'The post reads well without one.')], {
    delay: '3 seconds',
  }),
  ScriptedScene.turn(
    'assistant',
    [
      ScriptedScene.text('Filling in the sections.'),
      ScriptedScene.toolCall(UPDATE_DOCUMENT, {
        doc: ScriptedScene.objectId('doc'),
        edits: [{ newString: `\n${body}\n` }],
      }),
    ],
    { delay: '4 seconds' },
  ),
  ScriptedScene.turn('assistant', [update('s4', 'done'), update('s2', 'done')], { delay: '500 millis' }),
  ScriptedScene.turn(
    'assistant',
    [ScriptedScene.toolCall(UPDATE_TASKS, { changes: [{ task: ScriptedScene.capture('task'), status: 'done' }] })],
    { delay: '2 seconds' },
  ),
  ScriptedScene.turn(
    'assistant',
    [ScriptedScene.text(`Wrote **${document}**.\n\n![${document}](${ScriptedScene.objectId('doc')})`)],
    { delay: '600 millis' },
  ),
]);

/** A session that works the task it is assigned through steps of its own. */
export const taskSteps = ScriptedScene.make([session], { asides: composerAsides, promptOf: threadPrompt });
