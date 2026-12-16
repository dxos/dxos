//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

export { CallManager, type GlobalState } from './calls/call-manager.ts';
export {
  type SimulatedAvatar,
  type SimulatedAvatarRenderer,
  type SimulatedParticipantHandle,
  type SimulatedParticipantProps,
  type SimulatedUtterance,
} from './calls/call-simulation.ts';
export { type AgentExpectation, type AgentTransition, type CallState } from './calls/types.ts';
