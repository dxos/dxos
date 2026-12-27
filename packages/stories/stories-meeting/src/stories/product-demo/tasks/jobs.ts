//
// Copyright 2026 DXOS.org
//

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Project from '@dxos/compute/Project';
import * as Skill from '@dxos/compute/Skill';
import { type Database, Filter, Obj, Ref, Type } from '@dxos/echo';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as MeetingOperation from '@dxos/plugin-meeting/MeetingOperation';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import * as TaskOperation from '@dxos/plugin-tasks/TaskOperation';
import { type Text } from '@dxos/schema';
import { Person, Task } from '@dxos/types';

import { type JobContext, type KaiJob, PACE, type Turn } from '../kai.ts';
import { MEETING_NAME, PROJECT_NAME } from '../script.ts';
import { addItems, editItem, formatItem, tick } from './checklist.ts';
import * as NotesTasksSkill from './NotesTasksSkill.ts';
import { type ActionItem, ITEMS, MOVED_DUE, REPLIES } from './script.ts';

//
// The scripted model's side of the story, once per variant: the same three requests, answered with the project
// skill's task tools, or by editing the meeting's notes as the notes instruction says. Only tool calls and prose.
//

const { text, reasoning, toolCall } = ScriptedLanguageModel;

const QUERY_OBJECTS = Skill.toolName(SpaceOperation.QueryObjects);
const GET_OBJECTS = Skill.toolName(SpaceOperation.GetObjects);
const UPDATE_OBJECT = Skill.toolName(SpaceOperation.UpdateObject);
const CREATE_TASK = Skill.toolName(TaskOperation.CreateTask);
const UPDATE_TASK = Skill.toolName(TaskOperation.UpdateTask);
const REPLY = Skill.toolName(MeetingOperation.Reply);

const replyTurn = ({ header }: JobContext, reply: string): Turn => ({
  delay: PACE,
  parts: [toolCall(REPLY, { meeting: header.meeting, replyTo: header.line, text: reply })],
});

const asksFor =
  (word: string) =>
  (said: string): boolean =>
    said.toLowerCase().includes(word);

//
// Projects: each action item is a task in the project's task set.
//

/** A task's title: the action and its due day, since a task has no due date of its own. */
const taskTitle = ({ action }: ActionItem, due: string): string => `${action} by ${due}`;

/** The project the call's tasks are filed under. */
export const findProject = (db: Database.Database): Project.Project | undefined =>
  db
    .query(Filter.type(Project.Project))
    .runSync()
    .find((project) => project.name === PROJECT_NAME);

/** The task Kai filed for `item`, whatever its due day is now. */
export const findTask = (db: Database.Database, { action }: ActionItem): Task.Task | undefined =>
  db
    .query(Filter.type(Task.Task))
    .runSync()
    .find((task) => task.title.startsWith(action));

const taskUri = (db: Database.Database, item: ActionItem): string | undefined => {
  const task = findTask(db, item);
  return task && Obj.getURI(task);
};

/** The space's contact for a speaker; the task tools take an assignee only as someone the space knows. */
const contactUri = (db: Database.Database, name: string): string | undefined => {
  const person = db
    .query(Filter.type(Person.Person))
    .runSync()
    .find((person) => person.fullName === name);
  return person && Obj.getURI(person);
};

const findContact = (name: string) =>
  toolCall(QUERY_OBJECTS, { typename: Type.getTypename(Person.Person), text: name });

const createTask = (db: Database.Database, item: ActionItem) =>
  toolCall(CREATE_TASK, {
    taskSet: findProject(db)?.taskSet?.uri,
    title: taskTitle(item, item.due),
    description: `Agreed in the ${MEETING_NAME} call.`,
    assignee: { contact: contactUri(db, item.owner), name: item.owner },
  });

const projectTurns = {
  track: (context: JobContext): Turn[] => [
    {
      delay: PACE,
      parts: [
        reasoning(`Two action items. They belong in the ${PROJECT_NAME} project, each assigned to its owner.`),
        text(`Finding the **${PROJECT_NAME}** project and the two owners.`),
        toolCall(QUERY_OBJECTS, { typename: Type.getTypename(Project.Project), includeContent: true }),
        findContact(ITEMS.invoice.owner),
        findContact(ITEMS.call.owner),
      ],
    },
    {
      delay: PACE,
      parts: [
        text('Filing one task for each owner.'),
        createTask(context.db, ITEMS.invoice),
        createTask(context.db, ITEMS.call),
      ],
    },
    replyTurn(context, REPLIES.track.text),
    { delay: PACE, parts: [text(`Both tasks are in **${PROJECT_NAME}**, assigned to their owners.`)] },
  ],
  done: (context: JobContext): Turn[] => [
    {
      delay: PACE,
      parts: [
        reasoning('The first one is the Okapi invoice, the first task I filed.'),
        text('Closing the invoice task.'),
        toolCall(UPDATE_TASK, { task: taskUri(context.db, ITEMS.invoice), status: 'done' }),
      ],
    },
    replyTurn(context, REPLIES.done.text),
    { delay: PACE, parts: [text('The invoice task is done. One task is open.')] },
  ],
  move: (context: JobContext): Turn[] => [
    {
      delay: PACE,
      parts: [
        text(`Moving the call to ${MOVED_DUE}.`),
        toolCall(UPDATE_TASK, { task: taskUri(context.db, ITEMS.call), title: taskTitle(ITEMS.call, MOVED_DUE) }),
      ],
    },
    replyTurn(context, REPLIES.move.text),
    { delay: PACE, parts: [text(`The call with Nadia Petrov is now due ${MOVED_DUE}.`)] },
  ],
};

