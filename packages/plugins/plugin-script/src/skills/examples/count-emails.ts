//
// Copyright 2026 DXOS.org
//

/** The sheet {@link COUNT_EMAILS} writes to. */
export const COUNT_EMAILS_SHEET = 'Email counts';

/**
 * A script that reads a feed incrementally and writes a sheet through its operations: it counts each sender's email
 * into the "Email counts" sheet, adding only the mail that arrived since its last run. The Script skill teaches it as
 * the shape of such a script, and the stories that run it seed it unchanged.
 */
export const COUNT_EMAILS = `import * as Array from 'effect/Array';
import * as Effect from 'effect/Effect';
import { pipe } from 'effect/Function';
import * as Option from 'effect/Option';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as Operation from '@dxos/compute/Operation';
import { Annotation, DXN, Database, Feed, Filter, Obj, Ref } from '@dxos/echo';

const CountEmails = Operation.make({
  meta: { key: DXN.make('com.example.operation.countEmails'), name: 'Count emails' },
  input: Schema.Any,
  output: Schema.Struct({ added: Schema.Number, senders: Schema.Number }),
  services: [Database.Service],
});

export default CountEmails.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const [mailbox] = yield* Database.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run;
      const sheets = yield* Database.query(Filter.type(DXN.make('org.dxos.type.sheet'))).run;
      const sheet = sheets.find((sheet) => sheet.name === '${COUNT_EMAILS_SHEET}');
      const feed = yield* Database.load(mailbox.feed);

      // Only the mail after the last message counted, read off the sheet where the last run left its cursor.
      const begin = Annotation.get(sheet, Feed.LocalCursorAnnotation).pipe(Option.getOrUndefined);
      const messages = yield* Feed.walk(feed, Filter.type(DXN.make('org.dxos.type.message')), { begin }).run;
      if (messages.length === 0) {
        return { added: 0, senders: 0 };
      }

      // Add the new counts to the ones the sheet holds (row 1 is the header).
      const GetRange = yield* Database.resolve('dxn:org.dxos.operation.sheet.getRange');
      const SetRange = yield* Database.resolve('dxn:org.dxos.operation.sheet.setRange');
      const { values } = yield* Operation.invoke(GetRange, { sheet: Ref.make(sheet) });
      const counted = pipe(
        values.slice(1),
        Array.filter(([email]) => typeof email === 'string' && email !== ''),
        Array.map(([email, count]) => [email, Number(count)] as const),
        Record.fromEntries,
      );
      const added = pipe(
        messages,
        Array.groupBy((message) => message.sender.email),
        Record.map((group) => group.length),
      );
      const totals = Record.union(counted, added, (before, after) => before + after);

      const cells = pipe(
        Object.entries(totals),
        Array.flatMap(([email, count], index) => [
          [\`A\${index + 2}\`, email],
          [\`B\${index + 2}\`, count],
        ]),
        Record.fromEntries,
      );
      yield* Operation.invoke(SetRange, { sheet: Ref.make(sheet), cells: { A1: 'Email', B1: 'Count', ...cells } });
      Obj.update(sheet, (sheet) => {
        Annotation.set(sheet, Feed.LocalCursorAnnotation, Feed.getLocalCursor(messages.at(-1)));
      });

      console.log('counted', messages.length, 'new messages');
      return { added: messages.length, senders: Object.keys(totals).length };
    }),
  ),
);
`;
