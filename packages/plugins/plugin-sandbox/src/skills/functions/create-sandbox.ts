//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import { Database, Obj, type Ref } from '@dxos/echo';
import { log } from '@dxos/log';
import { type Repo } from '@dxos/types';

import { Sandbox, SandboxOperation } from '#types';

import { resolveAttachments } from '../../services/attach-repositories.ts';
import { mintAccountToken } from './account-token.ts';

export default SandboxOperation.CreateSandbox.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ name, baseImage, repositories = [], accountAccess = true }) {
      const { db } = yield* Database.Service;
      const spaceId = db.spaceId;
      // Resolved before the sandbox is stored, so a repository EDGE does not host fails the call
      // without leaving a sandbox behind. Annotated: naming `Repo` keeps the emitted d.ts portable (TS2883).
      const attachments: readonly Ref.Ref<Repo.Repo>[] = repositories;
      const attached = yield* resolveAttachments(spaceId, attachments).pipe(Effect.orDie);

      // Stored only once the machine exists, so a backend that refuses it (a local sandbox asked for
      // repositories) leaves no sandbox object behind.
      const sandbox = Sandbox.make({ name, baseImage, repositories: [...repositories] });
      const sandboxId = sandbox.id;
      const { info } = yield* MachineService.create({
        provider: MachineService.SANDBOX_PROVIDER,
        spaceId,
        id: sandboxId,
        name,
        baseImage,
        repositories: attached,
      }).pipe(Effect.orDie);

      Obj.update(sandbox, (sandbox) => {
        sandbox.createdAt = info.createdAt;
        sandbox.expiresAt = info.expiresAt;
        if (info.baseImage) {
          sandbox.baseImage = info.baseImage;
        }
      });
      yield* Database.add(sandbox);

      // Only an app host holds the reader's client; a headless runtime creates the sandbox without a token.
      const capabilities = yield* Effect.serviceOption(Capability.Service);
      const accountTokenEnv =
        accountAccess && Option.isSome(capabilities)
          ? yield* mintAccountToken(sandbox).pipe(
              Effect.provideService(Capability.Service, capabilities.value),
              Effect.tapError((error) => Effect.sync(() => log.warn('account token not minted', { sandboxId, error }))),
              Effect.option,
              Effect.map(Option.getOrUndefined),
            )
          : undefined;

      return { sandboxId: Obj.getURI(sandbox), accountTokenEnv };
    }),
  ),
);
