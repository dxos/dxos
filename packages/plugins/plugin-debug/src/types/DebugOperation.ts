//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Ref } from '@dxos/echo';
// Connection and Message are referenced in SendSampleMail's inferred type (via MailSend); importing them
// lets TypeScript name them in the emitted .d.ts.
// eslint-disable-next-line unused-imports/no-unused-imports
import { type Connection } from '@dxos/link';
import * as MarkdownOperation from '@dxos/plugin-document/MarkdownOperation';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as MailSend from '@dxos/plugin-inbox/MailSend';
// eslint-disable-next-line unused-imports/no-unused-imports
import { type Message } from '@dxos/types';

import { DebugNamespace } from '../namespace.ts';

/**
 * Fills the document with placeholder prose from the slash menu — the cheapest way to get a
 * realistic amount of text in front of a layout or scrolling bug.
 */
export const InsertLoremIpsum = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.insertLoremIpsum'),
    name: 'Lorem ipsum',
    description: 'Inserts a paragraph of placeholder text at the cursor.',
    icon: 'ph--text-align-left--regular',
  },
  input: MarkdownOperation.EditorCommandInput,
  output: Schema.Void,
  // The handler resolves the live EditorView from a capability, which is the only route from the
  // operation layer to the editor.
  services: [Capability.Service],
});

/**
 * Upper-cases the word or selection the editor's right-click menu was opened on; the reference contribution for
 * `MarkdownCapabilities.ContextMenuExtension`. It returns the replacement, so it works in either editor.
 */
export const Uppercase = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.convertToUppercase'),
    name: 'Uppercase',
    description: 'Returns the given word or selection in upper case.',
    icon: 'ph--text-aa--regular',
  },
  input: MarkdownOperation.EditorContextInput,
  output: MarkdownOperation.EditorContextOutput,
});

/**
 * Shows a page of the debug panel — a node under `root/debug`, which has no URL for
 * `LayoutOperation.Open` — opening the docked drawer when the panel is docked.
 */
export const OpenPage = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.openPage'),
    name: 'Open debug page',
    description: 'Selects a page of the debug panel by its qualified graph id and shows the panel.',
    icon: 'ph--terminal-window--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    nodeId: Schema.String.annotate({ description: 'Qualified graph id of the page, under `root/debug`.' }),
  }),
  output: Schema.Void,
});

const LayoutSummary = Schema.Struct({
  mode: Schema.String,
  sidebarOpen: Schema.Boolean,
  complementarySidebarOpen: Schema.Boolean,
  dialogOpen: Schema.Boolean,
  workspace: Schema.String,
  active: Schema.Array(Schema.String).annotate({
    description: 'Graph path ids of the open planks — the ids layout open/close operations accept.',
  }),
  inactive: Schema.Array(Schema.String),
  scrollIntoView: Schema.optional(Schema.String),
});

const SubjectSummary = Schema.Struct({
  id: Schema.optional(Schema.String),
  dxn: Schema.optional(Schema.String),
  typename: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String).annotate({
    description: 'The current text of a markdown document, so an edit can be judged without the editor.',
  }),
});

const ActionSummary = Schema.Struct({
  id: Schema.String,
  label: Schema.optional(Schema.String),
  icon: Schema.optional(Schema.String),
  disabled: Schema.optional(Schema.Boolean),
  operation: Schema.optional(Schema.String).annotate({
    description: 'Operation DXN embedded in the action id — invokable via the operation invoker.',
  }),
  group: Schema.optional(Schema.Boolean),
});

const CommentMessageSummary = Schema.Struct({
  id: Schema.String,
  sender: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
});

const CommentThreadSummary = Schema.Struct({
  id: Schema.String,
  anchorId: Schema.String.annotate({
    description: 'Id of the `AnchoredTo` relation that ties the thread to the subject.',
  }),
  anchor: Schema.optional(Schema.String),
  status: Schema.optional(Schema.String),
  messages: Schema.Array(CommentMessageSummary),
});

const PlankSummary = Schema.Struct({
  id: Schema.String,
  label: Schema.optional(Schema.String),
  type: Schema.optional(Schema.String),
  subject: Schema.optional(SubjectSummary),
  actions: Schema.Array(ActionSummary),
  comments: Schema.optional(Schema.Array(CommentThreadSummary)).annotate({
    description: "Comment threads anchored to the plank's subject, when it is a database object.",
  }),
});

