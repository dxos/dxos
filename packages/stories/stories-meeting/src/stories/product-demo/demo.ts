//
// Copyright 2026 DXOS.org
//

import { type Decorator } from '@storybook/react-vite';
import type * as Effect from 'effect/Effect';
import { createElement } from 'react';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Capability from '@dxos/app-framework/Capability';
import type * as Plugin from '@dxos/app-framework/Plugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import type * as Agent from '@dxos/compute/Agent';
import { type Database } from '@dxos/echo';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as DocumentPlugin from '@dxos/plugin-document/DocumentPlugin';
import type * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as MeetingPlugin from '@dxos/plugin-meeting/MeetingPlugin';
import * as PreviewPlugin from '@dxos/plugin-preview/PreviewPlugin';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';
import { Config } from '@dxos/react-client';

import { type DemoCall } from './call.ts';
import { type KaiJob, type World, makeKai } from './kai.ts';
import { type RealCallOptions } from './real-call.ts';
import { LOCAL_USER, type Script } from './script.ts';
import { scriptedCallsProvider } from './simulated-call.ts';

//
// What is faked in a demo story, and where. A fake is only ever another implementation of the same contract at one of
// the boundaries named here, chosen by one option, so a story runs the same over the fake and the real thing:
//
// - Call (`DemoCall`, `call.ts`): `simulated` plays plugin-calls' simulated participants and serves the scripted
//   lines as the `CallsService` transcript; `real` is a RealtimeKit call you can be in
//   alone, which each speaker joins as a guest on Play.
// - Model (the AI service): `scripted` puts `ScriptedLanguageModel` behind the assistant plugin; `real` leaves the
//   plugin's own model.
// - Services (`Boundary`, e.g. web search): another provider of that service's own contract, contributed by the story.
//
// The seeded space is data (a `SpaceTemplate`), not a fake. Everything else is real: the participant process, the
// hand-off to the agent session, its tools and operations, routines, surfaces, and every ECHO write.
//

/** Which implementation of the call a story runs over. */
export type CallKind = 'simulated' | 'real';

/** Which model answers for Kai. */
export type ModelKind = 'scripted' | 'real';

/** The options every demo story takes as its args: one per boundary that has a fake. */
export type DemoArgs = { call: CallKind; model: ModelKind };

export const DEFAULT_ARGS: DemoArgs = { call: 'simulated', model: 'scripted' };

/** Storybook controls for {@link DemoArgs}. */
export const demoArgTypes = {
  call: { control: 'inline-radio', options: ['simulated', 'real'] },
  model: { control: 'inline-radio', options: ['scripted', 'real'] },
} as const;

/** A boundary of a story and what stands behind it, as the story's legend shows it. */
export type Boundary = {
  /** The boundary's name: `Call`, `Model`, or the external service. */
  readonly name: string;
  /** The implementation in use, e.g. `simulated`. */
  readonly kind: string;
  /** Whether that implementation is a fake. */
  readonly fake: boolean;
  /** What the legend says in place of `kind`, when `kind` alone does not say what is simulated. */
  readonly label?: string;
};

/** A scripted answer to one kind of model request; nothing for a request that is not of its kind. */
export type ScriptedResponder = (
  request: ScriptedLanguageModel.ScriptedRequest,
) => ScriptedLanguageModel.ScriptedTurn | undefined;

