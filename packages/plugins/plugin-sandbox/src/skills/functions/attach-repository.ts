//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import { type Repo } from '@dxos/types';

import { RepositoryService, SandboxOperation } from '#types';

import { resolveAttachments } from '../../services/attach-repositories.ts';
import { sandboxMachine } from '../../services/sandbox-machine.ts';

/**
 * Adds the repository to the sandbox's configuration, on the object and on EDGE, which then gives
 * every later command in the sandbox the repository as a git remote. Attaching one already attached
 * changes nothing and answers the remote it already has.
 */
export default SandboxOperation.AttachRepository.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ sandbox: sandboxRef, repository }) {
      const { db } = yield* Database.Service;
      const sandbox = yield* Database.load(sandboxRef);
      // Annotated: naming `Repo` here keeps the handler's emitted declaration portable (TS2883).
      const loadedRepository: Repo.Repo = yield* Database.load(repository);

      const current = sandbox.repositories ?? [];
      const currentIds = new Set<string>();
      for (const ref of current) {
        currentIds.add((yield* Database.load(ref)).id);
      }
      const added = !currentIds.has(loadedRepository.id);
      const attached = yield* resolveAttachments(db.spaceId, [...current, repository]).pipe(Effect.orDie);
      const { machine } = yield* sandboxMachine(sandboxRef).pipe(Effect.orDie);
      yield* machine.setRepositories
        ? machine.setRepositories(attached).pipe(Effect.orDie)
        : Effect.die(
            new MachineService.MachineError({ message: 'Repositories can be attached only to EDGE sandboxes.' }),
          );

      if (added) {
        Obj.update(sandbox, (sandbox) => {
          if (sandbox.repositories) {
            sandbox.repositories.push(repository);
          } else {
            sandbox.repositories = [repository];
          }
        });
      }

      const repositoryId = yield* RepositoryService.edgeIdOf(loadedRepository).pipe(Effect.orDie);
      const remote = attached.find(({ id }) => id === repositoryId)?.name ?? '';
      return { remote };
    }),
  ),
);
