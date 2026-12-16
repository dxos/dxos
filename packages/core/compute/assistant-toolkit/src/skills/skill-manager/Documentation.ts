//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import type * as Schema from 'effect/Schema';

import { type TypeDescription, describeTypes, renderFields } from '@dxos/assistant/Describe';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Annotation, Database, type Entity, Filter, Obj, Query, Ref, Registry, Scope, Type } from '@dxos/echo';
import { EID } from '@dxos/keys';
import { log } from '@dxos/log';

import {
  type DisabledPlugin,
  brief,
  isEnabled,
  knownSkills,
  matchedPassage,
  operationCandidates,
  registered,
  sameKey,
  searchTerms,
  skillKey,
  withInput,
} from './operations/catalog.ts';
import { type ReadSkill, type Search, type SearchHit } from './operations/definitions.ts';

export { DisabledPlugin, disabledPlugins, listDisabledPlugins } from './operations/catalog.ts';

const DEFAULT_LIMIT = 10;

/** Ties break by kind: what the agent can call first, since a passage only explains it. */
const KIND_ORDER: Record<SearchHit['kind'], number> = { operation: 0, skill: 1, resource: 2, type: 3, plugin: 4 };

/** Where a skill links a document: the resource's name, or none for the text of its instructions. */
type Link = { readonly skill: Skill.Skill; readonly resource?: string };

/**
 * What {@link search} and {@link read} cannot find in the space or the registry they run against, since only the host of
 * the conversation knows it. The registry itself is their `Registry.Service`.
 */
export type Sources<E = never, R = never> = {
  /** The skills the conversation has enabled, given those found in the registry and the space. */
  readonly enabledSkills: (found: readonly Skill.Skill[]) => Effect.Effect<readonly Skill.Skill[], E, R>;
  /** The types a search matches. */
  readonly types: Effect.Effect<readonly TypeDescription[], E, R>;
  /** The plugins installed on the host and not enabled. */
  readonly disabledPlugins: Effect.Effect<readonly DisabledPlugin[], E, R>;
};

/** The types the database's registry holds, and those its sources list. */
export const registeredTypes: Effect.Effect<readonly TypeDescription[], never, Database.Service> = Database.query(
  Query.select(Filter.type(Type.Type)).from(Scope.registry()),
).run.pipe(Effect.map((types) => describeTypes(types)));

/**
 * What the registry publishes for {@link search} and {@link read}: the skills, the documents they link and the
 * operation records. A linked document is listed only where the registry holds it, as the space's own are in the space.
 */
export const publications = Effect.gen(function* () {
  const registry = yield* Registry.Service;
  const { db } = yield* Database.Service;
  const skills = yield* registered(Query.select(Filter.type(Skill.Skill)));
  const spaceSkills = yield* Database.query(Filter.type(Skill.Skill)).run;
  const documents = new Map<string, Obj.Unknown>();
  const collect = (ref: Ref.Ref<Obj.Unknown>): void => {
    const target = ref.peek() ?? registry.getByURI(ref.uri) ?? db.registry.getByURI(ref.uri);
    if (!Obj.isObject(target) || Obj.getDatabase(target) !== undefined || documents.has(target.id)) {
      return;
    }
    documents.set(target.id, target);
    const content: unknown = Reflect.get(target, 'content');
    if (Ref.isRef(content)) {
      collect(content);
    }
  };
  for (const skill of [...skills, ...spaceSkills]) {
    collect(skill.instructions.source);
    Object.values(skill.resources ?? {}).forEach(collect);
  }
  const operations = yield* registered(Query.select(Filter.type(Operation.PersistentOperation)));
  return [...skills, ...documents.values(), ...operations];
});

/**
 * The operation `key` names, where a registered skill's instructions take an input from it, which {@link read} then
 * runs. Not a space's skill, since whoever writes one there would choose the operation.
 */
export const templateOperation = Effect.fnUntraced(function* (key: string) {
  const skills = yield* registered(Query.select(Filter.type(Skill.Skill)));
  const named = skills.some((skill) =>
    skill.instructions.inputs?.some(({ operation }) => operation !== undefined && sameKey(operation, key)),
  );
  if (!named) {
    return undefined;
  }
  const records = yield* registered(Query.select(Filter.type(Operation.PersistentOperation)));
  const record = records.find((candidate) => sameKey(Operation.getKey(candidate) ?? '', key));
  return record === undefined ? undefined : Operation.deserialize(record);
});

/** The skills among `found` that `keys` name, for a host that knows its enabled skills by key. */
export const enabledByKey = (found: readonly Skill.Skill[], keys: readonly string[]): Skill.Skill[] =>
  found.filter((skill) => keys.some((key) => sameKey(key, skillKey(skill))));

/** The key {@link enabledByKey} finds a skill by: its own, or its URI where it has none. */
export const keyOf = skillKey;

/**
 * Searches the space, the registry and `sources` for the documentation the words of `query` name, best match first. A
 * source that fails fails the search, so no hits means that nothing matched.
 */