export type DemoDefinition = {
  /** Names the story's tracks directory, `/product-demo/<name>/`; the product demo's own are at its root. */
  readonly name?: string;
  /** The call's lines, and Kai's replies. */
  readonly script: Script;
  /** Kai's scripted work, which the `scripted` model plays; a `real` model is given none of it. */
  readonly jobs: readonly KaiJob[];
  /**
   * The `scripted` model's answers to requests that are not Kai's (a routine's own model call), tried in order before
   * Kai; one that returns nothing passes the request on.
   */
  readonly responders?: readonly ScriptedResponder[];
  /** Registry keys of the skills bound to the meeting's session beside the meeting skill, real under either model. */
  readonly skills: readonly string[];
  /** The seeded space: its template's id, and the template, which must hold the meeting the call is for. */
  readonly templateId: string;
  readonly template: () => AppCapabilities.SpaceTemplate;
  /** The name of the meeting the call is for; `MEETING_NAME` unless the story's template names its own. */
  readonly meetingName?: string;
  /**
   * The session lines that name Kai are handed to, when it is not the meeting's own: a space that holds an agent
   * routes them to that agent's session for the meeting, and the story's skills must be bound there.
   */
  readonly session?: (meeting: Meeting.Meeting) => Effect.Effect<Agent.Session, unknown, Database.Service>;
  /** The plugins behind what the story's work makes and shows, added to the harness's own. */
  readonly plugins?: () => Plugin.Plugin[];
  /** Further capabilities, e.g. the fake provider of an external service. */
  readonly capabilities?: (args: DemoArgs) => Capability.AnyContribution[];
  /** The story's external services, for the legend. */
  readonly services?: (args: DemoArgs) => readonly Boundary[];
  /** The client's config in place of the harness's, e.g. for a story that reaches an EDGE of its own. */
  readonly config?: (args: DemoArgs) => Config | undefined;
  /** Whether the seeded space replicates to EDGE, where a story has EDGE work in it. */
  readonly edgeReplication?: () => boolean;
  /** A call of the story's own, in place of the simulated and the real one the `call` option chooses between. */
  readonly makeCall?: (options: RealCallOptions) => DemoCall;
  /** The story is about its speakers: a missing track shows as a failed speaker, not as a silent call. */
  readonly requireTracks?: boolean;
};

/** A definition and the world its scripted model reads the space from, filled in once the space is seeded. */
export type Demo = DemoDefinition & { readonly world: World };

export const defineDemo = (definition: DemoDefinition): Demo => ({ ...definition, world: {} });

/** Where Kai's session runs: beside the participant process, which every demo's call starts in the page. */
const kaiBoundary = (demo: Demo, { model }: DemoArgs): Boundary => ({
  name: 'Kai',
  kind: 'local',
  fake: false,
  // The scripted model has nothing to say in a story that gives it no jobs.
  label: model === 'scripted' && demo.jobs.length === 0 ? 'in this tab, not asked here' : 'in this tab',
});

/** What stands behind each boundary of `demo` under `args`. */
export const demoBoundaries = (demo: Demo, args: DemoArgs): readonly Boundary[] => [
  args.call === 'simulated'
    ? { name: 'Call', kind: args.call, fake: true, label: 'simulated participants' }
    : { name: 'Call', kind: args.call, fake: false },
  { name: 'Model', kind: args.model, fake: args.model === 'scripted' },
  kaiBoundary(demo, args),
  ...(demo.services?.(args) ?? []),
];

// The call manager refuses to start without an EDGE url; `.invalid` never resolves, so the simulated call dials nothing.
const OFFLINE = new Config({ runtime: { services: { edge: { url: 'https://edge.invalid/' } } } });

/** The EDGE a story reaches when a boundary is real. */
export const EDGE_URL = 'https://preview.dxos.network/';

// The EDGE features Composer sets.
const ONLINE = new Config({
  runtime: {
    client: { edgeFeatures: { signaling: true, subductionReplicator: true, feedReplicator: true } },
    services: { edge: { url: EDGE_URL } },
  },
});

/** Hub-service base URL, where an identity is bound to a test account. */
export const HUB_URL = new URL('hub/', EDGE_URL).href;

/** Whether a story reaches EDGE: for a real call's room, or a real model's inference. */
export const isOnline = ({ call, model }: DemoArgs): boolean => call === 'real' || model === 'real';

export const demoConfig = (args: DemoArgs): Config => (isOnline(args) ? ONLINE : OFFLINE);