const SurfaceSummary = Schema.Struct({
  id: Schema.optional(Schema.String),
  role: Schema.optional(Schema.String),
  component: Schema.optional(Schema.String),
});

const SpaceSummary = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.String),
  state: Schema.String.annotate({ description: 'The `SpaceState` name, e.g. `SPACE_READY`.' }),
  default: Schema.optional(Schema.Boolean),
});

const ToastSummary = Schema.Struct({
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  actions: Schema.Array(Schema.String).annotate({ description: "Labels of the toast's buttons." }),
});

const ErrorSummary = Schema.Struct({
  timestamp: Schema.Number,
  message: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  file: Schema.optional(Schema.String),
});

/**
 * One JSON document describing the live UI state — layout, attention, open planks with their
 * subjects and reachable actions, mounted surfaces, and plugin counts — so an agent can infer what
 * the user sees and what it can do without screenshots. See app-framework/docs/INTROSPECTION.md.
 */
export const Snapshot = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.snapshot'),
    name: 'UI Snapshot',
    description:
      'Returns a JSON snapshot of the live UI state: layout (mode, sidebars, open planks), attended ' +
      'items, each open plank with its subject object and the actions the UI offers for it (with ' +
      'their operation keys) and the comment threads on it, the mounted surfaces, the spaces, the visible toasts, the errors ' +
      'logged since `since` (a timestamp; default: the last minute), and plugin counts. Read-only.',
    icon: 'ph--camera--regular',
  },
  services: [Capability.Service, Plugin.Service],
  input: Schema.Struct({
    since: Schema.optional(Schema.Number).annotate({
      description: 'Only errors logged at or after this unix timestamp (ms) are reported.',
    }),
  }),
  output: Schema.Struct({
    layout: Schema.optional(LayoutSummary),
    attention: Schema.Array(Schema.String),
    planks: Schema.Array(PlankSummary),
    surfaces: Schema.Array(SurfaceSummary),
    spaces: Schema.Array(SpaceSummary),
    toasts: Schema.Array(ToastSummary),
    errors: Schema.Array(ErrorSummary),
    plugins: Schema.Struct({
      installed: Schema.Number,
      enabled: Schema.Number,
      active: Schema.Number,
    }),
  }),
}).pipe(Operation.mutation('none'));

/**
 * Undoes the last undoable operation — what the notification toast's **Undo** button does — so an
 * agent driving the app through operations can exercise the undo path it cannot click.
 */
export const Undo = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.revertLast'),
    name: 'Revert last operation',
    description: 'Undoes the last undoable operation, as the undo toast does. Fails when there is nothing to undo.',
    icon: 'ph--arrow-counter-clockwise--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({}),
  output: Schema.Struct({
    undone: Schema.Boolean,
  }),
});

const SpaceTemplateSummary = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  description: Schema.optional(Schema.String),
});

/**
 * Creates a space from one of the templates plugins contribute, so an agent driving the debug port
 * can seed a realistic space without clicking through the generator panel.
 *
 * TODO(wittjosiah): Reconcile with `SpaceOperation.Create`, which also takes a `template`. This adds
 * only the listing (call without `id`) and deleting the space when the apply fails; the rest it
 * hand-rolls because `Create` applies the template before the caller holds the space. Rollback
 * belongs in `Create` for every caller or nowhere, and the listing belongs in a read-only
 * operation rather than in a create that means something else when an argument is absent.
 */
export const CreateSpaceFromTemplate = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.createSpaceFromTemplate'),
    name: 'Create Space From Template',
    description:
      'Creates a new space and fills it from a themed space template. Call without `id` to list ' +
      'what is available without creating anything; the listing is the only way to learn the ids.',
    icon: 'ph--dice-five--regular',
  },
  // The contributing modules are demand-gated, so the handler fires the activation event itself.
  services: [Capability.Service, Plugin.Service],
  input: Schema.Struct({
    id: Schema.optional(Schema.String).annotate({
      description: 'Space template id. Omit to list the available templates without creating anything.',
    }),
  }),
  output: Schema.Struct({
    applied: Schema.optional(SpaceTemplateSummary).annotate({
      description: 'The template that was written; absent when listing.',
    }),
    spaceId: Schema.optional(Schema.String),
    subject: Schema.optional(Schema.Array(Schema.String)).annotate({
      description: 'Navigation path of the new space, for a follow-up open.',
    }),
    available: Schema.Array(SpaceTemplateSummary),
  }),
}).pipe(Operation.mutation('write'));

