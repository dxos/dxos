//
// Copyright 2026 DXOS.org
//

import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';

import { type AiService } from '@dxos/ai';
import { Fact, Graph, Hash, Ontology, Vocabularies } from '@dxos/echo-memory';
import { Stage } from '@dxos/pipeline';

import { type SemanticIndexError } from '../errors.ts';
import { chunk } from '../internal/stages/chunk.ts';
import {
  DEFAULT_MODEL,
  type ExtractedFact,
  type ExtractedName,
  type TranscriptFact,
  extractChunk,
  extractTranscript,
} from '../internal/stages/extract.ts';
import {
  DEFAULT_DECISION_MODEL,
  DEFAULT_EXTRACTION_MODEL,
  type Report as SystemOneReport,
  extractSystemOne,
} from '../internal/stages/system-one.ts';
import { type ExtractDocument, type ExtractOptions, type KnownEntity } from '../types/index.ts';

const EMAIL = /^(?:mailto:)?([^\s@]+@[^\s@]+\.[^\s@]+)$/i;
const URL_PATTERN = /^https?:\/\/\S+$/i;

// Distinct surface forms that slug identically merge; linking a slug to an ECHO object is `resolveEntity`'s job.
/**
 * Normalize a surface form (subject/object label, or an author token) to its canonical entity id: an email address
 * as its `mailto:` IRI, a web address as itself, anything else as a slug. Consumers that join against
 * `attribution.agent` / entity ids MUST apply this — the stored value is the normalized form, not the raw label
 * (e.g. `discord-user:123` → `discord-user-123`). Idempotent.
 */
