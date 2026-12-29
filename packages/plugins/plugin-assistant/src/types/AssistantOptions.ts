//
// Copyright 2024 DXOS.org
//

import type * as Tool from 'effect/ai/Tool';

import type { AiService } from '@dxos/ai';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import { type MakeTurnProducer } from '@dxos/assistant';

/** What a code-mode request sends that its conversation does not show, for the chat's context window readout. */
export type CodeModeRequest = {
  /** The tools code mode itself offers the model, beside the harness's. */
  readonly tools: readonly Tool.Any[];
  /** Characters of enabled skills' instructions the system prompt states; the other skills are only named. */
  readonly instructionsBudget: number;
};

export interface AssistantPluginOptions {
  aiServiceMiddleware?: (aiService: AiService.Service) => AiService.Service;

  /**
   * Whether creation is offered for the unfinished types (`Agent`, `Sequence`) — default true, off in
   * the curated set, which must not advertise a type it cannot yet do anything useful with.
   */
  experimentalTypes?: boolean;

  /**
   * Builds the turn engine used when the user sets `Settings.codeMode`; injected by the host
   * because the code-mode package is not published. Handed the app's capabilities so the host can
   * reach what its sandbox needs (e.g. the client's services). Without it the setting has no effect.
   */
  codeModeTurnProducer?: (capabilities: CapabilityManager.CapabilityManager) => MakeTurnProducer;

  /** Describes the requests of {@link codeModeTurnProducer}; loaded only when a chat shows its context window. */
  codeModeRequest?: () => Promise<CodeModeRequest>;
}
