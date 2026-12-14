//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import type * as Schema from 'effect/Schema';

import { type TypeDescription, describeTypes, renderFields } from '@dxos/assistant/Describe';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Annotation, Database, type Entity, Filter, Obj, Query, Ref, Registry, Scope, Type } from '@dxos/echo';
import { EID } from '@dxos/keys';

import {
  brief,
  disabledPlugins,
  enabledSkillsIfBound,
  isEnabled,
  knownSkills,
  matchedPassage,
  operationCandidates,
  registered,
  searchTerms,
  skillKey,
  withInput,
} from './catalog.ts';
import { Search, type SearchHit } from './definitions.ts';

const DEFAULT_LIMIT = 10;

/** Ties break by kind: what the agent can call first, since a passage only explains it. */
const KIND_ORDER: Record<SearchHit['kind'], number> = { operation: 0, skill: 1, resource: 2, type: 3, plugin: 4 };

/** Where a skill links a document: the resource's name, or none for the text of its instructions. */
type Link = { readonly skill: Skill.Skill; readonly resource?: string };

/**
 * The search itself. It reads the agent's services only if they are there, to tell which skills the conversation has
 * enabled; without them (an MCP script) no skill counts as enabled.
 */
export const searchDocumentation = Effect.fnUntraced(function* ({
  query,
  limit = DEFAULT_LIMIT,
}: Schema.Schema.Type<typeof Search.input>) {
  const terms = searchTerms(query);
  if (terms.length === 0) {
    return [];
  }

  // One full-text query per word, over the space and the registries: an entity scores by the words it holds, so a
  // hit need not hold every word.
  const scores = new Map<string, { entity: Entity.Unknown; score: number }>();
  for (const term of terms) {
    const matched = [
      ...(yield* Database.query(Query.select(Filter.text(term)).from(Scope.space())).run.pipe(
        Effect.orElseSucceed((): Entity.Unknown[] => []),
      )),
      ...(yield* registered(Query.select(Filter.text(term)))),
    ];
    for (const entity of matched) {
      const entry = scores.get(entity.id) ?? { entity, score: 0 };
      entry.score += 1;
      scores.set(entity.id, entry);
    }
  }

  const enabled = yield* enabledSkillsIfBound;
  const spaceSkills = yield* Database.query(Filter.type(Skill.Skill)).run.pipe(
    Effect.orElseSucceed((): Skill.Skill[] => []),
  );
  const skills = knownSkills([...(yield* registered(Query.select(Filter.type(Skill.Skill)))), ...spaceSkills], enabled);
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
      const text = yield* Skill.resourceText(entity).pipe(Effect.orElseSucceed(() => ''));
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
  const types = yield* Database.query(Query.select(Filter.type(Type.Type)).from(Scope.registry())).run;
  for (const type of describeTypes(types)) {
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
  for (const plugin of yield* disabledPlugins) {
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

export default Search.pipe(Operation.withHandler(searchDocumentation));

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
  const reached = new Set(
    [
      ...(yield* registered(traversal)),
      ...(yield* Database.query(traversal).run.pipe(Effect.orElseSucceed((): Obj.Unknown[] => []))),
    ].map((entity) => entity.id),
  );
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
