//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as ActivationEvent from '@dxos/app-framework/ActivationEvent';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability$ from '@dxos/app-framework/Capability';
import type * as Role from '@dxos/app-framework/Role';
import { type Type } from '@dxos/echo';

import { type Translations } from '../app/index.ts';
import * as AppActivationEvents from './AppActivationEvents.ts';
import * as AppCapabilities from './AppCapabilities.ts';
import * as CommandsAdapter from './CommandsAdapter.ts';
import * as PluginAssetAdapter from './PluginAssetAdapter.ts';
import * as SchemaAdapter from './SchemaAdapter.ts';
import * as SpaceTemplatesAdapter from './SpaceTemplatesAdapter.ts';
import * as SurfaceAdapter from './SurfaceAdapter.ts';
import * as TranslationsAdapter from './TranslationsAdapter.ts';

/**
 * Type of a maker built by {@link Capability$.moduleMaker}. Naming it keeps declaration emit
 * portable: a capability tag whose type structurally carries a type this module doesn't re-export
 * (e.g. `@dxos/compute`'s `Skill.Definition`) would otherwise have to be named here (TS2883), and
 * `C` reaches this alias only through `typeof`.
 */
type Maker<C extends Capability$.AnyTag> = ReturnType<typeof Capability$.moduleMaker<C>>;

//
// Lazy module makers (loader-based bodies).
//

/**
 * Module maker contributing app-graph node builders. Gated by default on the host's idle event
 * rather than the contributing plugin's own start: a builder is what puts a plugin's items in
 * the navtree, so gating it on the plugin's own start (fired when its surface renders) is a
 * deadlock — the item never appears, so it can never be opened. Declare `activatesOn` to override.
 */
