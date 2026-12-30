//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { type Extension } from '@dxos/assistant';
import type * as Agent from '@dxos/compute/Agent';
import * as MachineService from '@dxos/compute/MachineService';
import * as Skill from '@dxos/compute/Skill';
import { log } from '@dxos/log';

import { CodingOperation } from '#types';

import { CodingNamespace } from '../namespace.ts';
import * as Workspace from '../Workspace.ts';
import INSTRUCTIONS_SCRIPT from './read-instructions.sh?raw';
import { listSkills, readFiles } from './repository.ts';

/** Bytes of an instruction file the model is given; the script cuts it just past them, and the rest it can read itself. */
const MAX_INSTRUCTIONS = 60_000;

/** Characters of a skill's description in the list, which is there to choose a skill by. */
const MAX_DESCRIPTION = 300;

const clip = (text: string, length: number): string =>
  text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;

/** What the repository extensions need of the host. */
export type RepositoryOptions = {
  /** The key of the device the chat's process runs on, which picks the chat's folder there. */
  readonly device: () => string | undefined;
};

type Folder = Effect.Effect<
  Workspace.Resolved | undefined,
  Workspace.UnavailableError | Agent.SessionUnavailableError | MachineService.MachineError
>;

/** The folder `chat` works in, looked up at each run as a person may change it; undefined where there are no machines. */
const folderOf = Effect.fnUntraced(function* (
  chat: Agent.Session,
  { device }: RepositoryOptions,
): Effect.fn.Return<Folder | undefined> {
  const machines = Option.getOrUndefined(yield* Effect.serviceOption(MachineService.MachineService));
  return (
    machines &&
    Effect.suspend(() => Workspace.resolve(chat, device())).pipe(
      Effect.provideService(MachineService.MachineService, machines),
    )
  );
});

/**
 * What `read` says of the session's folder: nothing without one, which withdraws what an earlier folder said, and
 * `undefined` when it cannot be read, which its tools report.
 */
const fromFolder =
  (key: string, workspace: Folder) =>
  (
    read: (folder: Workspace.Resolved) => Effect.Effect<readonly string[], MachineService.MachineError>,
  ): Effect.Effect<readonly string[] | undefined> =>
    workspace.pipe(
      Effect.flatMap((folder) => (folder ? read(folder) : Effect.succeed([]))),
      Effect.catch((error) =>
        Effect.sync(() => {
          log.warn('repository not read', { extension: key, error });
          return undefined;
        }),
      ),
    );

const INSTRUCTIONS_KEY = `${CodingNamespace.key}.extension.repository-instructions`;

/** Keeps what a repository tells its agents (`AGENTS.md`, `CLAUDE.md`) in view of a chat that works in its folder. */
export const repositoryInstructions = (options: RepositoryOptions): Extension.Definition => ({
  key: INSTRUCTIONS_KEY,
  make: Effect.fnUntraced(function* ({ chat }) {
    const workspace = yield* folderOf(chat, options);
    return (
      workspace && {
        name: 'repository-instructions',
        restate: () =>
          fromFolder(
            INSTRUCTIONS_KEY,
            workspace,
          )((folder) =>
            Effect.map(readFiles(folder, INSTRUCTIONS_SCRIPT), (files) => {
              const distinct = files.filter(
                ({ text }, index) =>
                  text.trim().length > 0 && files.findIndex((other) => other.text === text) === index,
              );
              if (distinct.length === 0) {
                return [];
              }
              const sections = distinct.map(({ path, text }) =>
                new TextEncoder().encode(text).length > MAX_INSTRUCTIONS
                  ? `# ${path}\n\n${text.trimEnd()}…\n\n(Cut here; read ${path} for the rest.)`
                  : `# ${path}\n\n${text.trimEnd()}`,
              );
              return [
                `You work in ${folder.path}. The repository there gives its agents the instructions below. Follow ` +
                  `them for work in it; what the person says in this conversation comes first.\n\n${sections.join('\n\n')}`,
              ];
            }),
          ),
      }
    );
  }),
});

const SKILLS_KEY = `${CodingNamespace.key}.extension.repository-skills`;

/** Lists the skills of the repository a chat works in; the agent reads one with `CodingOperation.ReadRepositorySkill`. */
export const repositorySkills = (options: RepositoryOptions): Extension.Definition => ({
  key: SKILLS_KEY,
  make: Effect.fnUntraced(function* ({ chat }) {
    const workspace = yield* folderOf(chat, options);
    return (
      workspace && {
        name: 'repository-skills',
        restate: () =>
          fromFolder(
            SKILLS_KEY,
            workspace,
          )((folder) =>
            Effect.map(listSkills(folder), (skills) =>
              skills.length === 0
                ? []
                : [
                    `The repository in ${folder.path} has skills of its own: instructions for kinds of work. Before ` +
                      `work one covers, load it with the '${CodingOperation.ReadRepositorySkill.meta.name}' operation (` +
                      `${Skill.toolName(CodingOperation.ReadRepositorySkill)}).\n` +
                      skills
                        .map(({ name, description }) => `- ${name}: ${clip(description, MAX_DESCRIPTION)}`)
                        .join('\n'),
                  ],
            ),
          ),
      }
    );
  }),
});
