//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Base64 from 'effect/encoding/Base64';
import * as Layer from 'effect/Layer';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import type * as Scope from 'effect/Scope';

import { BaseError } from '@dxos/errors';

/**
 * A machine request that could not be carried out: the machine or its backend failed, not the command.
 * A command exiting non-zero is an {@link ExecResult}, never this.
 */
export class MachineError extends BaseError.extend('MachineError', 'Machine request failed.') {}

//
// Descriptors.
//

/** The provider of the machine the process runs on. */
export const HOST_PROVIDER = 'host';

/** The provider of sandboxes: isolated machines created on demand, on EDGE or on this machine. */
export const SANDBOX_PROVIDER = 'sandbox';

/** `local` runs on the device the runtime runs on; `remote` runs elsewhere (EDGE). */
export const Location = Schema.Literals(['local', 'remote']);
export type Location = Schema.Schema.Type<typeof Location>;

/** A git repository attached to a machine, and the remote name commands on it address it by. */
export const Repository = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});
export type Repository = Schema.Schema.Type<typeof Repository>;

/** Addresses a machine: the provider that runs it and its id there, scoped to a space where the provider is. */
export type MachineRef = {
  readonly provider: string;
  readonly id: string;
  readonly spaceId?: string;
  /** Where the provider runs it, for a provider that runs machines in more than one place; its preference when unset. */
  readonly location?: Location;
};

export const MachineInfo = Schema.Struct({
  provider: Schema.String,
  id: Schema.String,
  location: Location,
  /** Confined away from the host: a sandbox, rather than the process's own machine. */
  isolated: Schema.Boolean,
  spaceId: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  baseImage: Schema.optional(Schema.String),
  repositories: Schema.optional(Schema.Array(Repository)),
  createdAt: Schema.optional(Schema.String),
  expiresAt: Schema.optional(Schema.String),
});
export type MachineInfo = Schema.Schema.Type<typeof MachineInfo>;

//
// Commands.
//

export type ExecRequest = {
  /** A bash script. */
  readonly command: string;
  /** Working directory; the machine's default when unset. */
  readonly cwd?: string;
  /** Added to the machine's environment, overriding what it already has. */
  readonly env?: Readonly<Record<string, string>>;
  /** Milliseconds the command may run; the machine's own limit when unset. */
  readonly timeout?: number;
  /** Written to the command's stdin, which is then closed; carries payloads a command line cannot quote safely. */
  readonly stdin?: string;
};

export const ExecResult = Schema.Struct({
  stdout: Schema.String,
  stderr: Schema.String,
  /** `-1` when the command did not exit on its own (a signal or a timeout ended it). */
  exitCode: Schema.Number,
  success: Schema.Boolean,
  /** The signal that ended the command, where the machine reports it. */
  signal: Schema.optional(Schema.String),
  timedOut: Schema.optional(Schema.Boolean),
  /** Either stream hit the machine's output cap and was clipped at the end. */
  truncated: Schema.optional(Schema.Boolean),
  /** Absolute directory the command ran in, where the machine reports it. */
  cwd: Schema.optional(Schema.String),
  durationMs: Schema.optional(Schema.Number),
});
export type ExecResult = Schema.Schema.Type<typeof ExecResult>;

//
// Processes.
//

export type SpawnOptions = {
  /** Executable to run, resolved against `PATH` when not a path. */
  readonly command: string;
  readonly args?: readonly string[];
  /** Working directory; the machine's default when unset. */
  readonly cwd?: string;
  /** Added to the machine's environment, overriding what it already has. */
  readonly env?: Readonly<Record<string, string>>;
  /**
   * Keeps the process running after the caller's scope closes, for a server that outlives the request; on a
   * machine with `attach`, a later call re-attaches to it by {@link Process.id}.
   */
  readonly detached?: boolean;
};

export type Signal = 'SIGTERM' | 'SIGKILL' | 'SIGINT' | 'SIGHUP';

/** Characters of each output stream already read, as text: a re-attached process resumes its output after them. */
export type OutputOffsets = { readonly stdout?: number; readonly stderr?: number };

/** A running process and its standard streams. */
export interface Process {
  /** The machine's id for the process: an OS pid on the host, a job id in a sandbox. */
  readonly id: string;
  readonly stdin: WritableStream<Uint8Array>;
  readonly stdout: ReadableStream<Uint8Array>;
  readonly stderr: ReadableStream<Uint8Array>;
  /** Completes with the exit code once the process exits; `null` when a signal ended it. */
  readonly exited: Effect.Effect<number | null>;
  /** Signals the process, `SIGTERM` by default; one that already exited is left as it is. */
  kill(signal?: Signal): Effect.Effect<void>;
}

//
// Files and ports.
//

export const FileEntry = Schema.Struct({
  name: Schema.String,
  type: Schema.Literals(['file', 'directory']),
  size: Schema.optional(Schema.Number),
});
export type FileEntry = Schema.Schema.Type<typeof FileEntry>;

export type FileContent = {
  readonly bytes: Uint8Array;
  /** MIME type. */
  readonly type: string;
};