export const appGraphBuilder: Maker<typeof AppCapabilities.AppGraphBuilder> = Capability$.moduleMaker(
  'AppGraphBuilder',
  AppCapabilities.AppGraphBuilder,
  { activatesOn: ActivationEvents.Idle, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/**
 * Module maker contributing settings. Ungated by default because settings VALUES are read
 * app-wide through the strict `useAtomCapability` hook — including from components that mount
 * with the shell at ready (the transcription driver's `ReactContext`, `DeckLayout`) and from
 * `requires` on boot modules — where a post-ready gate trips the missing-capability invariant.
 * A plugin whose settings are read only from its own deferred surfaces declares
 * `activatesOn: ActivationEvents.Idle` to keep them off the startup pass.
 *
 * Stated explicitly rather than inherited: omitting `activatesOn` now normalizes to Idle, which
 * is precisely the post-ready gate this paragraph rules out.
 */
export const settings: Maker<typeof AppCapabilities.Settings> = Capability$.moduleMaker(
  'Settings',
  AppCapabilities.Settings,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/**
 * Module maker contributing skill definitions. Gated by default on the assistant plugin's start
 * event — a skill belongs to the assistant feature regardless of which plugin contributes it
 * (skills register into a shared registry whose consumers are reactive); declare `activatesOn`
 * to override.
 */
export const skillDefinition: Maker<typeof AppCapabilities.SkillDefinition> = Capability$.moduleMaker(
  'SkillDefinition',
  AppCapabilities.SkillDefinition,
  { activatesOn: AppActivationEvents.AssistantStart, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/**
 * Module maker contributing the MCP servers a plugin ships. Gated, like skill definitions, on the
 * assistant plugin's start: the servers exist for its chats.
 */
export const mcpServer: Maker<typeof AppCapabilities.McpServer> = Capability$.moduleMaker(
  'McpServer',
  AppCapabilities.McpServer,
  { activatesOn: AppActivationEvents.AssistantStart, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/**
 * Module maker contributing operation handlers. Handler sets register eagerly by default: a
 * keyed set is a definition→loader map with a thin closure (definitions carry no
 * implementations), so the operation registry is complete at boot while each handler's BODY
 * still loads per invocation. The deferral axis is the operation, not the module.
 * A feature plugin whose operations cannot be invoked before the app is interactive declares
 * `activatesOn: ActivationEvents.Idle` to register in that wave instead of on the startup pass;
 * the boot path (deck, layout, space, client) invokes operations during startup and stays eager.
 *
 * Stated explicitly rather than inherited: omitting `activatesOn` now normalizes to Idle, which
 * would leave the registry incomplete for exactly those boot-path invocations.
 */
export const operationHandler: Maker<typeof Capabilities.OperationHandler> = Capability$.moduleMaker(
  'OperationHandler',
  Capabilities.OperationHandler,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/**
 * Module maker contributing a {@link Capabilities.DurableOperation}. Only EDGE hosts a contributed process, so the
 * module loads in `workerd` alone.
 */
export const durableOperation: Maker<typeof Capabilities.DurableOperation> = Capability$.moduleMaker(
  'DurableOperation',
  Capabilities.DurableOperation,
  { activatesOn: ActivationEvents.Startup, environments: ['workerd'] },
);

/**
 * Module maker contributing a {@link Capabilities.ServiceProvider}.
 *
 * The process manager builds its service stack from the providers present at boot and adds any
 * contributed later (e.g. by a plugin enabled post-boot) to the live stack, extending it without
 * rebuilding the services already running. Contributors are still gated on the startup pass so
 * that services operations need during boot are in place before the first one is invoked.
 */
export const serviceProvider: Maker<typeof Capabilities.ServiceProvider> = Capability$.moduleMaker(
  'ServiceProvider',
  Capabilities.ServiceProvider,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/**
 * Module maker contributing a {@link Capabilities.ServiceRegistry}: a searchable catalog of services, such as an
 * API marketplace. Gated on the startup pass like service providers, so a search during boot finds it.
 */
export const serviceRegistry: Maker<typeof Capabilities.ServiceRegistry> = Capability$.moduleMaker(
  'ServiceRegistry',
  Capabilities.ServiceRegistry,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/**
 * Module maker contributing a {@link Capabilities.MachineProvider}: a source of machines (the host,
 * sandboxes) for the process manager's `MachineService`.
 */
export const machineProvider: Maker<typeof Capabilities.MachineProvider> = Capability$.moduleMaker(
  'MachineProvider',
  Capabilities.MachineProvider,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/** Module maker contributing undo operation mappings. */
export const undoMappings: Maker<typeof Capabilities.UndoMapping> = Capability$.moduleMaker(
  'UndoMappings',
  Capabilities.UndoMapping,
  { environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/** Module maker contributing observability event mappings. */
export const observabilityMappings: Maker<typeof AppCapabilities.ObservabilityMapping> = Capability$.moduleMaker(
  'ObservabilityMappings',
  AppCapabilities.ObservabilityMapping,
);

/** Module maker contributing a React context. */
export const reactContext: Maker<typeof Capabilities.ReactContext> = Capability$.moduleMaker(
  'ReactContext',
  Capabilities.ReactContext,
  // A context provider has to wrap the tree on the FIRST render, and shell components read what it
  // provides through the strict `useCapability` hooks — arriving in the idle wave trips the
  // missing-capability invariant rather than merely rendering late.
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'tauri'] },
);

/** Module maker contributing a React root. */
export const reactRoot: Maker<typeof Capabilities.ReactRoot> = Capability$.moduleMaker(
  'ReactRoot',
  Capabilities.ReactRoot,
  // Same reason as `reactContext` — a root that mounts at idle is a blank shell until it does.
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'tauri'] },
);

/**
 * Module maker contributing a {@link AppCapabilities.DefaultParent} rule. On the startup pass: an
 * operation handler asks for rules mid-create, which has no demand event to gate on.
 */
export const defaultParent: Maker<typeof AppCapabilities.DefaultParent> = Capability$.moduleMaker(
  'DefaultParent',
  AppCapabilities.DefaultParent,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/**
 * Module maker contributing navigation target resolvers. On the startup pass: URL restore runs as
 * part of boot, so a resolver that registers at idle is absent exactly when the deep link it
 * resolves is being handled — the shape behind the earlier not-found-redirect-on-load race.
 */
export const navigationResolver: Maker<typeof AppCapabilities.NavigationTargetResolver> = Capability$.moduleMaker(
  'NavigationResolver',
  AppCapabilities.NavigationTargetResolver,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/** Module maker contributing a link action. On the startup pass, since the boot-time URL restore runs it. */
export const linkAction: Maker<typeof AppCapabilities.LinkAction> = Capability$.moduleMaker(
  'LinkAction',
  AppCapabilities.LinkAction,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'tauri'] },
);

/** Module maker contributing a navigation handler. On the startup pass for the same reason as
 * {@link navigationResolver} — the boot-time URL restore is what invokes it. */
export const navigationHandler: Maker<typeof AppCapabilities.NavigationHandler> = Capability$.moduleMaker(
  'NavigationHandler',
  AppCapabilities.NavigationHandler,
  { activatesOn: ActivationEvents.Startup, environments: ['browser', 'tauri'] },
);

/**
 * Reports, when a role-gated module loads, any role its surfaces bind but do not declare: a request
 * for only that role never loads the module, so the surface silently renders nothing wherever no
 * declared role was requested first.
 */
const withDeclaredRolesCheck = <
  Props,
  Requires extends readonly Capability$.AnyTag[],
  Provides extends readonly Capability$.AnyTag[],
>(
  loader: Capability$.LoadModule<Props, Requires, Provides>,
  roles: readonly string[],
): Capability$.LoadModule<Props, Requires, Provides> =>
  Capability$.wrapLoader(() => loader().then((module) => SurfaceAdapter.default(module, { roles })), loader, {
    module: '@dxos/app-toolkit/SurfaceAdapter',
    args: { roles },
  });

const surfaceMaker: Maker<typeof Capabilities.ReactSurface> = Capability$.moduleMaker(
  'ReactSurface',
  Capabilities.ReactSurface,
);

/**
 * Module maker contributing React surfaces. Declaring `roles` (the role tokens the module's
 * surfaces bind, e.g. `AppSurface.Article` or a plugin's `<Plugin>Surface` tokens) gates the module
 * on those roles' demand events
 * ({@link ActivationEvents.SurfacesRequested}) — it loads when a `Surface` for one of its roles
 * first renders instead of at startup. Modules without declared roles stay eager; an explicit
 * `activatesOn` wins over the derived gate.
 */
export const surface = <
  Props = void,
  Options = Props,
  const Requires extends readonly Capability$.AnyTag[] = readonly [],
  const Extra extends readonly Capability$.AnyTag[] = readonly [],
>(
  loader: Capability$.LoadModule<Props, Requires, readonly [typeof Capabilities.ReactSurface, ...Extra]>,
  options?: Capability$.MakerOptions<Requires, Extra, Props, Options> & { roles?: readonly Role.Role<any>[] },
): Capability$.Module<Options> => {
  const { roles: tokens, ...rest } = options ?? {};
  const roles = tokens?.map((token) => token.role);
  return surfaceMaker(roles?.length ? withDeclaredRolesCheck(loader, roles) : loader, {
    ...rest,
    environments: rest.environments ?? ['browser', 'tauri'],
    activatesOn:
      rest.activatesOn ??
      (roles?.length
        ? ActivationEvent.oneOf(...roles.map((role) => ActivationEvents.SurfacesRequested(role)))
        : undefined),
  });
};

/** Module maker contributing a comment configuration. */
export const commentConfig: Maker<typeof AppCapabilities.CommentConfig> = Capability$.moduleMaker(
  'CommentConfig',
  AppCapabilities.CommentConfig,
  { environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/** Module maker contributing a locator, which reveals anchors in a type's views. */
export const locator: Maker<typeof AppCapabilities.Locator> = Capability$.moduleMaker(
  'Locator',
  AppCapabilities.Locator,
  // Browser-only: revealing scrolls and focuses a rendered view.
  { environments: ['browser', 'tauri'] },
);

/** Module maker contributing an object exporter (print / save). */
export const exporter: Maker<typeof AppCapabilities.Exporter> = Capability$.moduleMaker(
  'Exporter',
  AppCapabilities.Exporter,
  // Browser-only: printing and saving go through the DOM.
  { environments: ['browser', 'tauri'] },
);

/** Module maker contributing a text content extractor. */
export const textContent: Maker<typeof AppCapabilities.TextContent> = Capability$.moduleMaker(
  'TextContent',
  AppCapabilities.TextContent,
  { environments: ['browser', 'node', 'tauri', 'workerd'] },
);

/** Module maker contributing an anchor sort comparator. */
export const anchorSort: Maker<typeof AppCapabilities.AnchorSort> = Capability$.moduleMaker(
  'AnchorSort',
  AppCapabilities.AnchorSort,
  // Browser-only: a sort comparator is registered into the app graph, which no headless host builds.
  { environments: ['browser', 'tauri'] },
);

//
// Inline module makers (value-based bodies).
//

/** Module contributing translations. */
export const translations = (
  resources:
    | Translations.Resource
    | Translations.Resource[]
    | (() => Promise<{ translations: Translations.Resource | Translations.Resource[] }>),
  options?: { name?: string; environments?: readonly Capability$.Environment[] },
) => {
  const spec = {
    provides: [AppCapabilities.Translations],
    environments: options?.environments ?? ['browser', 'node', 'tauri', 'workerd'],
  } as const;
  // The loader form keeps the strings in their own chunk, out of the plugin definition's closure.
  if (typeof resources === 'function') {
    const loader = resources;
    return Capability$.lazyModule<readonly [typeof AppCapabilities.Translations]>(
      options?.name ?? 'translations',
      spec,
      Capability$.wrapLoader(() => loader().then(TranslationsAdapter.default), loader, {
        module: '@dxos/app-toolkit/TranslationsAdapter',
      }),
    );
  }
  const value: Translations.Resource[] = Array.isArray(resources) ? resources : [resources];
  return Capability$.inlineModule(options?.name ?? 'translations', spec, () =>
    Effect.succeed([Capability$.contribute(AppCapabilities.Translations, value)]),
  );
};

/**
 * Module contributing schemas. Prefer the loader form — schema objects ride whatever barrels
 * declare them, so an inline list drags those barrels into the plugin definition's static
 * closure (the boot evaluation floor); a loader keeps them in the module body chunk.
 */
export const schema = (
  types: ReadonlyArray<Type.AnyEntity> | (() => Promise<{ default: ReadonlyArray<Type.AnyEntity> }>),
  options?: { name?: string; environments?: readonly Capability$.Environment[] },
) => {
  const spec = {
    provides: [AppCapabilities.Schema],
    environments: options?.environments ?? ['browser', 'node', 'tauri', 'workerd'],
  } as const;
  if (typeof types === 'function') {
    const loader = types;
    return Capability$.lazyModule<readonly [typeof AppCapabilities.Schema]>(
      options?.name ?? 'schema',
      spec,
      Capability$.wrapLoader(() => loader().then(SchemaAdapter.default), loader, {
        module: '@dxos/app-toolkit/SchemaAdapter',
      }),
    );
  }
  return Capability$.inlineModule(options?.name ?? 'schema', spec, () =>
    Effect.succeed([Capability$.contribute(AppCapabilities.Schema, types)]),
  );
};

/** Module contributing guided tours. */
export const tour = (
  tours: AppCapabilities.Tour | ReadonlyArray<AppCapabilities.Tour>,
  options?: { name?: string; environments?: readonly Capability$.Environment[] },
) => {
  const values: ReadonlyArray<AppCapabilities.Tour> = Array.isArray(tours) ? tours : [tours];
  return Capability$.inlineModule(
    options?.name ?? 'tour',
    { provides: [AppCapabilities.Tour], environments: options?.environments ?? ['browser', 'tauri'] },
    () => Effect.succeed([Capability$.contributeAll(AppCapabilities.Tour, values)]),
  );
};

/** Module contributing steps into other plugins' tours. */
export const tourFragment = (
  fragments: AppCapabilities.TourFragment | ReadonlyArray<AppCapabilities.TourFragment>,
  options?: { name?: string; environments?: readonly Capability$.Environment[] },
) => {
  const values: ReadonlyArray<AppCapabilities.TourFragment> = Array.isArray(fragments) ? fragments : [fragments];
  return Capability$.inlineModule(
    options?.name ?? 'tour-fragment',
    { provides: [AppCapabilities.TourFragment], environments: options?.environments ?? ['browser', 'tauri'] },
    () => Effect.succeed([Capability$.contributeAll(AppCapabilities.TourFragment, values)]),
  );
};

/** A {@link AppCapabilities.PluginAsset} whose text is loaded by the module rather than imported with it. */
export type PluginAssetSource = Omit<AppCapabilities.PluginAsset, 'content'> & {
  /** Typically `() => import('../../PLUGIN.mdl?raw')`. */
  content: () => Promise<{ default: string }>;
};

/**
 * Module contributing a static plugin asset (typically the bundled `PLUGIN.mdl` spec).
 *
 * Gated on {@link ActivationEvents.PluginAssetsRequested}, since nothing reads a spec at boot, and
 * loader-only so the text stays in its own chunk rather than the plugin definition's closure.
 */
export const pluginAsset = (
  { content, ...asset }: PluginAssetSource,
  options?: { name?: string; environments?: readonly Capability$.Environment[] },
) =>
  Capability$.lazyModule<readonly [typeof AppCapabilities.PluginAsset]>(
    options?.name ?? 'plugin-asset',
    {
      activatesOn: ActivationEvents.PluginAssetsRequested,
      provides: [AppCapabilities.PluginAsset],
      environments: options?.environments ?? ['browser', 'tauri'],
    },
    Capability$.wrapLoader(() => content().then((loaded) => PluginAssetAdapter.default(loaded, asset)), content, {
      module: '@dxos/app-toolkit/PluginAssetAdapter',
      args: asset,
    }),
  );

/**
 * Module contributing CLI commands.
 *
 * Gated on demand rather than startup: the `dx` binary fires the event as part of its boot, so the
 * commands are there by the time it reads them, while a browser host — the devtools terminal —
 * pays for a plugin's command graph only once someone opens a terminal. Contributing at startup
 * instead would drag every command-bearing plugin onto the app's critical path to serve a panel
 * most sessions never open.
 *
 * Prefer the loader form. Demand-gating the module defers only its activation, not its code: an
 * inline list is a static import in the plugin definition, so `@effect/cli` and every handler's
 * service graph land in the definition's closure and are paid at boot by every session. A loader
 * keeps them in the module body chunk, which is what makes the gating worth anything.
 */
/**
 * Module contributing space templates.
 *
 * Loader-only, so the content a template writes stays in its own chunk rather than the plugin
 * definition's closure.
 */
export const spaceTemplates = (
  loader: () => Promise<{ default: ReadonlyArray<AppCapabilities.SpaceTemplate> }>,
  options?: { name?: string; environments?: readonly Capability$.Environment[] },
) =>
  Capability$.lazyModule<readonly [typeof AppCapabilities.SpaceTemplate]>(
    options?.name ?? 'SpaceTemplates',
    {
      activatesOn: ActivationEvents.SpaceTemplatesRequested,
      provides: [AppCapabilities.SpaceTemplate],
      environments: options?.environments ?? ['browser', 'tauri'],
    },
    Capability$.wrapLoader(() => loader().then(SpaceTemplatesAdapter.default), loader, {
      module: '@dxos/app-toolkit/SpaceTemplatesAdapter',
    }),
  );

export const commands = (
  values: ReadonlyArray<Capabilities.AnyCommand> | (() => Promise<{ default: ReadonlyArray<Capabilities.AnyCommand> }>),
  options?: { name?: string; environments?: readonly Capability$.Environment[] },
) => {
  const spec = {
    activatesOn: ActivationEvents.CommandsRequested,
    provides: [Capabilities.Command],
    environments: options?.environments ?? ['browser', 'node', 'tauri', 'workerd'],
  } as const;
  if (typeof values === 'function') {
    const loader = values;
    return Capability$.lazyModule<readonly [typeof Capabilities.Command]>(
      options?.name ?? 'cli-commands',
      spec,
      Capability$.wrapLoader(() => loader().then(CommandsAdapter.default), loader, {
        module: '@dxos/app-toolkit/CommandsAdapter',
      }),
    );
  }

  return Capability$.inlineModule(options?.name ?? 'cli-commands', spec, () =>
    Effect.succeed([Capability$.contributeAll(Capabilities.Command, values)]),
  );
};
