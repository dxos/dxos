//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Obj } from '@dxos/echo';
import { Expando } from '@dxos/schema';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz ';

const randomText = (length: number) =>
  Array.from({ length }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

const DataGenerator = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.script.dataGenerator'),
    name: 'Data Generator',
    description: 'Creates and mutates objects in the space, to load-test replication.',
  },
  input: Schema.Struct({
    documentAmount: Schema.optional(Schema.Number),
    textSize: Schema.optional(Schema.Number),
    mutationAmount: Schema.optional(Schema.Number),
    waitAfterCreation: Schema.optional(Schema.Number).annotate({
      description: 'Milliseconds to wait after the flush, so the objects replicate before the invocation ends.',
    }),
  }),
  output: Schema.Struct({
    createdObjects: Schema.Number,
  }),
  types: [Expando.Expando],
  services: [Database.Service],
});

export default DataGenerator.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({
      documentAmount = 1,
      textSize = 10,
      mutationAmount = 0,
      waitAfterCreation = 10_000,
    }) {
      let createdObjects = 0;
      for (let index = 0; index < documentAmount; index++) {
        const object = yield* Database.add(Expando.make({ name: 'scriptGenerated', content: randomText(textSize) }));
        createdObjects++;
        for (let mutation = 0; mutation < mutationAmount; mutation++) {
          Obj.update(object, (object) => {
            object.content = randomText(textSize);
          });
        }
      }

      yield* Database.flush();
      yield* Effect.sleep(waitAfterCreation);
      return { createdObjects };
    }),
  ),
);
