//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { AiContext } from '@dxos/assistant';
import { describeInput } from '@dxos/assistant/Describe';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import type * as Skill from '@dxos/compute/Skill';
import { Database, type Entity, Filter, Obj, Query, Registry } from '@dxos/echo';

import type { ListedOperation, ListedSkill } from './definitions.ts';

/** The skills enabled in this conversation, or none where it has no binder. */
export const enabledSkills: Effect.Effect<
  Skill.Skill[],
  never,
  Agent.Service | Process.ManagerService | Database.Service
> = AiContext.useCurrentBinder((binder) =>
  Effect.promise(() => binder.sync()).pipe(Effect.map(() => binder.getSkills())),
).pipe(Effect.orElseSucceed((): Skill.Skill[] => []));

/**
 * {@link enabledSkills} where an agent's conversation is bound, and none elsewhere: an MCP script reads skills with
 * no conversation behind it.
 */
export const enabledSkillsIfBound: Effect.Effect<Skill.Skill[], never, Database.Service> = Effect.gen(function* () {
  const agent = yield* Effect.serviceOption(Agent.Service);
  const manager = yield* Effect.serviceOption(Process.ManagerService);
  if (Option.isNone(agent) || Option.isNone(manager)) {
    return [];
  }
  return yield* enabledSkills.pipe(
    Effect.provideService(Agent.Service, agent.value),
    Effect.provideService(Process.ManagerService, manager.value),
  );
});

/** A skill's key, or for a space-authored skill with none its URI. */
export const skillKey = (skill: Skill.Skill): string => Obj.getMeta(skill).key ?? String(Obj.getURI(skill));

/** Keys compare with or without the `dxn:` prefix, which records and definitions spell differently. */
export const sameKey = (left: string, right: string): boolean => bare(left) === bare(right);
const bare = (key: string): string => key.replace(/^dxn:/, '');

/** Whether `skill` is one of `enabled`. */
export const isEnabled = (enabled: readonly Skill.Skill[], skill: Skill.Skill): boolean =>
  enabled.some((other) => sameKey(skillKey(other), skillKey(skill)));

/** The registry's skills and any enabled one it does not hold (a space-authored skill), by name. */
export const knownSkills = (registered: readonly Skill.Skill[], enabled: readonly Skill.Skill[]): Skill.Skill[] =>
  [...registered, ...enabled.filter((skill) => !isEnabled(registered, skill))].sort((left, right) =>
    left.name.localeCompare(right.name),
  );

export const listedSkill = (skill: Skill.Skill, enabled: boolean): ListedSkill => ({
  key: skillKey(skill),
  name: skill.name,
  ...(skill.description === undefined ? {} : { description: String(skill.description) }),
  enabled,
  agentCanEnable: skill.agentCanEnable === true,
});

/** A listed operation, with the record it describes. */
export type OperationCandidate = { readonly listed: ListedOperation; readonly record: Operation.PersistentOperation };

/**
 * The operations of `skills`, each once, read from the registry's records (which every host's tools resolve through).
 * Enabled skills' come first, so an operation two skills share counts as enabled when either is.
 */
export const operationCandidates = (
  skills: readonly Skill.Skill[],
  enabled: readonly Skill.Skill[],
  records: readonly Operation.PersistentOperation[],
): OperationCandidate[] => {
  const byTool = new Map(
    records.flatMap((record) => {
      const key = Operation.getKey(record);
      const tool = key === undefined ? undefined : Operation.tryToolNameFromKey(key);
      return key === undefined || tool === undefined ? [] : [[tool, { key, record }] as const];
    }),
  );
  const ordered = [...skills].sort(
    (left, right) => Number(isEnabled(enabled, right)) - Number(isEnabled(enabled, left)),
  );
  const candidates = new Map<string, OperationCandidate>();
  for (const skill of ordered) {
    for (const tool of skill.tools) {
      const found = byTool.get(String(tool));
      if (found !== undefined && !candidates.has(bare(found.key))) {
        candidates.set(bare(found.key), {
          listed: {
            key: found.key,
            tool: String(tool),
            name: found.record.name,
            ...(found.record.description === undefined ? {} : { description: found.record.description }),
            skill: skillKey(skill),
            enabled: isEnabled(enabled, skill),
          },
          record: found.record,
        });
      }
    }
  }
  return [...candidates.values()];
};

/**
 * The listed operation with its input, labelled as code passes it (refs as `Ref<typename>`). Left out where the record's
 * schema cannot be rebuilt, which costs only that operation's input.
 */
