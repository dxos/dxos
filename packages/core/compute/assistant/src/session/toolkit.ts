//
// Copyright 2025 DXOS.org
//

import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { type AiToolNotFoundError, OpaqueToolkit, ToolExecutionService, ToolResolverService } from '@dxos/ai';
import * as Skill from '@dxos/compute/Skill';
import { Filter, Obj, Registry } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { isTruthy } from '@dxos/util';

export type CreateToolkitProps<E = never, R = never> = {
  toolkit?: OpaqueToolkit.Any<E, R>;
  skills?: readonly Skill.Skill[];
  /**
   * Self-contained with handlers toolkits.
   */
  opaqueToolkits?: readonly OpaqueToolkit.Any<E, R>[];
};

/**
 * Build a combined toolkit from the skill tools and the provided toolkit.
 */
export const createToolkit = <E = never, R = never>({
  toolkit: toolkitProp,
  skills = [],
  opaqueToolkits = [],
}: CreateToolkitProps<E, R>): Effect.Effect<
  OpaqueToolkit.OpaqueToolkit<never, E, R>,
  AiToolNotFoundError,
  ToolResolverService | ToolExecutionService
> =>
  Effect.gen(function* () {
    // Dedupe: two skills binding the same operation share one tool name and one tool.
    const toolIds = [...new Set((yield* withRegistryTools(skills)).flatMap(({ tools }) => tools))];
    const skillToolkit = yield* ToolResolverService.resolveToolkit(toolIds);
    const skillToolHandler = yield* skillToolkit.toHandlers(ToolExecutionService.handlersFor(skillToolkit));
    const opaqueToolkit = OpaqueToolkit.merge(...opaqueToolkits);

    const toolkitDefs = [toolkitProp?.toolkit, skillToolkit, opaqueToolkit.toolkit].filter(isTruthy);
    // Tool names are key-derived and registry-unique, so a duplicate here is a distinct tool being
    // silently shadowed by the merge below — fail loudly instead.
    const toolNames = toolkitDefs.flatMap((def) => Object.keys(def.tools));
    const duplicates = toolNames.filter((name, index) => toolNames.indexOf(name) !== index);
    invariant(duplicates.length === 0, `Duplicate tool names in session toolkit: ${duplicates.join(', ')}`);
    const mergedToolkit = Toolkit.merge(...toolkitDefs);
    const combinedHandlerLayer = Layer.succeedContext(skillToolHandler).pipe(
      Layer.provideMerge(toolkitProp?.layer ?? OpaqueToolkit.empty.layer),
      Layer.provideMerge(opaqueToolkit.layer),
    );
    return OpaqueToolkit.make(mergedToolkit, combinedHandlerLayer);
  });

/**
 * Each skill's tools, with those of the registry skill of the same key added: a space copy of a plugin's skill carries
 * the user's edited instructions but was copied with the tools of its day, and the plugin's operations change with
 * its code. Unchanged where no registry is provided.
 */
const withRegistryTools = (skills: readonly Skill.Skill[]): Effect.Effect<Pick<Skill.Skill, 'tools'>[]> =>
  Effect.gen(function* () {
    const registry = yield* Effect.serviceOption(Registry.Service);
    if (Option.isNone(registry) || skills.every((skill) => Obj.getMeta(skill).key === undefined)) {
      return [...skills];
    }
    const registered = yield* Registry.runQuery(Filter.type(Skill.Skill)).pipe(
      Effect.provideService(Registry.Service, registry.value),
    );
    return skills.map((skill) => {
      const key = Obj.getMeta(skill).key;
      const source = key === undefined ? undefined : registered.find((other) => Obj.getMeta(other).key === key);
      return source === undefined || source === skill ? skill : { tools: [...skill.tools, ...source.tools] };
    });
  });
