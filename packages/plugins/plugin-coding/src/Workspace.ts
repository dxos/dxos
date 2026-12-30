//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import * as Agent from '@dxos/compute/Agent';
import * as MachineService from '@dxos/compute/MachineService';
import { Annotation, type Entity, Obj } from '@dxos/echo';
import { BaseError } from '@dxos/errors';

/** A directory on a machine that work happens in. */
export const Workspace = Schema.Struct({
  /** The machine that has the directory. */
  machine: MachineService.MachineRef,
  /** The device whose host `machine` is: every device calls its own machine `host`. Absent for a sandbox. */
  device: Schema.optional(Schema.String),
  /** Absolute path on that machine. */
  path: Schema.String,
});
export type Workspace = Schema.Schema.Type<typeof Workspace>;

/**
 * The directories an object's work happens in, on a session or as the default of a project's sessions. At most one
 * for each device, since the object syncs between devices and a path does not. As a session annotation, a fork or a
 * delegated session takes them over.
 */
export const WorkspacesAnnotation = Annotation.make({
  id: `${Agent.SESSION_ANNOTATION_PREFIX}workspaces`,
  schema: Schema.Array(Workspace),
});

/** The work belongs to a directory this device cannot reach. */
export class UnavailableError extends BaseError.extend('WorkspaceUnavailable', 'Workspace is not on this device.') {}

/** The directories stored on `object` itself, not those of its project; empty when it has none. */
export const get = (object: Entity.Unknown | Entity.Snapshot): readonly Workspace[] =>
  Annotation.get(object, WorkspacesAnnotation).pipe(Option.getOrElse((): readonly Workspace[] => []));

/** Replaces every workspace of `object`, e.g. to start a session where another one works; an empty list removes them. */
export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): void => {
  if (workspaces.length === 0) {
    // Removed rather than stored as an empty list, which a chat made from this one would take over instead of its project's.
    Obj.update(object, (object) => {
      delete Obj.getMeta(object).annotations[WorkspacesAnnotation.key];
    });
    return;
  }
  // ECHO refuses a nested value another object holds, as the workspaces of a forked or calling session are.
  const copies = workspaces.map((workspace) => ({ ...workspace, machine: { ...workspace.machine } }));
  if (Option.isSome(Annotation.get(object, WorkspacesAnnotation))) {
    Annotation.update(object, WorkspacesAnnotation, (list) => {
      list.splice(0, list.length, ...copies);
    });
  } else {
    Obj.update(object, (object) => {
      Annotation.set(object, WorkspacesAnnotation, copies);
    });
  }
};

const isHostOf = (workspace: Workspace, device: string | undefined): boolean =>
  workspace.machine.provider === MachineService.HOST_PROVIDER && device !== undefined && workspace.device === device;

/** The directory among `workspaces` that is on `device`'s own machine. */
export const hostPath = (workspaces: readonly Workspace[], device: string | undefined): string | undefined =>
  workspaces.find((workspace) => isHostOf(workspace, device))?.path;

/** Sets the directory `object` uses on `device`'s own machine, or clears it; other devices keep theirs. */
export const setHostPath = (object: Obj.Unknown, device: string, path: string | undefined): void => {
  const others = get(object).filter((workspace) => !isHostOf(workspace, device));
  const machine = { provider: MachineService.HOST_PROVIDER, id: MachineService.HOST_PROVIDER };
  set(object, path ? [...others, { machine, device, path }] : others);
};

/**
 * The directory `session` works in on `device`'s own machine: its own, else its project's; `undefined` when neither
 * names any. Fails when they name only directories elsewhere, or none by its full path, or when what the session
 * belongs to is not loaded, so work never runs in an unrelated directory instead.
 */
export const resolveHostPath = Effect.fnUntraced(function* (
  session: Agent.Session,
  device: string | undefined,
): Effect.fn.Return<string | undefined, UnavailableError | Agent.SessionUnavailableError> {
  let workspaces = get(session);
  if (workspaces.length === 0) {
    const project = yield* Agent.resolveProject(session);
    workspaces = project ? get(project) : [];
  }
  if (workspaces.length === 0) {
    return undefined;
  }
  const path = hostPath(workspaces, device);
  if (path === undefined) {
    return yield* Effect.fail(
      new UnavailableError({
        message: 'This session works in a folder on another machine. Choose its folder on this device first.',
      }),
    );
  }
  // Providers read a relative path as the id of a machine, `host` being the one with no folder.
  return MachineService.isAbsolutePath(path)
    ? path
    : yield* Effect.fail(
        new UnavailableError({ message: `The working folder '${path}' must be a full path, such as /Users/me/code.` }),
      );
});

/** A session's folder, and the machine that has it, working there. */
export type Resolved = {
  /** The host, with commands and relative paths starting in the folder. */
  readonly machine: MachineService.Machine;
  /** Absolute path of the folder. */
  readonly path: string;
};

/** {@link resolveHostPath}, with the host at that directory; `undefined` when the session has no folder. */
export const resolve = Effect.fnUntraced(function* (
  session: Agent.Session,
  device: string | undefined,
): Effect.fn.Return<
  Resolved | undefined,
  UnavailableError | Agent.SessionUnavailableError | MachineService.MachineError,
  MachineService.MachineService
> {
  const path = yield* resolveHostPath(session, device);
  if (path === undefined) {
    return undefined;
  }
  return { machine: yield* MachineService.get({ provider: MachineService.HOST_PROVIDER, id: path }), path };
});
