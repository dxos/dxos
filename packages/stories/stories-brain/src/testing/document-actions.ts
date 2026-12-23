//
// Copyright 2026 DXOS.org
//

import { type Fact } from '@dxos/echo-memory';

/** A range of a paragraph, in offsets into its text. */
export type Span = { from: number; to: number; text: string };

// Closing quotes and brackets after the punctuation belong to the sentence they close.
const SENTENCE_END = /[.!?]+["'’”)\]]*(?:\s+|$)/g;

/** The sentence of `paragraph` that contains `offset`, without the space after it. */
export const sentenceAt = (paragraph: string, offset: number): Span => {
  let from = 0;
  for (const match of paragraph.matchAll(SENTENCE_END)) {
    const end = match.index + match[0].trimEnd().length;
    if (offset < end) {
      return { from, to: end, text: paragraph.slice(from, end) };
    }
    from = match.index + match[0].length;
  }

  return { from, to: paragraph.length, text: paragraph.slice(from) };
};

/** How a term reads in prose: its label, else its slug with dashes as spaces. */
const nameOf = (term: Fact.Term): string =>
  term.kind === 'entity' ? (term.label ?? term.entity.replace(/-/g, ' ')) : term.literal;

const findName = (text: string, name: string): number => {
  const match = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').exec(text);
  return match ? match.index : -1;
};

/** Writes `name` in the case of the text it replaces, so a capitalized place stays capitalized. */
const matchCase = (name: string, replaced: string): string =>
  replaced[0] === replaced[0]?.toUpperCase() ? name[0].toUpperCase() + name.slice(1) : name;

const confidenceOf = (fact: Fact.Fact): number => fact.factuality.confidence ?? 0;

/**
 * Checks a sentence against facts without a model: where the sentence names a subject and an object that a less
 * certain fact gives for one of the subject's predicates, the object is replaced by the most certain fact's object.
 * Returns the corrected sentence and the facts it relied on, or undefined when the facts do not contradict it.
 */
export const factCheck = (
  sentence: string,
  facts: readonly Fact.Fact[],
): { text: string; facts: Fact.Fact[] } | undefined => {
  const groups = new Map<string, Fact.Fact[]>();
  for (const fact of facts) {
    const subject = nameOf(fact.assertion.subject);
    if (fact.factuality.polarity === '+' && findName(sentence, subject) >= 0) {
      const key = `${subject}\u0000${fact.assertion.predicate}`;
      groups.set(key, [...(groups.get(key) ?? []), fact]);
    }
  }

  let text = sentence;
  const used: Fact.Fact[] = [];
  for (const group of groups.values()) {
    const [best, ...others] = [...group].sort((a, b) => confidenceOf(b) - confidenceOf(a));
    const bestName = nameOf(best.assertion.object);
    if (findName(text, bestName) >= 0) {
      continue;
    }
    for (const other of others) {
      const name = nameOf(other.assertion.object);
      const index = findName(text, name);
      if (index >= 0) {
        const replaced = text.slice(index, index + name.length);
        text = text.slice(0, index) + matchCase(bestName, replaced) + text.slice(index + name.length);
        used.push(best, other);
        break;
      }
    }
  }

  return text === sentence ? undefined : { text, facts: used };
};

/** One line per fact for a prompt: `subject — predicate — object (confidence)`. */
export const factLines = (facts: readonly Fact.Fact[]): string =>
  facts
    .map(
      (fact) =>
        `${nameOf(fact.assertion.subject)} — ${fact.assertion.predicate} — ${nameOf(fact.assertion.object)}` +
        ` (${fact.factuality.value}${fact.factuality.confidence === undefined ? '' : ` ${fact.factuality.confidence}`})`,
    )
    .join('\n');

/** The comment a fact check leaves: the sentence the facts support, and the facts, most certain first. */
export const factComment = ({ text, facts }: { text: string; facts: readonly Fact.Fact[] }): string =>
  `The facts suggest: “${text}”\n\n${factLines(facts)}`;
