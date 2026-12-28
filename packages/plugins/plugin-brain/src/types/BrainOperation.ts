//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Routine from '@dxos/compute/Routine';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Database, DXN, Obj, Ref } from '@dxos/echo';
import { Fact } from '@dxos/echo-memory';
import * as MemoryService from '@dxos/echo-memory/MemoryService';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as ReplyGeneration from '@dxos/plugin-inbox/ReplyGeneration';

/**
 * Brings the space's memory in step with a conversation: reads its new and edited messages and forgets the deleted ones.
 * What a conversation's routine runs each time a message arrives.
 */
export const AnalyzeConversation = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.analyzeConversation'),
    name: 'Analyze Conversation',
    description: "Extracts facts from a chat's or mailbox's new and edited messages into the space's memory.",
    icon: 'ph--brain--regular',
  },
  // The broker reaches the space's store, which a host may lack: declared, the store would fail the run there.
  services: [AiService.AiService, Database.Service, MemoryService.MemoryService, ServiceBroker.ServiceBroker],
  input: Schema.Struct({
    subject: Ref.Ref(Obj.Unknown).annotate({ description: 'The channel, comment thread or mailbox to read.' }),
    since: Schema.optional(
      Schema.String.annotate({ description: 'ISO time; messages sent before it are never read.' }),
    ),
    routine: Schema.optional(
      Ref.Ref(Routine.Routine).annotate({
        description: 'The routine this run belongs to; a duplicate one stops itself.',
      }),
    ),
  }),
  output: Schema.Struct({
    read: Schema.Number,
    facts: Schema.Number,
    forgotten: Schema.Number,
  }),
});

/** Turns the reading of a conversation for facts on, from now, or off, for everyone in the space. */
export const SetConversationAnalysis = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.setConversationAnalysis'),
    name: 'Set Conversation Analysis',
    description: "Starts or stops extracting facts from a chat's or mailbox's new messages.",
    icon: 'ph--brain--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    subject: Ref.Ref(Obj.Unknown).annotate({ description: 'The channel, comment thread or mailbox.' }),
    enabled: Schema.Boolean,
    remote: Schema.optional(
      Schema.Boolean.annotate({ description: 'Whether EDGE reads it (default) rather than this client.' }),
    ),
  }),
  output: Schema.Void,
});

/** Brings the space's memory in step with a document or an outline; does nothing while its reading is off. */
export const AnalyzeArticle = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.analyzeArticle'),
    name: 'Analyze Article',
    description: "Extracts names and facts from a document's or outline's new text into the space's memory.",
    icon: 'ph--brain--regular',
  },
  services: [AiService.AiService, Database.Service, MemoryService.MemoryService, ServiceBroker.ServiceBroker],
  input: Schema.Struct({
    subject: Ref.Ref(Obj.Unknown).annotate({ description: 'The document or outline to read.' }),
    edited: Schema.optional(
      Schema.Array(Schema.String).annotate({
        description: 'Keys of the only paragraphs to read; every unread one without it.',
      }),
    ),
    removed: Schema.optional(
      Schema.Array(Schema.String).annotate({
        description: 'Keys of paragraphs the caller saw removed, whose facts are forgotten.',
      }),
    ),
    again: Schema.optional(
      Schema.Boolean.annotate({ description: 'Forgets what was read from it first, so that all of it is read again.' }),
    ),
  }),
  output: Schema.Struct({
    read: Schema.Number,
    facts: Schema.Number,
    forgotten: Schema.Number,
  }),
});

/** Turns the reading of a document or an outline for facts on or off, for everyone in the space. */
export const SetArticleAnalysis = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.setArticleAnalysis'),
    name: 'Set Article Analysis',
    description: "Starts or stops extracting names and facts from a document's or outline's text.",
    icon: 'ph--brain--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    subject: Ref.Ref(Obj.Unknown).annotate({ description: 'The document or outline.' }),
    enabled: Schema.Boolean,
  }),
  output: Schema.Void,
});

