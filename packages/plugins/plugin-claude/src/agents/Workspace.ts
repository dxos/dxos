//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as Agent from '@dxos/compute/Agent';
import * as Project from '@dxos/compute/Project';
import { Obj } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';
import * as ProjectFolder from '@dxos/plugin-coding/ProjectFolder';
import * as Workspace from '@dxos/plugin-coding/Workspace';

import { AGENT_KEY_PREFIX } from '../constants.ts';

const SEPARATOR = '_';
const MAX_SLUG = 40;

/** The project a chat was opened under. */
export const projectOf = (chat: Agent.Session): Project.Project | undefined => {
  const parent = Obj.getParent(chat);
  return parent && Obj.instanceOf(Project.Project, parent) ? parent : undefined;
};

/**
 * The folder `chat` works in on `device`: its own, else its project's. `elsewhere` names whichever of the two has
 * folders on other devices only, so the work is refused rather than done in an unrelated folder; for the same reason it
 * fails when what the chat belongs to is not loaded.
 */
export const sessionFolder = Effect.fnUntraced(function* (
  chat: Agent.Session,
  options: ProjectFolder.Options,
): Effect.fn.Return<{ folder?: string; elsewhere?: 'chat' | 'project' }, Agent.SessionUnavailableError> {
  const own = Workspace.get(chat);
  if (own.length > 0) {
    const folder = Workspace.hostPath(own, options.device);
    return folder ? { folder } : { elsewhere: 'chat' };
  }
  const project = yield* Agent.resolveProject(chat);
  const folder = project && ProjectFolder.get(project, options);
  if (folder) {
    return { folder };
  }
  return project && Workspace.get(project).length > 0 ? { elsewhere: 'project' } : {};
});

/**
 * Whether `chat` works in a worktree of its folder: one delegated a task does, whichever folder it has, so its changes
 * stay apart from the checkout and from other delegations. Settled by its first turn (`started`), as an agent moved to
 * another directory later loses its conversation: a recorded branch keeps it there though its tasks are deleted.
 */
export const isIsolated = (chat: Agent.Session, { started }: { started: boolean }): boolean =>
  Obj.getKeys(chat, BRANCH_KEY).length > 0 || (chat.tasks.length > 0 && !started);

/** Names the chat's worktree: its space and id, which is how a sweep finds the chat again. */
export const worktreeKey = (chat: Agent.Session): string | undefined => {
  const spaceId = Obj.getDatabase(chat)?.spaceId;
  return spaceId ? `${spaceId}${SEPARATOR}${chat.id}` : undefined;
};

export const parseWorktreeKey = (key: string): { spaceId: SpaceId; chatId: string } | undefined => {
  const [spaceId, chatId, ...rest] = key.split(SEPARATOR);
  return spaceId && chatId && rest.length === 0 && SpaceId.isValid(spaceId) && Obj.ID.isValid(chatId)
    ? { spaceId, chatId }
    : undefined;
};

/** Foreign-key source under which a chat records the branch its worktree is on. */
const BRANCH_KEY = `${AGENT_KEY_PREFIX}.git-branch`;

/**
 * The branch a delegated chat works on: the one it recorded, else a new name readable from the chat's
 * name and unique by its id. Recorded because the chat's name changes (it is titled after its first
 * turn) and the branch holding its work must not.
 */
export const branchName = (chat: Agent.Session): string => {
  const recorded = Obj.getKeys(chat, BRANCH_KEY).at(-1)?.id;
  if (recorded) {
    return recorded;
  }
  const slug = (chat.name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG)
    .replace(/^-+|-+$/g, '');
  const suffix = chat.id.slice(-8).toLowerCase();
  return `composer/${slug ? `${slug}-` : ''}${suffix}`;
};

/** Remembers the branch the chat's worktree is on; a folder that is not a repository has none. */
export const recordBranch = (chat: Agent.Session, branch: string): void => {
  if (branch && Obj.getKeys(chat, BRANCH_KEY).at(-1)?.id !== branch) {
    Obj.update(chat, (chat) => {
      Obj.getMeta(chat).keys.push({ source: BRANCH_KEY, id: branch });
    });
  }
};
