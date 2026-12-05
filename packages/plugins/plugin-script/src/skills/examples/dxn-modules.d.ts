//
// Copyright 2026 DXOS.org
//

// The `dxn:` imports the example scripts make, typed by the fields they read; the script runtime resolves each from
// the space or the app's registry.

declare module 'dxn:org.dxos.type.mailbox' {
  import type { Feed, Ref, Type } from '@dxos/echo';
  const Mailbox: Type.Obj<{ readonly feed: Ref.Ref<Feed.Feed> }>;
  export default Mailbox;
}

declare module 'dxn:org.dxos.type.sheet' {
  import type { Type } from '@dxos/echo';
  const Sheet: Type.Obj<{ readonly name?: string }>;
  export default Sheet;
}

declare module 'dxn:org.dxos.type.message' {
  import type { Type } from '@dxos/echo';
  import type { Message } from '@dxos/types';
  const MessageType: Type.Obj<Message.Message>;
  export default MessageType;
}

declare module 'dxn:org.dxos.operation.sheet.setRange' {
  import type * as Operation from '@dxos/compute/Operation';
  const SetRange: Operation.Definition.Any;
  export default SetRange;
}