export const withInput = ({ listed, record }: OperationCandidate): Effect.Effect<ListedOperation> =>
  Effect.try(() => describeInput(Operation.deserialize(record).input)).pipe(
    Effect.map((input) => ({ ...listed, input })),
    Effect.orElseSucceed(() => listed),
  );

/** Lower-case words, splitting dotted keys, kebab-case and camelCase; words under three letters say nothing. */
const words = (text: string): string[] =>
  text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3);

/** The items any of the query's words match, most matched first; every item, in order, without a query. */
export const ranked = <T>(
  items: readonly T[],
  query: string | undefined,
  text: (item: T) => readonly (string | undefined)[],
): T[] => {
  const terms = words(query ?? '');
  if (terms.length === 0) {
    return [...items];
  }
  return items
    .map((item) => {
      const itemWords = words(
        text(item)
          .filter((part) => part !== undefined)
          .join(' '),
      );
      return { item, score: terms.filter((term) => itemWords.some((word) => word.startsWith(term))).length };
    })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .map(({ item }) => item);
};

/** An operation as a list shows it: its description cut to the first sentence, which a lookup by key gives in full. */
export const brief = (listed: ListedOperation): ListedOperation =>
  listed.description === undefined
    ? listed
    : {
        ...listed,
        description: (/^.*?[.!?](?=\s|$)/s.exec(listed.description)?.[0] ?? listed.description).slice(0, 200),
      };

/** A search's words: lower-case, split as {@link ranked} splits them, each once. */
export const searchTerms = (text: string): string[] => [...new Set(words(text))];

/** The characters of a passage a search returns at most. */
const PASSAGE_LENGTH = 1_200;

/**
 * The passage of `text` that holds the most of `terms`: a section (up to the next heading) or a list entry, so a hit
 * carries the code and explanation around the words. Cut to {@link PASSAGE_LENGTH}, marked when cut.
 */
export const matchedPassage = (text: string, terms: readonly string[]): string => {
  const passages = text
    .split(/\n(?=#{1,4} |- `)/)
    .map((passage) => passage.trim())
    .filter((passage) => passage.length > 0);
  const best = passages
    .map((passage) => {
      const lower = passage.toLowerCase();
      return { passage, score: terms.filter((term) => lower.includes(term)).length };
    })
    .reduce<{ passage: string; score: number } | undefined>(
      (top, entry) => (top === undefined || entry.score > top.score ? entry : top),
      undefined,
    );
  const passage = best?.passage ?? '';
  return passage.length > PASSAGE_LENGTH
    ? `${passage.slice(0, PASSAGE_LENGTH)}…[+${passage.length - PASSAGE_LENGTH} chars]`
    : passage;
};

/**
 * The registered entities a query selects, from the registry service and the database's registry: a host may provide
 * them apart, as tests do.
 */
export const registered = Effect.fnUntraced(function* <T extends Entity.Unknown>(query: Query.Query<T>) {
  const fromService = yield* Registry.runQuery(query);
  const { db } = yield* Database.Service;
  const seen = new Set(fromService.map((entity) => entity.id));
  return [...fromService, ...db.registry.query(query).results.filter((entity) => !seen.has(entity.id))];
});

/**
 * The app registry's operation listing the plugins installed but not enabled. Named by key rather than imported: the
 * registry plugin sits above this package, and the agent may run in a host that does not have it.
 */
const QUERY_DISABLED_PLUGINS = 'dxn:org.dxos.operation.registry.queryDisabledPlugins';

const DisabledPlugin = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  tags: Schema.optional(Schema.Array(Schema.String)),
  core: Schema.Boolean,
});

/** A plugin installed on the host but not enabled, as the app registry describes it. */
export interface DisabledPlugin extends Schema.Schema.Type<typeof DisabledPlugin> {}

const DisabledPlugins = Schema.Struct({ plugins: Schema.Array(DisabledPlugin) });

/**
 * The plugins installed on this host but not enabled, or none where the host has no plugin registry (an agent running
 * outside the app window): a missing catalogue only narrows the search, so it never fails it.
 */
export const disabledPlugins: Effect.Effect<
  readonly DisabledPlugin[],
  never,
  Registry.Service | Database.Service | Operation.Service
> = Effect.gen(function* () {
  const [record] = yield* registered(
    Query.select(Filter.and(Filter.type(Operation.PersistentOperation), Filter.key(QUERY_DISABLED_PLUGINS))),
  );
  if (record === undefined) {
    return [];
  }
  const { plugins } = yield* Schema.decodeUnknownEffect(DisabledPlugins)(yield* Operation.invoke(record, {}));
  // A core plugin is always on; one listed off is mid-startup, not something to offer.
  return plugins.filter((plugin) => !plugin.core);
}).pipe(Effect.catchCause(() => Effect.succeed([])));
