//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import { updateText } from '@dxos/echo-client';
import { objectLinkText } from '@dxos/ui-editor/mentions';

import { OutlineOperation } from '#types';

import { InvalidOperationInput } from '../errors.ts';
import { resolveItem } from './outline-item.ts';

/** The checkbox that ends the text before an item's own; not multiline, as an empty item above has the same one. */
const CHECKBOX = /((?:^|\n)[ \t]*[-*+] )\[[ xX]\] $/;

const INDENT = '  ';

/** `children` as items below one indented by `indent`; a line without a list marker becomes a note. */
const nestItems = (children: string, indent: string): string[] => {
  const lines = children.split('\n').filter((line) => line.trim().length > 0);
  const depth = (line: string) => line.length - line.trimStart().length;
  const base = Math.min(...lines.map(depth));
  return lines.map((line) => {
    const text = line.trim();
    return indent + INDENT + ' '.repeat(depth(line) - base) + (/^[-*+] /.test(text) ? text : `- ${text}`);
  });
};

/** Where the items below the one on the line that ends at `lineEnd` end. */
const getSubtreeEnd = (content: string, lineEnd: number, indent: string): number => {
  let end = lineEnd;
  for (const line of content.slice(lineEnd + 1).split('\n')) {
    if (line.trim().length === 0 || (line.match(/^\s*/)?.[0].length ?? 0) <= indent.length) {
      break;
    }
    end += 1 + line.length;
  }
  return end;
};

const handler: Operation.WithHandler<typeof OutlineOperation.UpdateOutlineItem> =
  OutlineOperation.UpdateOutlineItem.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ outline: outlineRef, item, object: objectRef, text: replacement, children }) {
        if ((objectRef === undefined) === (replacement === undefined)) {
          return yield* Effect.fail(
            new InvalidOperationInput({ message: 'Provide exactly one of `object` or `text`.' }),
          );
        }

        const object = objectRef && (yield* Database.load(objectRef));
        const insert = object
          ? objectLinkText(Obj.getLabel(object) ?? Obj.getTypename(object) ?? object.id, Obj.getURI(object).toString())
          : // A line break would end the item.
            (replacement ?? '').trim().replace(/\s*\n\s*/g, ' ');

        const outline = yield* Database.load(outlineRef);
        const text = yield* Database.load(outline.content);
        // Resolved last, as the outline can change while the rest loads.
        const range = resolveItem(text, item);
        if (!range) {
          return yield* Effect.fail(
            new InvalidOperationInput({
              message: 'The item is no longer in the outline: it was deleted, split or already replaced.',
            }),
          );
        }

        const before = text.content.slice(0, range.from);
        const indent = before.slice(before.lastIndexOf('\n') + 1).match(/^\s*/)?.[0] ?? '';
        const subtreeEnd = getSubtreeEnd(text.content, range.to, indent);
        const after = [
          text.content.slice(range.to, subtreeEnd),
          ...(children ? nestItems(children, indent).map((line) => `\n${line}`) : []),
          text.content.slice(subtreeEnd),
        ].join('');
        // An object has a state of its own, so a checkbox beside it would be a second one.
        // A diff, since assigning the string would orphan every other cursor into it.
        updateText(text, ['content'], (object ? before.replace(CHECKBOX, '$1') : before) + insert + after);

        return { id: outline.id, content: text.content };
      }),
    ),
  );

export default handler;
