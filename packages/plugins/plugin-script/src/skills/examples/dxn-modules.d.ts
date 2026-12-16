//
// Copyright 2026 DXOS.org
//

// The `dxn:` imports the example scripts make, typed by the fields they read; the script runtime resolves each from
// the space or the app's registry.

declare module 'dxn:org.dxos.type.mailbox' {
  import type { Feed, Ref, Type } from '@dxos/echo';
  const Mailbox: Type.Obj<{
    readonly name?: string;
    readonly feed: Ref.Ref<Feed.Feed>;
    readonly annotations?: Ref.Ref<Feed.Feed>;
  }>;
  export default Mailbox;
}

declare module 'dxn:org.dxos.type.sheet' {
  import type { Type } from '@dxos/echo';
  const Sheet: Type.Obj<{ readonly name?: string }>;
  export default Sheet;
}

declare module 'dxn:org.dxos.type.kanban' {
  import type { Type } from '@dxos/echo';
  import type { InboxStage } from '@dxos/pipeline-email';
  const Kanban: Type.Obj<InboxStage.FunnelBoard & { readonly name?: string }>;
  export default Kanban;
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

declare module 'dxn:org.dxos.operation.sheet.getRange' {
  import type * as Operation from '@dxos/compute/Operation';
  import type { Obj, Ref } from '@dxos/echo';
  const GetRange: Operation.Definition<
    { readonly sheet: Ref.Ref<Obj.Unknown>; readonly range?: string },
    { readonly values: ReadonlyArray<ReadonlyArray<unknown>>; readonly range: string }
  >;
  export default GetRange;
}

declare module 'dxn:org.dxos.operation.inbox.draftEmail' {
  import type * as Operation from '@dxos/compute/Operation';
  import type { Obj, Ref } from '@dxos/echo';
  const DraftEmail: Operation.Definition<
    {
      readonly mailbox: Ref.Ref<Obj.Unknown>;
      readonly replyTo?: Ref.Ref<Obj.Unknown>;
      readonly to: string;
      readonly subject: string;
      readonly body: string;
    },
    { readonly newMessageDXN: string }
  >;
  export default DraftEmail;
}

declare module 'dxn:org.dxos.operation.crm.researchOrganization' {
  import type * as Operation from '@dxos/compute/Operation';
  import type { Obj, Ref } from '@dxos/echo';
  const ResearchOrganization: Operation.Definition<
    { readonly subject: Ref.Ref<Obj.Unknown>; readonly sections?: ReadonlyArray<{ heading: string; body: string }> },
    { readonly profile: Ref.Ref<Obj.Unknown>; readonly created: boolean }
  >;
  export default ResearchOrganization;
}

declare module 'dxn:org.dxos.operation.inbox.addSummary' {
  import type * as Operation from '@dxos/compute/Operation';
  import type { Obj, Ref } from '@dxos/echo';
  const AddSummary: Operation.Definition<
    { readonly mailbox: Ref.Ref<Obj.Unknown>; readonly message: string; readonly text: string },
    { readonly added: boolean }
  >;
  export default AddSummary;
}
