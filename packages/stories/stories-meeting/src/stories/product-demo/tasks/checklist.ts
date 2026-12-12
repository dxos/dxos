//
// Copyright 2026 DXOS.org
//

import * as NotesTasksSkill from './NotesTasksSkill.ts';
import { type ActionItem } from './script.ts';

//
// The Markdown the scripted model writes when it follows the notes instruction: the edits a model would make to the
// text it has just read. Only the model's side; the notes are written by the real update tool.
//

const ITEM = /^- \[[ x]\] /;

/** A task as the instruction asks for it: a checklist item with the owner and the due date in the text. */
export const formatItem = ({ owner, action, due }: ActionItem): string => `- [ ] **${owner}**: ${action} (due ${due})`;

/** The line numbers of the checklist items under the tasks heading, in list order. */
const itemLines = (lines: readonly string[]): number[] => {
  const heading = lines.findIndex((line) => line.trim() === NotesTasksSkill.HEADING);
  if (heading < 0) {
    return [];
  }
  const next = lines.findIndex((line, index) => index > heading && /^#{1,2} /.test(line));
  const end = next < 0 ? lines.length : next;
  return lines.flatMap((line, index) => (index > heading && index < end && ITEM.test(line) ? [index] : []));
};

/** `notes` with `items` appended to the task list, under a new heading at the end if the notes have none. */
export const addItems = (notes: string, items: readonly string[]): string => {
  const lines = notes.split('\n');
  const last = itemLines(lines).at(-1);
  if (last !== undefined) {
    return lines.toSpliced(last + 1, 0, ...items).join('\n');
  }
  const heading = lines.findIndex((line) => line.trim() === NotesTasksSkill.HEADING);
  if (heading >= 0) {
    return lines.toSpliced(heading + 1, 0, '', ...items).join('\n');
  }
  const body = notes.trimEnd();
  return [...(body ? [body, ''] : []), NotesTasksSkill.HEADING, '', ...items, ''].join('\n');
};

/** `notes` with the first task `matches` picks rewritten by `edit`; `position` counts tasks in list order. */
export const editItem = (
  notes: string,
  matches: (line: string, position: number) => boolean,
  edit: (line: string) => string,
): string => {
  const lines = notes.split('\n');
  const target = itemLines(lines).find((index, position) => matches(lines[index], position));
  return target === undefined ? notes : lines.with(target, edit(lines[target])).join('\n');
};

/** Ticks a checklist item. */
export const tick = (line: string): string => line.replace('- [ ]', '- [x]');