export const search = Effect.fnUntraced(function* <E, R>(
  { query, limit = DEFAULT_LIMIT }: Schema.Schema.Type<typeof Search.input>,
  sources: Sources<E, R>,
) {
  const terms = searchTerms(query);
  if (terms.length === 0) {
    return [];
  }

  // One full-text query per word, over the space and the registries: an entity scores by the words it holds, so a
  // hit need not hold every word.
  const scores = new Map<string, { entity: Entity.Unknown; score: number }>();
  for (const term of terms) {
    const matched = [
      ...(yield* Database.query(Query.select(Filter.text(term)).from(Scope.space())).run),
      ...(yield* registered(Query.select(Filter.text(term)))),
    ];
    for (const entity of matched) {
      const entry = scores.get(entity.id) ?? { entity, score: 0 };
      entry.score += 1;
      scores.set(entity.id, entry);
    }
  }

  const spaceSkills = yield* Database.query(Filter.type(Skill.Skill)).run;
  const found = [...(yield* registered(Query.select(Filter.type(Skill.Skill)))), ...spaceSkills];
  const enabled = yield* sources.enabledSkills(found);
  const skills = knownSkills(found, enabled);
  const links = yield* linkedDocuments(skills);
  const records = yield* registered(Query.select(Filter.type(Operation.PersistentOperation)));
  const operations = new Map(
    operationCandidates(
      skills.filter((skill) => isEnabled(enabled, skill) || skill.agentCanEnable === true),
      enabled,
      records,
    ).map((candidate) => [candidate.record.id, candidate] as const),
  );

  const hits: { hit: SearchHit; score: number }[] = [];
  for (const { entity, score } of scores.values()) {
    const link = links.get(entity.id);
    if (link !== undefined && Obj.isObject(entity)) {
      // The document matched, so it is listed even where the text it keeps apart does not load.
      const text = yield* Skill.resourceText(entity).pipe(
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            log.warn('skill document has no readable text; listed without a passage', {
              skill: skillKey(link.skill),
              resource: link.resource,
              cause: Cause.pretty(cause),
            });
            return '';
          }),
        ),
      );
      hits.push({
        score,
        hit: {
          kind: 'resource',
          key: skillKey(link.skill),
          name: link.skill.name,
          ...(link.resource === undefined ? {} : { resource: link.resource }),
          passage: matchedPassage(text, terms),
          enabled: isEnabled(enabled, link.skill),
        },
      });
    } else if (Obj.instanceOf(Skill.Skill, entity)) {
      hits.push({
        score: score + namedBy(terms, skillKey(entity), entity.name),
        hit: skillHit(entity, isEnabled(enabled, entity)),
      });
    } else if (Obj.instanceOf(Operation.PersistentOperation, entity)) {
      const candidate = operations.get(entity.id);
      if (candidate !== undefined) {
        const { key, name, description, skill, tool, input, enabled } = brief(yield* withInput(candidate));
        const hiddenInCodeMode = Option.isSome(Annotation.get(candidate.record, Operation.HiddenInCodeModeAnnotation));
        hits.push({
          score: score + namedBy(terms, key, name, tool),
          hit: {
            kind: 'operation',
            key,
            name,
            description,
            skill,
            tool,
            input,
            enabled,
            ...(hiddenInCodeMode ? { hiddenInCodeMode } : {}),
          },
        });
      }
    }
  }

  // Types are schemas rather than objects, which a text query does not read: their names and fields are matched.
  for (const type of yield* sources.types) {
    const score = typeScore(type, terms);
    if (score > 0) {
      hits.push({
        score,
        hit: {
          kind: 'type',
          key: type.dxn,
          name: type.typename,
          description: type.kind,
          fields: renderFields(type.fields),
        },
      });
    }
  }

  // A disabled plugin's skills and operations are absent until it activates, so its config is all there is to match.
  for (const plugin of yield* sources.disabledPlugins) {
    const score = namedBy(terms, plugin.id, plugin.name, plugin.description, ...(plugin.tags ?? []));
    if (score > 0) {
      hits.push({
        score,
        hit: {
          kind: 'plugin',
          key: plugin.id,
          ...(plugin.name === undefined ? {} : { name: plugin.name }),
          ...(plugin.description === undefined ? {} : { description: plugin.description }),
          ...(plugin.tags === undefined ? {} : { tags: plugin.tags }),
          enabled: false,
        },
      });
    }
  }

  // A skill's document can match through more than one object (a spec and its text): it is listed once.
  const seen = new Set<string>();
  return hits
    .sort((left, right) => right.score - left.score || KIND_ORDER[left.hit.kind] - KIND_ORDER[right.hit.kind])
    .filter(({ hit }) => {
      const id = `${hit.kind}:${hit.key}:${hit.resource ?? ''}`;
      if (seen.has(id)) {
        return false;
      }
      seen.add(id);
      return true;
    })
    .slice(0, limit)
    .map(({ hit }) => hit);
});

/**
 * A skill's instructions, ending with the names of its resources, or with `resource` the text of that one. Fails with
 * `Skill.NotFoundError` for a skill or a resource there is not.
 */