export const ExposedPort = Schema.Struct({
  port: Schema.Number,
  /** Public URL of the port, ending in `/`; the token in it is the only credential it needs. */
  url: Schema.String,
});
export type ExposedPort = Schema.Schema.Type<typeof ExposedPort>;

export type ExposePortOptions = {
  /** The server behind the port, restarted with the machine. */
  readonly command?: string;
  readonly cwd?: string;
};

//
// Machine.
//

/**
 * A computer that runs commands: the host the runtime runs on, or a sandbox. Optional members are
 * capabilities only some machines have.
 */
export interface Machine {
  readonly info: MachineInfo;
  /** Runs a bash script to completion and collects its output. */
  exec(request: ExecRequest): Effect.Effect<ExecResult, MachineError>;
  /**
   * Starts `options.command` as a process with streaming stdio. It is killed when the scope closes, unless
   * `detached`, and in any case when the compute process that resolved the service ends.
   */
  spawn(options: SpawnOptions): Effect.Effect<Process, MachineError, Scope.Scope>;
  /** Re-attaches to a detached process by id, its output resuming after `from`; it does not check the process still runs. */
  attach?(id: string, from?: OutputOffsets): Effect.Effect<Process, MachineError>;
  readFile(path: string): Effect.Effect<FileContent, MachineError>;
  writeFile(path: string, content: Uint8Array): Effect.Effect<void, MachineError>;
  listFiles(path: string): Effect.Effect<readonly FileEntry[], MachineError>;
  /** Publishes `port` at a URL anyone holding it can load, with no credentials. */
  exposePort?(port: number, options?: ExposePortOptions): Effect.Effect<ExposedPort, MachineError>;
  /** Serves a directory read-only over HTTP on this device and answers its base URL, ending in `/`. */
  publish?(path: string): Effect.Effect<string, MachineError>;
  /** Replaces the repositories attached to the machine: each is a git remote, named as given, in every later command. */
  setRepositories?(repositories: readonly Repository[]): Effect.Effect<MachineInfo, MachineError>;
}

//
// Providers.
//

export type ListOptions = {
  /** Only machines of this space, and machines that belong to no space. */
  readonly spaceId?: string;
};

export type CreateOptions = {
  /** The provider to create the machine with; the first provider that can create machines when unset. */
  readonly provider?: string;
  readonly spaceId: string;
  /** The id the machine is created under; a provider keyed by an object passes that object's id. */
  readonly id: string;
  /** Where to run it; the provider's preference when unset. */
  readonly location?: Location;
  readonly name?: string;
  readonly baseImage?: string;
  /** Milliseconds until the machine is reclaimed. */
  readonly expiresIn?: number;
  readonly repositories?: readonly Repository[];
};

/**
 * Supplies machines of one kind: the host, or sandboxes. Contributed to the runtime, which merges every
 * provider into one {@link Service}.
 */
export interface Provider {
  readonly id: string;
  /** The machines this provider can reach now; a provider that cannot enumerate answers what it knows. */
  list(options: ListOptions): Effect.Effect<readonly MachineInfo[], MachineError>;
  /** The machine `ref` names; it does not check that the machine still exists. */
  get(ref: MachineRef): Effect.Effect<Machine, MachineError>;
  create?(options: CreateOptions): Effect.Effect<Machine, MachineError>;
}

/** Builds a {@link Provider} for one compute process; what it spawns is released when `scope` closes. */
export type ProviderFactory = Effect.Effect<Provider, never, Scope.Scope>;

//
// Service.
//

export interface Service {
  /** Every machine the providers can reach, local and remote. */
  list(options?: ListOptions): Effect.Effect<readonly MachineInfo[], MachineError>;
  get(ref: MachineRef): Effect.Effect<Machine, MachineError>;
  /** The machine the runtime runs on; fails where the host cannot start processes (a browser). */
  readonly host: Effect.Effect<Machine, MachineError>;
  /** Creates a sandbox, or another machine of `options.provider`. */
  create(options: CreateOptions): Effect.Effect<Machine, MachineError>;
}

/**
 * The machines a compute process can run commands on: the host, where it can start processes (the
 * desktop app, the vite dev server, a CLI), and sandboxes on this machine or on EDGE. Each compute
 * process gets its own instance (process affinity), so nothing it spawned outlives it.
 */
export class MachineService extends Context.Service<MachineService, Service>()('@dxos/compute/MachineService') {}