/**
 * Gives the identity a throwaway account, so services that serve account holders only (calls, function upload) admit it
 * without an invitation. The account's service allows this in dev and preview environments only.
 */
export const CreateTestAccount = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.createTestAccount'),
    name: 'Create test account',
    description:
      'Creates a DXOS test account for the current identity, for features that need an account, such as calls. ' +
      'Works in dev and preview environments only. An identity that already has an account keeps it.',
    icon: 'ph--user-circle-plus--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    email: Schema.optional(Schema.String.check(Schema.isPattern(/^test\+[^@\s]+@dxos\.org$/))).annotate({
      description:
        'Address of the account, as `test+<name>@dxos.org`. Omit for one unique to the identity: reusing an address ' +
        'moves its account to this identity, away from the one that had it.',
    }),
  }),
  output: Schema.Struct({
    email: Schema.String,
    created: Schema.Boolean.annotate({ description: 'False when the identity already had an account.' }),
  }),
}).pipe(Operation.mutation('write'));

/** What a control that runs {@link CreateTestAccount} tells the user. */
export const CREATE_TEST_ACCOUNT_NOTIFY: Operation.NotifyOptions = {
  success: ['create-test-account.success.message', { ns: DebugNamespace.key }],
  error: ['create-test-account.error.message', { ns: DebugNamespace.key }],
};

/** Connector id of the sample spaces' local mail account, which delivers nowhere. */
export const SAMPLE_MAIL_CONNECTOR_ID = 'org.dxos.plugin-debug.connector.sampleMail';

/**
 * Sends a sample-space draft: there is no account behind a sample mailbox, so the message is
 * delivered locally — it gets a provider id and the canonical sent tag, as a real send would.
 */
export const SendSampleMail = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.sendSampleMail'),
    name: 'Send sample mail',
    description: "Delivers a sample mailbox's draft locally, as a real provider's send would.",
    icon: 'ph--paper-plane-tilt--regular',
  },
  input: MailSend.Input,
  output: MailSend.Output,
});

/** The sample spaces whose mail {@link AddSampleMail} draws on, by the space each comes from. */
export const SampleMailDataset = Schema.Literals(['triage', 'follow-ups', 'crm', 'fieldstone']).annotate({
  description:
    'Which sample mail to draw on: `triage` (Inbox triage), `follow-ups` (Follow-ups), `crm` (Northwind Sales) or ' +
    '`fieldstone` (the Fieldstone inbox).',
});

export type SampleMailDataset = Schema.Schema.Type<typeof SampleMailDataset>;

/** Appended when the caller gives no count: enough to see a pipeline run, few enough to read. */
export const DEFAULT_SAMPLE_MAIL_COUNT = 10;

/** Caps one call, so a typo cannot write a feed too large to open. */
export const MAX_SAMPLE_MAIL_COUNT = 1_000;

/**
 * Appends realistic mail from a sample space's dataset to a mailbox's feed, re-dated to the last hours or days, so a
 * pipeline or trigger watching the feed sees new messages.
 */
export const AddSampleMail = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.debug.addSampleMail'),
    name: 'Add sample mail',
    description:
      "Appends `count` messages from a sample mail dataset to the mailbox's feed, re-dated to the recent past and " +
      'tagged for the inbox. Cycles through the dataset when `count` exceeds it, suffixing repeated subjects.',
    icon: 'ph--envelope-simple--regular',
  },
  input: Schema.Struct({
    mailbox: Ref.Ref(Mailbox.Mailbox).annotate({ description: 'The mailbox whose feed receives the messages.' }),
    dataset: SampleMailDataset,
    count: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_SAMPLE_MAIL_COUNT })).annotate({
      description: `How many messages to append (1 to ${MAX_SAMPLE_MAIL_COUNT}).`,
    }),
  }),
  output: Schema.Struct({
    ids: Schema.Array(Schema.String).annotate({ description: 'Ids of the appended messages, oldest first.' }),
  }),
  services: [Database.Service],
}).pipe(Operation.mutation('write'));
