//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

// Relative rather than `#components`: the package's other components are its own.
export {
  InboxStack,
  type InboxStackAction,
  type InboxStackProps,
  type InboxStackStatus,
  type MessageGroup,
} from './components/InboxStack/index.ts';
export { ConversationStack, type MessageOptions, keyOf } from './components/ConversationStack/index.ts';
