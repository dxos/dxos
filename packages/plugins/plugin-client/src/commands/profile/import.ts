//
// Copyright 2025 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import * as Command from 'effect/cli/Command';
import * as Options from 'effect/cli/Flag';
import * as Prompt from 'effect/cli/Prompt';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as Option from 'effect/Option';
import * as Path from 'effect/Path';

import { CommandConfig } from '@dxos/cli-util';
import { ConfigService } from '@dxos/config';
import { log } from '@dxos/log';
import { type Runtime_Client_Storage, Runtime_Client_StorageSchema } from '@dxos/protocols/buf/dxos/config_pb';

import { CommandError } from '../errors.ts';
import { requireLocalProfile } from '../local.ts';

export const handler = Effect.fn(function* ({
  file,
  dataDir,
  force,
}: {
  file: string;
  dataDir: Option.Option<string>;
  force: boolean;
}) {
  yield* requireLocalProfile('dx profile import');
  const dataDirValue = Option.getOrUndefined(dataDir);
  const { json, profile } = yield* CommandConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ConfigService;

  const { Storage } = yield* Effect.promise(() => import('@dxos/client-services'));

  let storageConfig: Runtime_Client_Storage;
  if (!dataDirValue) {
    if (!force) {
      yield* Console.log(`Will overwrite profile: ${profile}`);
      const confirmed = yield* Prompt.Confirm({
        message: `Delete all data? (Profile: ${profile})`,
        initial: false,
      }).pipe(Prompt.run);
      if (!confirmed) {
        return;
      }
    }
    storageConfig = config.values.runtime!.client!.storage!;
  } else {
    const fullPath = path.resolve(dataDirValue);
    yield* Console.log(`Importing into: ${fullPath}`);
    storageConfig = create(Runtime_Client_StorageSchema, {
      persistent: true,
      dataRoot: fullPath,
    });
  }

  if (yield* fs.exists(storageConfig.dataRoot!)) {
    log.error('data directory already exists', { path: storageConfig.dataRoot! });
    if (json) {
      yield* Console.log(JSON.stringify({ error: 'Data directory already exists' }, null, 2));
    } else {
      yield* Console.log('Data directory already exists.');
    }
    return;
  }

  const data = yield* fs.readFile(file);

  const archive = Storage.decodeProfileArchive(data);
  yield* Console.log(`Importing archive with ${archive.storage.length} entries`);

  const { storage } = Storage.createStorageObjects(storageConfig);

  yield* Console.log('Beginning profile import...');
  yield* Effect.tryPromise({
    try: () => Storage.importProfileData({ storage }, archive),
    catch: (error) => new CommandError({ message: 'Failed to import profile data.', cause: error }),
  });
  yield* Console.log('Profile import complete');

  if (json) {
    yield* Console.log(JSON.stringify({ success: true, profile, entries: archive.storage.length }, null, 2));
  }
});

export const importCommand = Command.make(
  'import',
  {
    file: Options.String('file').pipe(Options.withDescription('Archive filename.'), Options.withAlias('f')),
    dataDir: Options.String('data-dir').pipe(Options.withDescription('Storage directory.'), Options.optional),
    force: Options.Boolean('force').pipe(
      Options.withDefault(false),
      Options.withDescription('Skip confirmation prompt.'),
    ),
  },
  handler,
).pipe(Command.withDescription('Import profile.'));
