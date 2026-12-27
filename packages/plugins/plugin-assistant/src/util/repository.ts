//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import type * as Yaml from 'yaml';

import * as MachineService from '@dxos/compute/MachineService';
import type * as Workspace from '@dxos/compute/Workspace';

import SKILLS_SCRIPT from './read-skills.sh?raw';

/** Starts each file in a script's output, as no text file holds it. */
const SEPARATOR = '\u001e';

/** Milliseconds a read may take, as every turn waits for it. */
const READ_TIMEOUT = 5_000;

/** A file a script printed. */
export type RepositoryFile = {
  /** Path relative to the folder. */
  readonly path: string;
  /** What the script printed of it. */
  readonly text: string;
};

/** Runs a script that prints files, each as {@link SEPARATOR}, its path, a line break and its text. */
export const readFiles = (
  { machine }: Workspace.Resolved,
  script: string,
): Effect.Effect<readonly RepositoryFile[], MachineService.MachineError> =>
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
export type RepositorySkillInfo = {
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
  { path, text }: RepositoryFile,
): Effect.fn.Return<RepositorySkillInfo | undefined> {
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

/** The skills of the repository in `folder`, the first of those with one name. */
export const listSkills = Effect.fnUntraced(function* (folder: Workspace.Resolved) {
  const files = yield* readFiles(folder, SKILLS_SCRIPT);
  const skills = new Map<string, RepositorySkillInfo>();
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