/** The demo's capabilities: the seeded space's template, and the fakes that are service providers. */
export const demoCapabilities = (demo: Demo, args: DemoArgs): Capability.AnyContribution[] => [
  Capability.contribute(AppCapabilities.SpaceTemplate, demo.template()),
  // The simulated call's service boundary; a real call reads plugin-calls' own `CallsService`.
  ...(args.call === 'simulated' ? [scriptedCallsProvider] : []),
  ...(demo.capabilities?.(args) ?? []),
];

export const demoClientPlugin = (args: DemoArgs, demo?: Demo): Plugin.Plugin =>
  ClientPlugin.make({
    config: demo?.config?.(args) ?? demoConfig(args),
    onClientInitialized: ({ client }) => initializeIdentity(client, { displayName: LOCAL_USER }),
  });

/** The assistant, with the model boundary set: the scripted model as the AI service's middleware, or none. */
export const demoAssistantPlugin = (demo: Demo, args: DemoArgs): Plugin.Plugin => {
  const kai = makeKai(demo.world, demo.jobs);
  const scripted: ScriptedLanguageModel.ScriptedTurnGenerator = (request, index) => {
    for (const responder of demo.responders ?? []) {
      const turn = responder(request);
      if (turn) {
        return turn;
      }
    }
    return kai(request, index);
  };
  return AssistantPlugin.make(
    args.model === 'scripted'
      ? { aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(scripted) }
      : {},
  );
};

/**
 * The plugins of a narrow story: the meeting, its call and transcript, Kai's session, and the seeded routine, with no
 * deck or navtree. The story's own `plugins` add what its work makes and shows.
 */
export const demoPlugins = (demo: Demo, args: DemoArgs): Plugin.Plugin[] => [
  ...CorePlugins.make(),
  demoClientPlugin(args, demo),
  // The layout capability and its operations, which the deck provides in the app.
  StorybookPlugin.make({}),
  SpacePlugin.make({}),

  demoAssistantPlugin(demo, args),
  CallsPlugin.make(),
  DocumentPlugin.make(),
  // Where the demo itself listens, so Start transcription reuses that listener rather than adding one on EDGE.
  MeetingPlugin.make({ defaultProcessHost: 'local' }),
  PreviewPlugin.make(),
  RoutinePlugin.make(),
  // Runs the seeded routine's script in this page, as the app does when EDGE does not host it.
  ScriptPlugin.make(),
  TranscriptionPlugin.make(),

  ...(demo.plugins?.() ?? []),
];

type DecoratorHostProps = {
  decorator: Decorator;
  story: Parameters<Decorator>[0];
  context: Parameters<Decorator>[1];
};

const DecoratorHost = ({ decorator, story, context }: DecoratorHostProps) => decorator(story, context);

/**
 * Remounts everything under `decorator` when one of the story args named in `names` changes. `withPluginManager`
 * builds its plugins once per story, so without this a changed boundary arg leaves the previous model, call and
 * EDGE config running under a legend that says otherwise.
 */
export const remountOnArgs =
  (decorator: Decorator, names: readonly string[]): Decorator =>
  (story, context) =>
    createElement(DecoratorHost, {
      key: names.map((name) => String(context.args[name])).join(':'),
      decorator,
      story,
      context,
    });

/** The story args that choose a boundary's implementation, as {@link remountOnArgs} takes them. */
export const BOUNDARY_ARGS: readonly (keyof DemoArgs)[] = ['call', 'model'];

/** The decorators of a narrow story: a plugin manager with {@link demoPlugins} and {@link demoCapabilities}. */
export const demoDecorators = (demo: Demo): Decorator[] => [
  remountOnArgs(
    withPluginManager<DemoArgs>(({ args }) => ({
      capabilities: demoCapabilities(demo, args),
      plugins: demoPlugins(demo, args),
    })),
    BOUNDARY_ARGS,
  ),
];