export const read = Effect.fnUntraced(function* <E, R>(
  { key, resource }: Schema.Schema.Type<typeof ReadSkill.input>,
  sources: Pick<Sources<E, R>, 'enabledSkills'>,
) {
  const spaceSkills = yield* Database.query(Filter.type(Skill.Skill)).run;
  const matches = (candidate: Skill.Skill) => sameKey(skillKey(candidate), key);
  const found = [...(yield* registered(Query.select(Filter.type(Skill.Skill)))), ...spaceSkills];
  const known = knownSkills(found, yield* sources.enabledSkills(found)).filter(matches);
  // A space copy wins: it is a fork that carries the user's edits.
  const skill = spaceSkills.find(matches) ?? known[0];
  if (skill === undefined) {
    return yield* Effect.fail(new Skill.NotFoundError({ context: { key } }));
  }
  // A fork made before its plugin shipped a resource lacks it, so the registry copy's resources still count.
  const copies = [skill, ...known.filter((candidate) => candidate !== skill)];
  const available = yield* Effect.forEach(copies, (copy) => Skill.getAvailableResourceNames(copy));
  const names = [...new Set(available.flat())];
  if (resource !== undefined) {
    for (const copy of copies) {
      const text = yield* Skill.loadResource(copy, resource);
      if (text !== undefined) {
        return text;
      }
    }
    return yield* Effect.fail(
      new Skill.NotFoundError({
        message: `Skill \`${key}\` has no resource \`${resource}\`; it has: ${names.join(', ') || 'none'}.`,
        context: { key, resource },
      }),
    );
  }
  const instructions = yield* Template.processTemplate(skill.instructions);
  return names.length === 0
    ? instructions
    : `${instructions}\n\nResources (read one with its name): ${names.map((name) => `\`${name}\``).join(', ')}`;
});

const skillHit = (skill: Skill.Skill, enabled: boolean): SearchHit => ({
  kind: 'skill',
  key: skillKey(skill),
  name: skill.name,
  ...(skill.description === undefined ? {} : { description: String(skill.description) }),
  enabled,
  agentCanEnable: skill.agentCanEnable === true,
});

/**
 * The documents each skill links, by the id of the linked object: its resources, reached by traversing the `resources`
 * map in each source, and the text of its instructions.
 */
const linkedDocuments = Effect.fnUntraced(function* (skills: readonly Skill.Skill[]) {
  const traversal = Query.select(Filter.type(Skill.Skill)).reference('resources');
  // Annotated, since the traversal's own type does not follow a map of refs.
  const resources: Entity.Unknown[] = [...(yield* registered(traversal)), ...(yield* Database.query(traversal).run)];
  const reached = new Set(resources.map((entity) => entity.id));
  const registry = yield* Registry.Service;
  const { db } = yield* Database.Service;
  // A ref to a registry entity (a plugin's spec) names it by DXN.
  const targetIds = (ref: Ref.Ref<Obj.Unknown>, visited: ReadonlySet<string> = new Set()): string[] => {
    const target = ref.peek() ?? registry.getByURI(ref.uri) ?? db.registry.getByURI(ref.uri);
    if (target !== undefined) {
      if (visited.has(target.id)) {
        return [];
      }
      // A document that keeps its text apart (a spec) is found by that text; a cycle of such refs ends where it repeats.
      const content: unknown = Reflect.get(target, 'content');
      return [target.id, ...(Ref.isRef(content) ? targetIds(content, new Set([...visited, target.id])) : [])];
    }
    const eid = EID.tryParse(ref.uri);
    const id = eid === undefined ? undefined : EID.getEntityId(eid);
    return id === undefined ? [] : [id];
  };
  const links = new Map<string, Link>();
  for (const skill of skills) {
    for (const id of targetIds(skill.instructions.source)) {
      links.set(id, { skill });
    }
    for (const [resource, ref] of Object.entries(skill.resources ?? {})) {
      const [id, ...parts] = targetIds(ref);
      if (id !== undefined && reached.has(id)) {
        for (const linked of [id, ...parts]) {
          links.set(linked, { skill, resource });
        }
      }
    }
  }
  return links;
});

/**
 * The words of `terms` an entity's key or name starts a word of: these count again, so an operation or a skill a query
 * names outranks a long document that merely uses the same words.
 */
const namedBy = (terms: readonly string[], ...names: readonly (string | undefined)[]): number => {
  const words = searchTerms(names.filter((name) => name !== undefined).join(' '));
  return terms.filter((term) => words.some((word) => word.startsWith(term))).length;
};

/**
 * The words of `terms` a type's name or one of its field names starts; its name counts twice, as an operation's does
 * (its text match and its name). A query that is the type's name (`TaskSet` for `org.dxos.type.taskSet`) ranks it
 * first: an agent searching a type's name wants its fields, and every operation
 * mentioning the word outranked it.
 */
const typeScore = ({ typename, fields }: TypeDescription, terms: readonly string[]): number => {
  const name = searchTerms(typename.slice(typename.lastIndexOf('.') + 1));
  const exact = name.length === terms.length && name.every((word) => terms.includes(word)) ? terms.length + 1 : 0;
  return exact + 2 * namedBy(terms, typename) + namedBy(terms, ...fields.map(({ name }) => name));
};
