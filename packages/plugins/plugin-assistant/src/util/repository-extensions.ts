//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import type * as Yaml from 'yaml';

import { OpaqueToolkit } from '@dxos/ai';
import { type Extension } from '@dxos/assistant';
import type * as Agent from '@dxos/compute/Agent';
import * as MachineService from '@dxos/compute/MachineService';
import * as Workspace from '@dxos/compute/Workspace';
import { log } from '@dxos/log';

import INSTRUCTIONS_SCRIPT from './read-instructions.sh?raw';
import SKILLS_SCRIPT from './read-skills.sh?raw';

/** Bytes of an instruction file the model is given; the script cuts it just past them, and the rest it can read itself. */
const MAX_INSTRUCTIONS = 60_000;

/** Characters of a skill's description in the list, which is there to choose a skill by. */
const MAX_DESCRIPTION = 300;

/** Starts each file in a script's output, as no text file holds it. */
const SEPARATOR = '\u001e';

/** Milliseconds a read may take, as every turn waits for it. */
const READ_TIMEOUT = 5_000;

/** Name of the tool that reads a skill of the repository. */
export const REPO_SKILL = 'repo_skill';

type File = { readonly path: string; readonly text: string };

/** Runs a script that prints files, each as {@link SEPARATOR}, its path, a line break and its text. */
const readFiles = (
  { machine }: Workspace.Resolved,
  script: string,
): Effect.Effect<readonly File[], MachineService.MachineError> =>
  Effect.flatMap(machine.exec({ command: script, timeout: READ_TIMEOUT }), ({ success, stdout, stderr, truncated }) =>
    success && !truncated
      ? Effect.succeed(
          stdout
            .replaceAll('\r\n', '\n')
            .split(SEPARATOR)
            .slice(1)
            .map((entry) => {
              const end = entry.indexOf('\n');
              return { path: entry.slice(0, end), text: entry.slice(end + 1) };
            }),
        )
      : Effect.fail(
          new MachineService.MachineError({
            message: `Could not read the repository: ${truncated ? 'too much text' : stderr.trim()}`,
          }),
        ),
  );

/** A skill found in the repository. */
export type RepositorySkill = {
  /** Name it is listed and read by. */
  readonly name: string;
  /** When to use it, from its front matter. */
  readonly description: string;
  /** Path of its `SKILL.md`, relative to the folder. */
  readonly path: string;
};

const NOT_FOR_MODEL = 'disable-model-invocation';

const Frontmatter = Schema.Struct({
  name: Schema.optional(Schema.String),
  description: Schema.String,
  [NOT_FOR_MODEL]: Schema.optional(Schema.Boolean),
});

/** Frontmatter as data; where it is not YAML (a description with a bare `: `, say), its one-line values as written. */
const parseFrontmatter = (yaml: typeof Yaml, text: string): Effect.Effect<unknown> =>
  Effect.try((): unknown => yaml.parse(text)).pipe(
    Effect.orElseSucceed(() => {
      const entries = Object.fromEntries(
        [...text.matchAll(/^([\w-]+): *(.+)$/gm)].map(([, key, value]) => [key, value]),
      );
      // Only a plain no lists the skill: `true # manual only` is still its author's wish.
      const hidden = entries[NOT_FOR_MODEL];
      return { ...entries, [NOT_FOR_MODEL]: hidden !== undefined && !/^(["']?)false\1(\s+#.*)?\s*$/i.test(hidden) };
    }),
  );

/** The skill a `SKILL.md` declares; undefined when it describes none or its author keeps it from the model. */
const parseSkill = Effect.fnUntraced(function* (
  yaml: typeof Yaml,
  { path, text }: File,
): Effect.fn.Return<RepositorySkill | undefined> {
  const data = yield* parseFrontmatter(yaml, text);
  if (!Schema.is(Frontmatter)(data) || data[NOT_FOR_MODEL]) {
    return undefined;
  }
  return {
    name: data.name ?? path.split('/').at(-2) ?? path,
    description: data.description.replace(/\s+/g, ' ').trim(),
    path,
  };
});

const listSkills = Effect.fnUntraced(function* (folder: Workspace.Resolved) {
  const files = yield* readFiles(folder, SKILLS_SCRIPT);
  const skills = new Map<string, RepositorySkill>();
  if (files.length > 0) {
    // Loaded here to keep the parser out of the app's startup.
    const yaml = yield* Effect.promise(() => import('yaml'));
    for (const file of files) {
      const skill = yield* parseSkill(yaml, file);
      if (skill && !skills.has(skill.name)) {
        skills.set(skill.name, skill);
      }
    }
  }
  return [...skills.values()];
});

const clip = (text: string, length: number): string =>
  text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;

/** What the repository extensions need of the host. */
export type RepositoryOptions = {
  /** The key of the device the chat's process runs on, which picks the chat's folder there. */
  readonly device: () => string | undefined;
};

type Folder = Effect.Effect<Workspace.Resolved | undefined, Workspace.UnavailableError | MachineService.MachineError>;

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

const INSTRUCTIONS_KEY = 'org.dxos.plugin.assistant.extension.repository-instructions';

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

const SKILLS_KEY = 'org.dxos.plugin.assistant.extension.repository-skills';

const RepoSkill = Tool.make(REPO_SKILL, {
  description:
    "Returns the instructions of one of the repository's own skills, as listed in the conversation. Call it before " +
    'work the skill covers. These are files of the repository, not the skills you can enable.',
  parameters: Schema.Struct({
    name: Schema.String.annotate({ description: 'The name of the skill, as listed.' }),
  }),
  success: Schema.String,
});

const SkillsToolkit = Toolkit.make(RepoSkill);

/** Lists the skills of the repository a chat works in, and gives the model one's instructions when it asks. */
export const repositorySkills = (options: RepositoryOptions): Extension.Definition => ({
  key: SKILLS_KEY,
  make: Effect.fnUntraced(function* ({ chat }) {
    const workspace = yield* folderOf(chat, options);
    return (
      workspace && {
        name: 'repository-skills',
        tools: OpaqueToolkit.make(
          SkillsToolkit,
          SkillsToolkit.toLayer({
            [REPO_SKILL]: ({ name }) =>
              Effect.gen(function* () {
                const folder = yield* workspace;
                if (!folder) {
                  return 'This chat has no working folder, so there is no repository to read skills from.';
                }
                const skills = yield* listSkills(folder);
                // Repositories also refer to a skill by its folder, whose name its frontmatter can differ from.
                const skill =
                  skills.find((candidate) => candidate.name === name) ??
                  skills.find((candidate) => candidate.path.split('/').at(-2) === name);
                if (!skill) {
                  return `The repository has no skill '${name}'. It has: ${skills.map(({ name }) => name).join(', ') || 'none'}.`;
                }
                const { bytes } = yield* folder.machine.readFile(skill.path);
                const directory = skill.path.slice(0, skill.path.lastIndexOf('/'));
                return `Files the skill names are relative to ${directory}.\n\n${new TextDecoder().decode(bytes)}`;
              }).pipe(Effect.catch((error) => Effect.succeed(`The skill could not be read: ${error.message}`))),
          }),
        ),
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
                      `work one covers, load it with ${REPO_SKILL}.\n` +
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