/** Default number of messages {@link AnalyzeMailbox} reads per commit. */
export const DEFAULT_ANALYZE_MAILBOX_PAGE_SIZE = 10;

/**
 * Fact extraction over a whole mailbox, reading only the messages the memory has not read as they stand.
 *
 * Lives in plugin-brain rather than plugin-inbox because brain owns everything it needs — the
 * space memory it writes to, the settings that parameterize it, and the surfaces that read the result.
 */
export const AnalyzeMailbox = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.analyzeMailbox'),
    name: 'Analyze Mailbox',
    description: 'Extracts RDF facts from every message in a mailbox feed into the space memory.',
    icon: 'ph--brain--regular',
  },
  services: [AiService.AiService, Database.Service, MemoryService.MemoryService, Trace.TraceService],
  input: Schema.Struct({
    mailbox: Ref.Ref(Mailbox.Mailbox).annotate({
      description: 'Mailbox whose feed messages are analyzed.',
    }),
    pageSize: Schema.optional(
      Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0)), Schema.check(Schema.isInt())).annotate({
        description: 'Number of messages read per commit.',
      }),
    ),
    model: Schema.optional(
      Schema.String.annotate({ description: 'Extraction model DXN; defaults to the edge Claude model.' }),
    ),
    provider: Schema.optional(
      Schema.String.annotate({ description: 'AI provider id (e.g. ollama) for local extraction.' }),
    ),
    strict: Schema.optional(
      Schema.Boolean.annotate({ description: 'Strict structured output; set false for weak local models.' }),
    ),
  }),
  output: Schema.Struct({
    processed: Schema.Number,
    facts: Schema.Number,
  }),
});

/**
 * LLM-facing rendering of a fact: subject/predicate/object display strings plus the FactBank
 * factuality code, confidence, recording date, and source DXN.
 */
export const CompactFact = Schema.Struct({
  id: Schema.String,
  subject: Schema.String,
  predicate: Schema.String,
  object: Schema.String,
  factuality: Fact.FactualityValue,
  confidence: Schema.optional(Schema.Number),
  date: Schema.String,
  source: Schema.String,
});
export type CompactFact = Schema.Schema.Type<typeof CompactFact>;

/** What a lookup needs besides the memory: the space's messages, and the session that asks. */
const LOOKUP_SERVICES = [Database.Service, Agent.Service, Process.ManagerService] as const;

/** Default maximum number of facts returned by {@link QueryFacts}. */
export const DEFAULT_QUERY_FACTS_LIMIT = 50;

export const QueryFacts = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.queryFacts'),
    name: 'Query Facts',
    description:
      'Queries the space fact store (a semantic index of subject-predicate-object facts extracted from user content) with structured filters.',
    icon: 'ph--brain--regular',
  },
  services: [MemoryService.MemoryService, ...LOOKUP_SERVICES],
  input: Schema.Struct({
    subjectEntity: Schema.optional(
      Schema.String.annotate({
        description: 'Name, slug or IRI of the entity the fact subject must be, e.g. "Alice Smith" or "alice-smith".',
      }),
    ),
    predicate: Schema.optional(Schema.String.annotate({ description: 'Exact predicate string, e.g. "works-at".' })),
    entity: Schema.optional(
      Schema.String.annotate({ description: 'Name, slug or IRI of an entity appearing as either subject or object.' }),
    ),
    source: Schema.optional(Schema.String.annotate({ description: 'Source DXN the facts were extracted from.' })),
    minConfidence: Schema.optional(
      Schema.Number.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 1 }))).annotate({
        description: 'Lower bound (0..1) on factuality confidence.',
      }),
    ),
    limit: Schema.optional(
      Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0)), Schema.check(Schema.isInt())).annotate({
        description: 'Maximum facts returned (default 50, at most 50 per call).',
      }),
    ),
    offset: Schema.optional(
      Schema.Number.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)), Schema.check(Schema.isInt())).annotate({
        description: 'Number of matching facts to skip, for reading the results in windows (default 0).',
      }),
    ),
  }),
  output: Schema.Struct({
    facts: Schema.Array(CompactFact),
    /** Number of facts the query matched, of which `facts` is one window. */
    total: Schema.Number,
    /** Present when the output was cut; tells the model how to read the rest. */
    note: Schema.optional(Schema.String),
  }),
}).pipe(Operation.visible);

