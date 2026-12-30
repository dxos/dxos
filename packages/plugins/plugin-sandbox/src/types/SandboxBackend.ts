//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Effect from 'effect/Effect';
import type * as Stream from 'effect/Stream';

import type * as MachineService from '@dxos/compute/MachineService';
import type { SpaceId } from '@dxos/keys';

import type {
  ExecRequest,
  ExecResult,
  ExposedPort,
  ExposePortOptions,
  FileEntry,
  SandboxRecord,
} from '../services/SandboxClient.ts';

export type JobRequest = {
  readonly command: string;
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
};

/** What a job printed, or how it ended; a job's output ends with exactly one `exit` or `error`. */
export type JobEvent =
  | { type: 'stdout' | 'stderr'; data: string }
  | { type: 'exit'; exitCode: number; success: boolean }
  | { type: 'error'; message: string };

export type JobState = {
  status: 'starting' | 'running' | 'completed' | 'failed' | 'killed' | 'error';
  exitCode?: number;
};

/**
 * A command EDGE runs in a sandbox with its stdin open. It belongs to the sandbox, not to the caller, so it
 * keeps running after the call that started it ends and any later call re-attaches by `id`; the `sandbox`
 * provider serves it as a {@link MachineService.Process}.
 */
export interface Job {
  readonly id: string;
  /** The job's output from `from` until it ends; a reader that reconnects passes what it already read. */
  output(from?: MachineService.OutputOffsets): Stream.Stream<JobEvent, MachineService.MachineError>;
  /** Feeds `input` to the job's stdin, in order, until it ends; a later call carries on after it. */
  stdin<E>(input: Stream.Stream<string, E>): Effect.Effect<void, MachineService.MachineError | E>;
  state(): Effect.Effect<JobState, MachineService.MachineError>;
  /** Signals the job, `SIGTERM` by default; a job that already ended is left as it is. */
  terminate(signal?: MachineService.Signal): Effect.Effect<JobState, MachineService.MachineError>;
}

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
    spaceId: SpaceId,
    sandboxId: string,
    options?: CreateOptions,
  ): Effect.Effect<SandboxRecord, MachineService.MachineError>;
  /** The sandboxes of `spaceId` (every space when unset) this backend can enumerate; EDGE cannot. */
  list?(spaceId?: SpaceId): Effect.Effect<readonly SandboxRecord[], MachineService.MachineError>;
  exec(
    spaceId: SpaceId,
    sandboxId: string,
    request: ExecRequest,
  ): Effect.Effect<ExecResult, MachineService.MachineError>;
  readFileBytes(
    spaceId: SpaceId,
    sandboxId: string,
    path: string,
  ): Effect.Effect<MachineService.FileContent, MachineService.MachineError>;
  writeFile(
    spaceId: SpaceId,
    sandboxId: string,
    path: string,
    content: Uint8Array,
  ): Effect.Effect<void, MachineService.MachineError>;
  listFiles(
    spaceId: SpaceId,
    sandboxId: string,
    path: string,
  ): Effect.Effect<readonly FileEntry[], MachineService.MachineError>;
  /** Publishes `port` at a URL anyone holding it can load, with no credentials; local sandboxes cannot. */
  exposePort(
    spaceId: SpaceId,
    sandboxId: string,
    port: number,
    options?: ExposePortOptions,
  ): Effect.Effect<ExposedPort, MachineService.MachineError>;
  /**
   * Replaces the repositories attached to the sandbox: each is a git remote, named as given, in every
   * later command. Only EDGE sandboxes can reach a repository; absent on every other backend.
   */
  setRepositories?(
    spaceId: SpaceId,
    sandboxId: string,
    repositories: readonly MachineService.Repository[],
  ): Effect.Effect<SandboxRecord, MachineService.MachineError>;
  /** Starts `command` as a {@link Job}. Only EDGE sandboxes can; absent on every other backend. */
  startJob?(spaceId: SpaceId, sandboxId: string, request: JobRequest): Effect.Effect<Job, MachineService.MachineError>;
  /** The handle of a job started earlier, by its id; it does not check that the job still exists. */
  job?(spaceId: SpaceId, sandboxId: string, jobId: string): Job;
  /**
   * Serves a directory of the sandbox read-only over HTTP on this machine and answers its base URL,
   * ending in `/`. Only the desktop app's helper can; absent on every other backend.
   */
  publish?(spaceId: SpaceId, sandboxId: string, path: string): Effect.Effect<string, MachineService.MachineError>;
}
