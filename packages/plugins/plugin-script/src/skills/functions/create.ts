//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as DefaultParent from '@dxos/app-toolkit/DefaultParent';
import * as Operation from '@dxos/compute/Operation';
import { Entity } from '@dxos/echo';

import { Script } from '#types';

import { Create } from './definitions.ts';

export default Create.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ name, source, templateId }) {
      let scriptSource = source ?? '';
      if (templateId) {
        const template = yield* findTemplate(templateId);
        if (template) {
          scriptSource = template.source;
        }
      }

      // The script is the function: deploying it records the deployment on the script itself.
      const script = Script.make({ name, source: scriptSource });
      yield* DefaultParent.add({ object: script });
      return { function: Entity.getURI(script) };
    }),
  ),
);

const findTemplate = (templateId: string) =>
  Effect.promise(async () => {
    const { templates } = await import('../../templates/index.ts');
    return templates.find((template) => template.id === templateId);
  });