/** One SPARQL solution as the model reads it: each bound variable to its term (`<iri>`, `_:blank`, or literal text). */
export const SparqlRow = Schema.Record(Schema.String, Schema.String);
export type SparqlRow = Schema.Schema.Type<typeof SparqlRow>;

export const QuerySparql = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.querySparql'),
    name: 'Query SPARQL',
    description:
      'Runs a raw SPARQL SELECT against the space memory (an RDF quad store of facts in named graphs) and returns its solutions. Anything but a SELECT is refused. A graph whose predicate is `mentions` only says that a document names something.',
    icon: 'ph--brain--regular',
  },
  services: [MemoryService.MemoryService, ...LOOKUP_SERVICES],
  input: Schema.Struct({
    sparql: Schema.String.annotate({
      description: 'A SPARQL SELECT query. Always include LIMIT (at most 50) and page with OFFSET.',
    }),
  }),
  output: Schema.Struct({
    rows: Schema.Array(SparqlRow),
    /** Number of solutions the query produced, of which `rows` is the part returned. */
    total: Schema.Number,
    /** Present when the output was cut; tells the model how to read the rest. */
    note: Schema.optional(Schema.String),
  }),
}).pipe(Operation.visible);

export const SummarizeSubject = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.summarizeSubject'),
    name: 'Summarize Subject',
    description:
      'Composes a grounded summary of everything the space fact store knows about a subject (person, organization, topic), citing fact ids.',
    icon: 'ph--brain--regular',
  },
  services: [MemoryService.MemoryService, AiService.AiService, ...LOOKUP_SERVICES],
  input: Schema.Struct({
    subject: Schema.String.annotate({
      description: 'Entity slug or label to summarize, e.g. "Alice Smith" or "acme-corp".',
    }),
    focus: Schema.optional(
      Schema.String.annotate({ description: 'Optional angle, e.g. "commitments" or "recent activity".' }),
    ),
  }),
  output: Schema.Struct({
    summary: Schema.String,
    factCount: Schema.Number,
    /** Distinct source message DXNs the summarized facts were extracted from (for citation / opening). */
    sources: Schema.Array(Schema.String),
  }),
}).pipe(Operation.visible);

/** Default number of thread messages included in the {@link GenerateReply} prompt. */
export const DEFAULT_GENERATE_REPLY_THREAD_LIMIT = 5;

/** Default maximum number of facts included in the {@link GenerateReply} prompt. */
export const DEFAULT_GENERATE_REPLY_FACT_LIMIT = 20;

/**
 * Drafts a reply grounded on the thread and the facts the space knows about its participants.
 *
 * Lives here rather than in plugin-inbox because it needs the space memory brain reads. The surfaces
 * that offer it are inbox's, so it reaches them through `InboxCapabilities.ReplyGenerator` — the
 * dependency runs brain → inbox and a direct call from the surface would invert it.
 */
export const GenerateReply = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.brain.generateReply'),
    name: 'Generate Reply',
    description:
      'Drafts a reply to an email, grounded on the thread context and facts the space fact store knows about the participants.',
    icon: 'ph--sparkle--regular',
  },
  services: [AiService.AiService, Database.Service, MemoryService.MemoryService],
  // The shared contract, so a surface can invoke whatever is contributed without naming this plugin.
  input: ReplyGeneration.Input,
  output: ReplyGeneration.Output,
});