/** One service over `providers`; the first provider with a given id wins. */
export const make = (providers: readonly Provider[]): Service => {
  const byId = (id: string): Effect.Effect<Provider, MachineError> => {
    const provider = providers.find((candidate) => candidate.id === id);
    return provider
      ? Effect.succeed(provider)
      : Effect.fail(new MachineError({ message: `No machine provider '${id}' in this runtime.`, context: { id } }));
  };

  const get = (ref: MachineRef) => Effect.flatMap(byId(ref.provider), (provider) => provider.get(ref));

  return {
    list: (options = {}) =>
      Effect.forEach(providers, (provider) => provider.list(options), { concurrency: 'unbounded' }).pipe(
        Effect.map((lists) => lists.flat()),
      ),
    get,
    host: get({ provider: HOST_PROVIDER, id: HOST_PROVIDER }),
    create: (options) => {
      const provider = options.provider
        ? providers.find((candidate) => candidate.id === options.provider)
        : providers.find((candidate) => candidate.create !== undefined);
      return provider?.create
        ? provider.create(options)
        : Effect.fail(
            new MachineError({
              message: options.provider
                ? `Machine provider '${options.provider}' cannot create machines.`
                : 'No machine provider in this runtime can create machines.',
            }),
          );
    },
  };
};

/** The service over what `factories` build, each built in the layer's scope. */
export const layer = (factories: readonly ProviderFactory[]): Layer.Layer<MachineService> =>
  Layer.effect(MachineService, Effect.forEach(factories, (factory) => factory).pipe(Effect.map(make)));

//
// Accessors.
//

export const list = (options?: ListOptions): Effect.Effect<readonly MachineInfo[], MachineError, MachineService> =>
  MachineService.use((service) => service.list(options));

export const get = (ref: MachineRef): Effect.Effect<Machine, MachineError, MachineService> =>
  MachineService.use((service) => service.get(ref));

export const host: Effect.Effect<Machine, MachineError, MachineService> = MachineService.use((service) => service.host);

export const create = (options: CreateOptions): Effect.Effect<Machine, MachineError, MachineService> =>
  MachineService.use((service) => service.create(options));

/** Starts a process on the host. */
export const spawn = (options: SpawnOptions): Effect.Effect<Process, MachineError, MachineService | Scope.Scope> =>
  Effect.flatMap(host, (machine) => machine.spawn(options));

/** Runs a bash script on the host. */
export const exec = (request: ExecRequest): Effect.Effect<ExecResult, MachineError, MachineService> =>
  Effect.flatMap(host, (machine) => machine.exec(request));

/** Quotes `value` as one bash word. */
export const quote = (value: string): string =>
  /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;

//
// Helpers for machine implementations.
//

/**
 * File access for a machine that can only run scripts (a dev server's route, the desktop app's shell): each call is a
 * bash script, with contents base64-encoded on stdout or stdin so binary files survive.
 */
export const scriptFiles = (
  exec: (request: ExecRequest) => Effect.Effect<ExecResult, MachineError>,
): Pick<Machine, 'readFile' | 'writeFile' | 'listFiles'> => {
  // A transfer's failure is the call's, not a command result the caller reads.
  const transfer = (label: string, request: ExecRequest) =>
    Effect.flatMap(exec(request), (result) =>
      result.exitCode === 0
        ? Effect.succeed(result.stdout)
        : Effect.fail(new MachineError({ message: `${label}: ${result.stderr.trim() || 'failed'}` })),
    );

  return {
    readFile: (path) =>
      transfer(`read ${path}`, { command: `base64 < ${quote(path)}` }).pipe(
        Effect.flatMap((encoded) =>
          Result.match(Base64.decode(encoded.replace(/\s/g, '')), {
            onSuccess: (bytes) =>
              Effect.succeed({ bytes, type: isText(bytes) ? 'text/plain' : 'application/octet-stream' }),
            onFailure: (cause) => Effect.fail(new MachineError({ message: `read ${path}: malformed`, cause })),
          }),
        ),
      ),
    writeFile: (path, content) =>
      transfer(`write ${path}`, {
        command: `f=${quote(path)}; mkdir -p -- "$(dirname -- "$f")" && base64 -d > "$f"`,
        stdin: Base64.encode(content),
      }).pipe(Effect.asVoid),
    listFiles: (path) =>
      transfer(`list ${path}`, {
        // One `type<TAB>size<TAB>name` line per entry.
        command: [
          `d=${quote(path)}`,
          '[ -d "$d" ] || { echo "not a directory" >&2; exit 2; }',
          'for f in "$d"/* "$d"/.[!.]* "$d"/..?*; do',
          '  [ -e "$f" ] || [ -L "$f" ] || continue',
          `  if [ -d "$f" ]; then printf 'd\\t\\t%s\\n' "\${f##*/}"`,
          `  else printf 'f\\t%s\\t%s\\n' "$(wc -c < "$f" | tr -d ' ')" "\${f##*/}"; fi`,
          'done',
        ].join('\n'),
      }).pipe(Effect.map(parseListing)),
  };
};

/** Whether `bytes` read as UTF-8 text, which is what a machine without MIME detection reports as `text/plain`. */
export const isText = (bytes: Uint8Array): boolean => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return !bytes.includes(0);
  } catch {
    return false;
  }
};

const parseListing = (text: string): FileEntry[] =>
  text
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line): FileEntry => {
      const [kind, size, ...rest] = line.split('\t');
      const name = rest.join('\t');
      return kind === 'd' ? { name, type: 'directory' } : { name, type: 'file', size: Number(size) };
    });
