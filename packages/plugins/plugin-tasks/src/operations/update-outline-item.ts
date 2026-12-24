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

/** The checkbox of an item whose text starts right after it. */
const CHECKBOX = /(^[ \t]*[-*+] )\[[ xX]\] $/m;

const handler: Operation.WithHandler<typeof OutlineOperation.UpdateOutlineItem> =
  OutlineOperation.UpdateOutlineItem.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ outline: outlineRef, item, object: objectRef, text: replacement }) {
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
              message: 'The item is no longer in the outline: it was deleted or already replaced.',
            }),
          );
        }

        const before = text.content.slice(0, range.from);
        const after = text.content.slice(range.to);
        // An object has a state of its own, so a checkbox beside it would be a second one.
        // A diff, since assigning the string would orphan every other cursor into it.
        updateText(text, ['content'], (object ? before.replace(CHECKBOX, '$1') : before) + insert + after);

        return { id: outline.id, content: text.content };
      }),
    ),
  );

export default handler;
