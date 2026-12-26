//
// Copyright 2024 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import { Provider } from '@dxos/ai';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { DXN } from '@dxos/keys';
import { ChatView } from '@dxos/react-ui-assistant/types';

// A provider id is an open DXN (third-party providers define their own), validated as a DXN rather
// than restricted to a closed literal union. The known providers come from the @dxos/ai registry.
export const ModelProvider = DXN.Schema;
export type ModelProvider = DXN.DXN;
export const ModelProviders: readonly DXN.DXN[] = Provider.all.map((provider) => provider.id);

// The view type is the thread's own concern (`@dxos/react-ui-assistant`); only the literal values
// survive here, for the settings UI.
export const ChatViews = SchemaEx.getLiteralValues(ChatView);

export const ModelDefaults = Schema.Struct({
  edge: Schema.optional(
    Schema.String.annotate({
      title: 'Remote language model',
      description: 'Choose the remote language model used for AI requests.',
    }),
  ),
  // `built-in` (bundled sidecar) and `ollama` (external) share the `ollama` model source, so they
  // share this single default key.
  ollama: Schema.optional(
    Schema.String.annotate({
      title: 'Local language model',
      description: 'Choose the locally hosted model used for AI requests.',
    }),
  ),
  lmstudio: Schema.optional(
    Schema.String.annotate({
      title: 'LM Studio language model',
      description: 'Choose the locally hosted LM Studio model for AI requests.',
    }),
  ),
}).mapFields(Struct.map(Schema.mutableKey));
export type ModelDefaults = Schema.Schema.Type<typeof ModelDefaults>;

export const Settings = Schema.Struct({
  customPrompts: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Use custom prompts',
      description: 'Allow the assistant to use custom prompts defined in your spaces.',
    }),
  ),
  chatView: Schema.optional(
    ChatView.annotate({
      title: 'Chat view',
      description:
        'Controls which message blocks are shown in the chat: normal hides reasoning, thinking shows reasoning, verbose opens every block and shows what each block and turn took and whether it ran locally or on EDGE, debug shows raw blocks, summary shows only conversational text.',
    }),
  ),
  showTokens: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Show token counts',
      description: 'Show the estimated number of tokens each block of the chat consumes, beside the block.',
    }),
  ),
  modelProvider: Schema.optional(
    ModelProvider.annotate({
      title: 'LLM provider',
      description: 'Select which language model service to use for AI responses.',
    }),
  ),
  modelDefaults: Schema.optional(ModelDefaults.annotate({ title: 'Model defaults' })),
  codeMode: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Code mode (experimental)',
      description:
        'Run agent turns in code mode: the model writes code against the workspace instead of calling a tool per action. The code runs off the page but can read your workspace data, make network requests, and access browser storage for this origin, so enable it only for trusted content. Applies to agents started after the change.',
    }),
  ),
  parallelThreads: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Parallel threads (experimental)',
      description:
        'A prompt sent while the agent is working starts a new thread that runs in parallel instead of waiting. Each thread sees what the others have done so far, and finished threads join the conversation. Applies to agents started after the change.',
    }),
  ),
  parallelThreadLimit: Schema.optional(
    Schema.Number.annotate({
      title: 'Parallel thread limit',
      description: 'How many parallel threads run at once; further prompts wait their turn. Defaults to 3.',
    }),
  ),
  parallelThreadAgents: Schema.optional(
    Schema.mutable(Schema.Array(Schema.String)).annotate({
      title: 'Agents sharing parallel threads',
      description:
        'Other installed agents (by id, e.g. claude-code) that work in the same chat: a prompt starting with @<id> runs on that agent in its own thread. Requires parallel threads.',
    }),
  ),
  steps: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Steps (experimental)',
      description:
        'The agent breaks its work in each chat into steps, shown with its tasks above the prompt, and keeps working while one is to do or in progress. Applies to agents started after the change.',
    }),
  ),
  supervisor: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Supervisor (experimental)',
      description:
        'Each prompt first reaches a planning turn that can only change steps; the work then runs against the steps. Turns steps on. Applies to agents started after the change.',
    }),
  ),
  defaultAgent: Schema.optional(
    Schema.String.annotate({
      title: 'Default agent',
      description:
        'Agent that "Default agent" in a task\'s assignee picker hands the task to, by id: composer, or another installed agent such as claude-code. Falls back to Composer where that agent is unavailable.',
    }),
  ),
  reportStruggles: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Report agent struggles',
      description:
        'After each agent turn, a small model reviews the conversation. If the agent struggled because of its instructions or tools, the conversation (including content from your space) is sent to the DXOS team to improve Composer. Requires telemetry to be enabled.',
    }),
  ),
  tracePanelDebug: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Trace panel debug',
      description: 'Show the raw span tree as JSON in the trace panel instead of the commit graph.',
    }),
  ),
  traceProcessEnvironments: Schema.optional(
    Schema.mutable(Schema.Array(Schema.String)).annotate({
      title: 'Trace panel process environments',
      description:
        'Process environments (app, space, conversation) shown in the trace panel. Unset uses the default selection, which hides app-level chatter.',
    }),
  ),
}).mapFields(Struct.map(Schema.mutableKey));
export interface Settings extends Schema.Schema.Type<typeof Settings> {}