export const normalizeEntityId = (label: string) => {
  const trimmed = label.trim();
  const email = EMAIL.exec(trimmed);
  if (email) {
    return `mailto:${email[1].toLowerCase()}`;
  }
  if (URL_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const normalized = trimmed.toLowerCase();
  const value = normalized.replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return value || `entity-${Hash.text(normalized)}`;
};

/**
 * Whether a subject/object label is groundable. The model emits the literal `unknown` (or an empty
 * string) when it can't resolve a referent — typically an unbound pronoun ("we"/"it") — and a fact
 * whose subject or object is unknown is noise, not a proposition.
 */
const isGrounded = (label: string) => {
  const value = label.trim().toLowerCase();
  return value.length > 0 && value !== 'unknown';
};

const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** The known entities by every name they go by; a name two entities share names neither. */
const indexEntities = (entities: ReadonlyArray<KnownEntity>): Map<string, KnownEntity> => {
  const byName = new Map<string, KnownEntity[]>();
  for (const entity of entities) {
    for (const name of [entity.label, ...(entity.aliases ?? [])]) {
      byName.set(nameKey(name), [...(byName.get(nameKey(name)) ?? []), entity]);
    }
  }
  return new Map(
    [...byName].flatMap(([name, matches]) =>
      new Set(matches.map(({ iri }) => iri)).size === 1 ? [[name, matches[0]] as const] : [],
    ),
  );
};

/**
 * The term for a mention: a known entity's stable IRI when the mention names one, else its slug, which the store keeps
 * local to the mention's graph.
 */
const entityTerm = (
  surface: string,
  type: Fact.EntityTerm['type'],
  known: ReadonlyMap<string, KnownEntity>,
): Fact.EntityTerm => {
  const entity = known.get(nameKey(surface));
  const kind = type ?? entity?.type;
  return {
    kind: 'entity',
    entity: Fact.EntityKey.make(entity?.iri ?? normalizeEntityId(surface)),
    // A known entity keeps its own name, so every mention of it reads the same whichever form the text used.
    label: entity?.label ?? surface.trim(),
    ...(kind ? { type: kind } : {}),
  };
};

/** What every fact derived from one extraction request shares, whichever document it lands on. */
type FactContext = {
  readonly recordedAt: string;
  readonly ontology: Ontology.Ontology;
  readonly closed: boolean;
  readonly known: ReadonlyMap<string, KnownEntity>;
};

const factContext = (options: ExtractOptions | undefined) =>
  Effect.gen(function* () {
    // Transaction (ingest) time captured via the Effect Clock so the derivation stays referentially
    // transparent under TestClock.
    const recordedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    return {
      recordedAt,
      ontology: options?.ontology ?? Vocabularies.DEFAULT,
      closed: options?.closed ?? false,
      known: indexEntities(options?.entities ?? []),
    } satisfies FactContext;
  });

const LLM_EXTRACTOR: Fact.Fact['extractor'] = { id: 'default', model: DEFAULT_MODEL, version: '1' };

/** A candidate the model emitted, as a {@link Fact} attributed to `doc`; `undefined` when it is ungrounded. */
const toFact = (
  candidate: ExtractedFact,
  doc: ExtractDocument,
  context: FactContext,
  extractor: Fact.Fact['extractor'] = LLM_EXTRACTOR,
): Fact.Fact | undefined => {
  // Drop ungrounded propositions before they become facts.
  if (!isGrounded(candidate.subject) || !isGrounded(candidate.object)) {
    return undefined;
  }

  // Speech act: a non-assertive force, or a non-declarative mood (interrogative/imperative ⇒
  // directive), records an `illocution`; a plain assertion (the default) leaves it absent.
  const illocution =
    candidate.force && candidate.force !== 'assertive'
      ? { force: candidate.force, ...(candidate.mood ? { mood: candidate.mood } : {}) }
      : candidate.mood && candidate.mood !== 'declarative'
        ? { force: 'directive' as const, mood: candidate.mood }
        : undefined;

  // A listed predicate is stored under its IRI and label; any other is minted in the ontology's namespace and
  // keeps the definition the extractor gave it.
  const listed = context.ontology.find(candidate.predicate);
  // A closed ontology conforms the graph to its vocabularies, so a model that mints anyway loses the proposition.
  if (!listed && context.closed) {
    return undefined;
  }
  const predicate = listed ?? context.ontology.resolve(candidate.predicate);
  return {
    // Replaced by the statement's id once the facts are placed in their graphs.
    id: Fact.FactId.make(''),
    assertion: {
      subject: entityTerm(candidate.subject, candidate.subjectType, context.known),
      predicate: listed?.label ?? candidate.predicate.trim(),
      predicateIri: predicate.iri,
      ...(!listed && candidate.predicateDescription ? { predicateDescription: candidate.predicateDescription } : {}),
      object: entityTerm(candidate.object, candidate.objectType, context.known),
      ...(candidate.validFrom ? { validFrom: candidate.validFrom } : {}),
      ...(candidate.validTo ? { validTo: candidate.validTo } : {}),
      ...(candidate.quote ? { quote: candidate.quote } : {}),
    },
    factuality: {
      value: candidate.factuality,
      polarity: candidate.polarity,
      ...(candidate.confidence !== undefined ? { confidence: candidate.confidence } : {}),
      ...(candidate.nature ? { nature: candidate.nature } : {}),
    },
    ...(illocution ? { illocution } : {}),
    attribution: {
      ...(doc.agent
        ? { agent: Fact.EntityKey.make(doc.agent) }
        : doc.author
          ? { agent: Fact.EntityKey.make(normalizeEntityId(doc.author)) }
          : {}),
      ...(doc.agent && doc.author ? { agentLabel: doc.author } : {}),
      source: Fact.SourceUri.make(doc.source),
      ...(doc.conversation ? { conversation: Fact.SourceUri.make(doc.conversation) } : {}),
      generatedAtTime: doc.date ?? context.recordedAt,
    },
    recordedAt: context.recordedAt,
    extractor,
    sourceHash: Hash.text(doc.text),
  };
};

const NAMED_KINDS: ReadonlySet<string> = new Set(['person', 'org', 'place', 'event']);

/** Graph label of the `mentions` facts, which no statement the model emits shares. */
const MENTIONS_GRAPH = 'mentions';

/** Part of a word in a script that puts spaces between words and seldom inflects names; others attach to a name. */
const WORD_PART = String.raw`[\p{Script=Latin}\p{N}]`;

/** Whether the text holds the name as a whole, so that "Ann" is not found in "Joanna". */
const holdsName = (text: string, name: string): boolean =>
  new RegExp(`(?<!${WORD_PART})${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${WORD_PART})`, 'u').test(text);

/** A `mentions` fact of the document's conversation for each name its text holds; a name it does not hold is dropped. */
const toMentions = (
  names: readonly ExtractedName[],
  doc: ExtractDocument,
  context: FactContext,
): Array<readonly [Fact.Fact, string]> => {
  const text = normalizeText(doc.text);
  const seen = new Set<string>();
  return names.flatMap(({ label, kind }) => {
    const name = normalizeText(label);
    if (!kind || !NAMED_KINDS.has(kind) || !name || seen.has(name) || !holdsName(text, name)) {
      return [];
    }
    seen.add(name);
    const about = doc.conversation ?? doc.source;
    const fact = toFact(
      { subject: about, predicate: Fact.MENTIONS, object: label, objectType: kind, factuality: 'CT+', polarity: '+' },
      doc,
      context,
    );
    const subject: Fact.EntityTerm = { kind: 'entity', entity: Fact.EntityKey.make(about) };
    return fact ? [[{ ...fact, assertion: { ...fact.assertion, subject } }, MENTIONS_GRAPH] as const] : [];
  });
};

/** Place one document's facts in their graphs: statements that share provenance and the model's graph label share one. */
const placeFacts = (
  doc: ExtractDocument,
  labelled: ReadonlyArray<readonly [Fact.Fact, string]>,
  ontology: Ontology.Ontology,
): Fact.Fact[] => {
  const labels = new Map(labelled);
  const hash = Hash.text(doc.text);
  return Graph.assign(
    labelled.map(([fact]) => fact),
    { name: (fact) => `${doc.source}#${hash}#${labels.get(fact) ?? ''}`, ontology },
  );
};

/**
 * Extract → link (slug) facts for a single document. Pure derivation: chunk → LLM extract → map to
 * {@link Fact}; touches neither the {@link FactStore} nor any cursor, so it can generate facts
 * from a raw document with only an {@link AiService} in context (e.g. a UI preview).
 */
export const extractDocFacts = (
  doc: ExtractDocument,
  options?: ExtractOptions,
): Effect.Effect<Fact.Fact[], SemanticIndexError, AiService.AiService> =>
  options?.extractor === 'system-one'
    ? extractSystemOneDocFacts(doc, options).pipe(Effect.map(({ facts }) => facts))
    : extractLlmDocFacts(doc, options);

const extractLlmDocFacts = (
  doc: ExtractDocument,
  options?: ExtractOptions,
): Effect.Effect<Fact.Fact[], SemanticIndexError, AiService.AiService> =>
  Effect.gen(function* () {
    const context = yield* factContext(options);
    // The graph label the model gave each statement.
    const labelled: Array<readonly [Fact.Fact, string]> = [];
    const names: ExtractedName[] = [];
    for (const chunkText of chunk(doc.text)) {
      const payload = yield* extractChunk({ ...doc, text: chunkText }, options);
      for (const candidate of payload.facts) {
        if (doc.context && !quotes(candidate, doc)) {
          continue;
        }
        const fact = toFact(candidate, doc, context);
        if (fact) {
          labelled.push([fact, candidate.graph ?? '']);
        }
      }
      names.push(...((options?.names && payload.names) || []));
    }
    labelled.push(...toMentions(names, doc, context));
    return placeFacts(doc, labelled, context.ontology);
  });

/** Whether the candidate quotes the document: shown earlier messages too, the model may state a fact from those. */
const quotes = (candidate: ExtractedFact, doc: ExtractDocument): boolean => {
  const quote = candidate.quote ? normalizeText(candidate.quote) : '';
  return quote.length > 0 && normalizeText(doc.text).includes(quote);
};

/** What System One extraction of one document produced, with how each claim was routed. */
export type SystemOneDocFacts = { readonly facts: Fact.Fact[]; readonly report: SystemOneReport };

export type { SystemOneReport };

/**
 * {@link extractDocFacts} through System One: its facts record `extractor.id` `system-one`, and those of the claims it
 * handed to the LLM `system-one-fallback`, so the two paths can be compared in one store.
 */
export const extractSystemOneDocFacts = (
  doc: ExtractDocument,
  options?: ExtractOptions,
): Effect.Effect<SystemOneDocFacts, SemanticIndexError, AiService.AiService> =>
  Effect.gen(function* () {
    const context = yield* factContext(options);
    const { candidates, report } = yield* extractSystemOne(doc, options);
    const systemOne: Fact.Fact['extractor'] = {
      id: 'system-one',
      model: `${options?.systemOne?.extractionModel ?? DEFAULT_EXTRACTION_MODEL}+${options?.systemOne?.decisionModel ?? DEFAULT_DECISION_MODEL}`,
      version: '1',
    };
    const fallback: Fact.Fact['extractor'] = {
      id: 'system-one-fallback',
      model: options?.model ?? DEFAULT_MODEL,
      version: '1',
    };
    const labelled = candidates.flatMap(({ fact: candidate, via }) => {
      // System One reads the document alone; the model it falls back to is shown the earlier messages too.
      if (via === 'fallback' && doc.context && !quotes(candidate, doc)) {
        return [];
      }
      const fact = toFact(candidate, doc, context, via === 'system-one' ? systemOne : fallback);
      return fact ? [[fact, `${via}:${candidate.graph ?? ''}`] as const] : [];
    });
    return { facts: placeFacts(doc, labelled, context.ontology), report };
  });

/**
 * Upper bound on one transcript request's message text (characters). Far above {@link chunk}'s per-document budget,
 * since a transcript exists to put a page of short messages in one request; at most one page of Discord's
 * 2000-character messages still splits over a few requests rather than overflowing the model's output.
 */
export const DEFAULT_MAX_TRANSCRIPT_CHARS = 12_000;

/** A document in a transcript, under the tag the model cites it by. */
type TaggedDoc = { readonly tag: string; readonly doc: ExtractDocument };

const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const renderEntry = ({ tag, doc }: TaggedDoc, text: string) =>
  `<message tag="${tag}" author="${escapeAttribute(doc.author ?? 'unknown')}" date="${escapeAttribute(doc.date ?? 'unknown')}">\n${text}\n</message>`;

/**
 * Pack the tagged documents, in order, into transcripts of at most `maxChars` of message text. A document longer than
 * that is split with {@link chunk}, each part under the document's own tag, so the existing chunking still bounds it.
 */
const packTranscripts = (
  tagged: readonly TaggedDoc[],
  maxChars: number,
): Array<{ readonly text: string; readonly docs: readonly TaggedDoc[] }> => {
  const transcripts: Array<{ text: string; docs: TaggedDoc[] }> = [];
  let entries: string[] = [];
  let docs: TaggedDoc[] = [];
  let size = 0;
  const flush = () => {
    if (entries.length > 0) {
      transcripts.push({ text: `Messages:\n${entries.join('\n\n')}`, docs });
      entries = [];
      docs = [];
      size = 0;
    }
  };
  for (const entry of tagged) {
    for (const part of chunk(entry.doc.text, maxChars)) {
      if (size > 0 && size + part.length > maxChars) {
        flush();
      }
      entries.push(renderEntry(entry, part));
      if (docs.at(-1) !== entry) {
        docs.push(entry);
      }
      size += part.length;
    }
  }
  flush();
  return transcripts;
};

const normalizeText = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

// Accepts the forms models write a tag in: `m3`, `[m3]`, `M3`, or a bare `3`.
const normalizeTag = (tag: string) => {
  const value = tag
    .trim()
    .replace(/^\[|\]$/g, '')
    .trim()
    .toLowerCase();
  return /^\d+$/.test(value) ? `m${value}` : value;
};

/**
 * The document a transcript fact belongs to. The cited tag decides, unless the verbatim quote is absent from the
 * tagged message and found in exactly one other (a mis-cited tag); with no usable tag, the last message holding the
 * quote; failing both, the transcript's last message, the one the conversation had reached.
 */
const attribute = (candidate: TranscriptFact, docs: readonly TaggedDoc[]): TaggedDoc => {
  const tagged = candidate.message ? docs.find(({ tag }) => tag === normalizeTag(candidate.message ?? '')) : undefined;
  const quote = candidate.quote ? normalizeText(candidate.quote) : '';
  const quoted = quote.length > 0 ? docs.filter(({ doc }) => normalizeText(doc.text).includes(quote)) : [];
  if (tagged && (quoted.length !== 1 || quoted.includes(tagged))) {
    return tagged;
  }
  return quoted.at(-1) ?? tagged ?? docs[docs.length - 1];
};

/**
 * Extract facts for several documents (e.g. a page of chat messages) in as few model requests as fit: the documents
 * become one transcript, each message tagged with its author and date so references across them resolve, and every
 * fact is attributed back to the message it cites (see {@link TRANSCRIPT_RULE}), taking that message's source, author
 * and date. Pure derivation like {@link extractDocFacts}: no store, no cursor. Returns one entry per document, in
 * order, including documents that yielded no facts. The documents are consecutive messages, so a `context` they carry
 * is what came before the first of them.
 */
export const extractTranscriptFacts = (
  docs: readonly ExtractDocument[],
  options?: ExtractOptions & { readonly maxTranscriptChars?: number },
): Effect.Effect<DocumentFacts[], SemanticIndexError, AiService.AiService> =>
  options?.extractor === 'system-one'
    ? // System One reads one message at a time; the messages before it in the batch resolve its references.
      Effect.forEach(docs, (doc, index) =>
        extractDocFacts(withContext(doc, docs.slice(Math.max(0, index - CONTEXT_MESSAGES), index)), options).pipe(
          Effect.map((facts) => ({ doc, facts })),
        ),
      )
    : extractLlmTranscriptFacts(docs, options);

/** How many earlier messages of a batch System One reads alongside each message. */
const CONTEXT_MESSAGES = 5;

/** Appends the batch window to any context the caller supplied, which predates the window. */
const withContext = (doc: ExtractDocument, earlier: readonly ExtractDocument[]): ExtractDocument => {
  if (earlier.length === 0) {
    return doc;
  }
  const window = earlier.map((message) => `${message.author ?? 'unknown'}: ${message.text}`).join('\n');
  return { ...doc, context: doc.context ? `${doc.context}\n${window}` : window };
};

const extractLlmTranscriptFacts = (
  docs: readonly ExtractDocument[],
  options?: ExtractOptions & { readonly maxTranscriptChars?: number },
): Effect.Effect<DocumentFacts[], SemanticIndexError, AiService.AiService> =>
  Effect.gen(function* () {
    const context = yield* factContext(options);
    const tagged = docs.map((doc, index): TaggedDoc => ({ tag: `m${index + 1}`, doc }));
    const labelled = new Map<TaggedDoc, Array<readonly [Fact.Fact, string]>>(tagged.map((entry) => [entry, []]));
    const names: ExtractedName[] = [];
    // The first messages of a conversation have none before them, but a later request of the same batch does.
    const hasContext = docs.some((doc) => doc.context || doc.conversation);
    for (const transcript of packTranscripts(tagged, options?.maxTranscriptChars ?? DEFAULT_MAX_TRANSCRIPT_CHARS)) {
      const first = tagged.indexOf(transcript.docs[0]);
      // A batch split over several requests shows each one the messages that ended the one before.
      const earlier = hasContext
        ? withContext(docs[first], docs.slice(Math.max(0, first - CONTEXT_MESSAGES), first)).context
        : undefined;
      const label = transcript.docs.map(({ doc }) => doc.source).join(',');
      const payload = yield* extractTranscript(transcript.text, label, { ...options, context: earlier });
      for (const candidate of payload.facts) {
        if (earlier && !transcript.docs.some(({ doc }) => quotes(candidate, doc))) {
          continue;
        }
        const target = attribute(candidate, transcript.docs);
        const fact = toFact(candidate, target.doc, context);
        if (fact) {
          labelled.get(target)?.push([fact, candidate.graph ?? '']);
        }
      }
      names.push(...((options?.names && payload.names) || []));
    }
    for (const [{ doc }, facts] of labelled) {
      facts.push(...toMentions(names, doc, context));
    }
    return tagged.map((entry) => ({
      doc: entry.doc,
      facts: placeFacts(entry.doc, labelled.get(entry) ?? [], context.ontology),
    }));
  });

/**
 * Store-free fact generation over a batch of documents. Runs {@link extractDocFacts} per document
 * and flattens the results; no persistence and no incremental cursor skipping.
 */
export const extractFacts = (
  docs: readonly ExtractDocument[],
  options?: ExtractOptions,
): Effect.Effect<Fact.Fact[], SemanticIndexError, AiService.AiService> =>
  Effect.forEach(docs, (doc) => extractDocFacts(doc, options)).pipe(Effect.map((arrays) => arrays.flat()));

/** Output of the fact stages: the source document together with the facts derived from it. */
export type DocumentFacts = {
  readonly doc: ExtractDocument;
  readonly facts: readonly Fact.Fact[];
};

/**
 * Pure extraction stage: derives {@link Fact}s per document via {@link extractDocFacts} without
 * touching the {@link FactStore} or any cursor — only an {@link AiService} in context.
 */
export const extractFactsStage = (
  options?: ExtractOptions,
): Stage.Stage<ExtractDocument, DocumentFacts, SemanticIndexError, AiService.AiService> => {
  const vocabulary = growingOntology(options?.ontology);
  return Stage.map('extract-facts', (doc: ExtractDocument) =>
    extractDocFacts(doc, { ...options, ontology: vocabulary.current() }).pipe(
      Effect.tap((facts) => Effect.sync(() => vocabulary.learn(facts))),
      Effect.map((facts) => ({ doc, facts })),
    ),
  );
};

/**
 * The ontology a stage extracts with, grown by the predicates each document mints, so the next document is shown
 * them and reuses them instead of minting a variant. It lives as long as the stage.
 */
export const growingOntology = (initial: Ontology.Ontology = Vocabularies.DEFAULT) => {
  let ontology = initial;
  return {
    current: () => ontology,
    learn: (facts: readonly Fact.Fact[]) => {
      ontology = ontology.include(Graph.mintedPredicates(facts, ontology));
    },
  };
};
