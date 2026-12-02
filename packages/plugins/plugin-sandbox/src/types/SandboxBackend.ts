//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Effect from 'effect/Effect';

import type * as MachineService from '@dxos/compute/MachineService';

import type {
  ExecRequest,
  ExecResult,
  ExposedPort,
  ExposePortOptions,
  FileEntry,
  SandboxRecord,
} from '../services/SandboxClient.ts';

export type CreateOptions = {
  name?: string;
  baseImage?: string;
  expiresIn?: number;
  repositories?: readonly MachineService.Repository[];
};

/**
 * Runs sandboxes: EDGE's container service, or processes on this machine confined by the OS sandbox.
 * The plugin's `sandbox` machine provider serves each sandbox as a {@link MachineService.Machine} over one.
 */
export interface Backend {
  readonly kind: 'edge' | 'local';
  create(
    spaceId: string,
    sandboxId: string,
    options?: CreateOptions,
  ): Effect.Effect<SandboxRecord, MachineService.MachineError>;
  /** The sandboxes of `spaceId` (every space when unset) this backend can enumerate; EDGE cannot. */
  list?(spaceId?: string): Effect.Effect<readonly SandboxRecord[], MachineService.MachineError>;
  exec(
    spaceId: string,
    sandboxId: string,
    request: ExecRequest,
  ): Effect.Effect<ExecResult, MachineService.MachineError>;
  readFileBytes(
    spaceId: string,
    sandboxId: string,
    path: string,
  ): Effect.Effect<MachineService.FileContent, MachineService.MachineError>;
  writeFile(
    spaceId: string,
    sandboxId: string,
    path: string,
    content: Uint8Array,
  ): Effect.Effect<void, MachineService.MachineError>;
  listFiles(
    spaceId: string,
    sandboxId: string,
    path: string,
  ): Effect.Effect<readonly FileEntry[], MachineService.MachineError>;
  /** Publishes `port` at a URL anyone holding it can load, with no credentials; local sandboxes cannot. */
  exposePort(
    spaceId: string,
    sandboxId: string,
    port: number,
    options?: ExposePortOptions,
  ): Effect.Effect<ExposedPort, MachineService.MachineError>;
  /**
   * Replaces the repositories attached to the sandbox: each is a git remote, named as given, in every
   * later command. Only EDGE sandboxes can reach a repository; absent on every other backend.
   */
  setRepositories?(
    spaceId: string,
    sandboxId: string,
    repositories: readonly MachineService.Repository[],
  ): Effect.Effect<SandboxRecord, MachineService.MachineError>;
  /** Starts `command` as a {@link MachineService.Job}. Only EDGE sandboxes can; absent on every other backend. */
  startJob?(
    spaceId: string,
    sandboxId: string,
    request: MachineService.JobRequest,
  ): Effect.Effect<MachineService.Job, MachineService.MachineError>;
  /** The handle of a job started earlier, by its id; it does not check that the job still exists. */
  job?(spaceId: string, sandboxId: string, jobId: string): MachineService.Job;
  /**
   * Serves a directory of the sandbox read-only over HTTP on this machine and answers its base URL,
   * ending in `/`. Only the desktop app's helper can; absent on every other backend.
   */
  publish?(spaceId: string, sandboxId: string, path: string): Effect.Effect<string, MachineService.MachineError>;
}
