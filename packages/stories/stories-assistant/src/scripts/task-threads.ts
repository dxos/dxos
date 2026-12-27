//
// Copyright 2026 DXOS.org
//

import { ScriptedScene } from '@dxos/ai/testing';
import { Steps } from '@dxos/assistant';
import * as PlanningSkill from '@dxos/assistant-toolkit/PlanningSkill';
import * as Skill from '@dxos/compute/Skill';
import * as MarkdownOperation from '@dxos/plugin-document/MarkdownOperation';

import { composerAsides, threadPrompt } from '../testing/scripted.ts';
import { LAUNCH_TASKS, type LaunchTask } from './launch-kit.ts';

const UPDATE_TASKS = Skill.toolName(PlanningSkill.Operations.UpdateTasks);
const CREATE_DOCUMENT = Skill.toolName(MarkdownOperation.Create);
const UPDATE_DOCUMENT = Skill.toolName(MarkdownOperation.Update);

/** The task the reader assigns; the pieces are its subtasks. */
export const LAUNCH_KIT = 'Launch kit';

const [blog, notes, , email] = LAUNCH_TASKS;

/** A subtask a thread works, and the two steps the thread breaks it into. */
export type ThreadTask = { readonly task: LaunchTask; readonly outline: string; readonly write: string };

export const THREAD_TASKS: readonly ThreadTask[] = [
  { task: blog, outline: 'Outline the post', write: 'Write the post' },
  { task: notes, outline: 'Group the changes', write: 'Write the notes' },
];

/** The subtask the session works itself, while its threads work theirs. */
export const SESSION_TASK: LaunchTask = email;

/** The subtasks of {@link LAUNCH_KIT}, in the order the project lists them. */
export const KIT_TASKS: readonly LaunchTask[] = [...THREAD_TASKS.map(({ task }) => task), SESSION_TASK];

const finishTask = (name: string) =>
  ScriptedScene.toolCall(UPDATE_TASKS, { changes: [{ task: ScriptedScene.capture(name), status: 'done' }] });

/** Assigned the kit and, with it, its subtasks: a thread for each one but the last, which the session writes itself. */
const session = ScriptedScene.conversation('session', [
  // The prompt `DelegateTaskToChat` opens a session with: the task, then its subtasks, each by address.
  ScriptedScene.turn(
    'user',
    new RegExp(
      [
        String.raw`You have been assigned the tasks below\.`,
        String.raw`- "${LAUNCH_KIT}": (?<kit>echo:[^\s;]+)`,
        ...KIT_TASKS.map(({ key, title }) => String.raw`- "${title}": (?<${key}>echo:[^\s;]+)`),
      ].join(String.raw`\s+`),
    ),
  ),
  ScriptedScene.turn(
    'assistant',
    [
      ScriptedScene.reasoning(
        'Three pieces that do not depend on each other. Two go to threads, and I write the third.',
      ),
      ScriptedScene.text('I will start a thread for the blog post and one for the release notes.'),
      ...THREAD_TASKS.map(({ task }) =>
        ScriptedScene.toolCall('thread_delegate', {
          task: `${task.prompt}\nThe task is ${ScriptedScene.capture(task.key)} : put your steps under it, and mark it done.`,
          purpose: task.title,
        }),
      ),
    ],
    { delay: '2 seconds' },
  ),
  ScriptedScene.turn(
    'tool',
    new RegExp(
      THREAD_TASKS.map(({ task }) => String.raw`thread (?<${task.key}Thread>[\w@-]+) \("${task.title}"\)`).join(
        String.raw`[\s\S]*?`,
      ),
    ),
  ),
  ScriptedScene.turn(
    'assistant',
    [
      ScriptedScene.text('While they work, I will write the announcement email.'),
      ScriptedScene.toolCall(CREATE_DOCUMENT, {
        name: SESSION_TASK.document,
        content: `${SESSION_TASK.outline}\n${SESSION_TASK.body}\n`,
      }),
    ],
    { delay: '9 seconds' },
  ),
  ScriptedScene.turn('assistant', [finishTask(SESSION_TASK.key)], { delay: '1 second' }),
  ...THREAD_TASKS.map(({ task }) =>
    ScriptedScene.turn('assistant', [
      ScriptedScene.toolCall('thread_wait', { thread: ScriptedScene.threadId(`${task.key}Thread`) }),
    ]),
  ),
  ScriptedScene.turn('assistant', [finishTask('kit')], { delay: '1500 millis' }),
  ScriptedScene.turn(
    'assistant',
    [
      ScriptedScene.text(
        ['The launch kit is ready:', '', ...KIT_TASKS.map(({ title, document }) => `- **${title}:** ${document}`)].join(
          '\n',
        ),
      ),
    ],
    { delay: '600 millis' },
  ),
]);

const update = (step: string, status: Steps.Status) =>
  ScriptedScene.toolCall(Steps.STEP_UPDATE, { id: ScriptedScene.capture(step), status });

/** A thread: adds its steps under the subtask it was handed, works them, and marks the subtask done. */
const thread = ({ task, outline, write }: ThreadTask) =>
  ScriptedScene.conversation(task.title, [
    ScriptedScene.turn(
      'user',
      `${task.prompt}\nThe task is ${ScriptedScene.capture('task', /echo:\S+/)} : put your steps under it`,
    ),
    ScriptedScene.turn(
      'assistant',
      [
        ScriptedScene.reasoning(task.brief),
        ScriptedScene.toolCall(Steps.STEP_ADD, {
          title: outline,
          parent: ScriptedScene.capture('task'),
          status: 'started',
        }),
        ScriptedScene.toolCall(Steps.STEP_ADD, { title: write, parent: ScriptedScene.capture('task') }),
      ],
      { delay: `${task.pace / 4} seconds` },
    ),
    // The threads number their steps from one sequence, so each reads the ids it was given.
    ScriptedScene.turn('tool', new RegExp(`(?<outline>s\\d+): ${outline}[\\s\\S]*?(?<write>s\\d+): ${write}`)),
    ScriptedScene.turn(
      'assistant',
      [
        ScriptedScene.text('Outline first, so the structure is settled before any wording.'),
        ScriptedScene.toolCall(CREATE_DOCUMENT, { name: task.document, content: task.outline }),
      ],
      { delay: `${task.pace} seconds` },
    ),
    ScriptedScene.turn('tool', `"id":"${ScriptedScene.objectId('doc')}"`),
    ScriptedScene.turn('assistant', [update('outline', 'done'), update('write', 'started')], { delay: '500 millis' }),
    ScriptedScene.turn(
      'assistant',
      [
        ScriptedScene.text('Filling in the sections.'),
        ScriptedScene.toolCall(UPDATE_DOCUMENT, {
          doc: ScriptedScene.objectId('doc'),
          edits: [{ newString: `\n${task.body}\n` }],
        }),
      ],
      { delay: `${task.pace * 1.5} seconds` },
    ),
    ScriptedScene.turn('assistant', [update('write', 'done'), finishTask('task')], { delay: '500 millis' }),
    ScriptedScene.turn(
      'assistant',
      [ScriptedScene.text(`Wrote **${task.document}**.\n\n![${task.document}](${ScriptedScene.objectId('doc')})`)],
      { delay: '1 second' },
    ),
  ]);

/** A session assigned a task with subtasks: threads work them side by side, each through steps of its own. */
export const taskThreads = ScriptedScene.make([session, ...THREAD_TASKS.map(thread)], {
  asides: composerAsides,
  promptOf: threadPrompt,
});