/** The link a reply's mention gets: the task Kai filed for `item`. */
const madeTask =
  (item: ActionItem): KaiJob['made'] =>
  ({ db }) => {
    const task = findTask(db, item);
    return task && Ref.make<Obj.Unknown>(task);
  };

/** Kai keeps the call's action items as tasks of the project, with the project skill's own tools. */
export const projectJobs: readonly KaiJob[] = [
  {
    id: 'track',
    asks: asksFor('track'),
    turns: projectTurns.track,
    reply: REPLIES.track,
    made: madeTask(ITEMS.invoice),
  },
  { id: 'done', asks: asksFor('done'), turns: projectTurns.done, reply: REPLIES.done, made: madeTask(ITEMS.invoice) },
  { id: 'move', asks: asksFor('move'), turns: projectTurns.move, reply: REPLIES.move, made: madeTask(ITEMS.call) },
];

//
// Notes: each action item is a checklist item in the meeting's own notes.
//

/** The meeting's notes, which hold the checklist. */
export const findNotes = (db: Database.Database): Text.Text | undefined =>
  db
    .query(Filter.type(Meeting.Meeting))
    .runSync()
    .find((meeting) => meeting.name === MEETING_NAME)?.notes.target;

/** Reads the notes, as the instruction asks before every change. */
const readNotes = (db: Database.Database, saying: string): Turn => {
  const notes = findNotes(db);
  return { delay: PACE, parts: [text(saying), toolCall(GET_OBJECTS, { objects: notes ? [Obj.getURI(notes)] : [] })] };
};

/** Writes the notes back whole, changed by `edit` from what they hold now. */
const writeNotes = (db: Database.Database, saying: string, edit: (content: string) => string): Turn => {
  const notes = findNotes(db);
  return {
    delay: PACE,
    parts: [
      text(saying),
      toolCall(UPDATE_OBJECT, {
        object: notes && Obj.getURI(notes),
        properties: { content: edit(notes?.content ?? '') },
      }),
    ],
  };
};

const noteTurns = {
  track: (context: JobContext): Turn[] => [
    {
      delay: PACE,
      parts: [
        reasoning("Two action items. In this meeting they go in the meeting's notes, so I need the notes reference."),
        text("Finding the meeting's notes."),
        toolCall(GET_OBJECTS, { objects: [context.header.meeting] }),
      ],
    },
    readNotes(context.db, 'Reading the notes.'),
    writeNotes(context.db, `Adding both under \`${NotesTasksSkill.HEADING}\`.`, (content) =>
      addItems(content, [formatItem(ITEMS.invoice), formatItem(ITEMS.call)]),
    ),
    replyTurn(context, REPLIES.track.text),
    { delay: PACE, parts: [text('Both tasks are in the meeting notes, each with its owner and due day.')] },
  ],
  done: (context: JobContext): Turn[] => [
    readNotes(context.db, 'Reading the notes again, in case someone edited them.'),
    writeNotes(context.db, 'Ticking the first task.', (content) =>
      editItem(content, (_line, position) => position === 0, tick),
    ),
    replyTurn(context, REPLIES.done.text),
    { delay: PACE, parts: [text('The invoice task is ticked. One task is open.')] },
  ],
  move: (context: JobContext): Turn[] => [
    readNotes(context.db, 'Reading the notes again.'),
    writeNotes(context.db, `Changing the due day to ${MOVED_DUE}.`, (content) =>
      editItem(
        content,
        (line) => line.includes(ITEMS.call.action),
        (line) => line.replace(`(due ${ITEMS.call.due})`, `(due ${MOVED_DUE})`),
      ),
    ),
    replyTurn(context, REPLIES.move.text),
    { delay: PACE, parts: [text(`The call with Nadia Petrov is now due ${MOVED_DUE} in the notes.`)] },
  ],
};

/** Kai keeps the call's action items as a Markdown checklist in the meeting's notes, as the notes skill instructs. */
export const noteJobs: readonly KaiJob[] = [
  { id: 'track', asks: asksFor('track'), turns: noteTurns.track, reply: REPLIES.track },
  { id: 'done', asks: asksFor('done'), turns: noteTurns.done, reply: REPLIES.done },
  { id: 'move', asks: asksFor('move'), turns: noteTurns.move, reply: REPLIES.move },
];
