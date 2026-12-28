//
// Copyright 2026 DXOS.org
//

/** One `name:value` a search may hold. */
export type PredicateDefinition = {
  name: string;
  /** Other names for the same predicate, which the parser reports under `name`. */
  aliases?: readonly string[];
  description?: string;
  /** The values it takes, or a lookup of those that fit what is typed so far; any value when absent. */
  values?: readonly string[] | ((prefix: string) => readonly string[] | Promise<readonly string[]>);
  /** What is wrong with a value, if anything. */
  validate?: (value: string) => string | undefined;
  /** False when `-name:value` cannot be answered. */
  negatable?: boolean;
};

export type SearchRange = { from: number; to: number };

export type SearchPredicate = SearchRange & {
  /** The definition's name, also where an alias was written. */
  name: string;
  value: string;
  negated: boolean;
};

export type SearchError = SearchRange & { message: string };

/** One word of the text as written, for whoever decorates or completes it. */
export type SearchToken = SearchRange &
  (
    | { kind: 'text'; value: string }
    | {
        kind: 'predicate';
        /** As written, which may be an alias or no predicate at all. */
        name: string;
        /** After the `-` of a negation. */
        nameFrom: number;
        /** After the colon. */
        valueFrom: number;
        value: string;
        negated: boolean;
        definition?: PredicateDefinition;
      }
  );

export type ParsedSearch = {
  /** The words that name no predicate, each to be found as it is; one in error is in `errors` alone. */
  text: string[];
  /** The predicates that are sound; one in error is in `errors` alone. */
  predicates: SearchPredicate[];
  errors: SearchError[];
  tokens: SearchToken[];
};

/** Where the caret can be completed: at a predicate's name, or at its value. */
export type CompletionPoint = SearchRange &
  ({ kind: 'name'; prefix: string } | { kind: 'value'; prefix: string; definition: PredicateDefinition });

const PREDICATE = /^(-?)([A-Za-z][\w-]*):(.*)$/s;
const NAME_PREFIX = /^[A-Za-z][\w-]*$/;

/**
 * Reads `word name:value name:"quoted value" -name:value`. Quotes keep spaces in a word; one left open runs to the
 * end, as it does while it is being typed.
 */
export const parseSearch = (text: string, definitions: readonly PredicateDefinition[]): ParsedSearch => {
  const parsed: ParsedSearch = { text: [], predicates: [], errors: [], tokens: [] };
  for (const { from, to } of splitWords(text)) {
    const raw = text.slice(from, to);
    const [, dash, name, rest] = PREDICATE.exec(raw) ?? [];
    if (name === undefined) {
      const value = unquote(raw);
      if (value !== '') {
        // Taken as text, the minus would be searched for, and the word it is to exclude found.
        if (raw.startsWith('-') && value !== '-') {
          parsed.errors.push({ from, to, message: `${raw}: a word cannot be excluded` });
        } else {
          parsed.text.push(value);
        }
        parsed.tokens.push({ kind: 'text', from, to, value });
      }
      continue;
    }

    const negated = dash === '-';
    const nameFrom = from + dash.length;
    const valueFrom = nameFrom + name.length + 1;
    const value = unquote(rest);
    const definition = findDefinition(definitions, name);
    parsed.tokens.push({ kind: 'predicate', from, to, name, nameFrom, valueFrom, value, negated, definition });
    const message = checkPredicate(definition, name, value, negated);
    // An unknown name is marked itself, and a known predicate where it goes wrong.
    const errorRange = (): SearchRange => {
      if (!definition) {
        return { from: nameFrom, to: valueFrom - 1 };
      }
      return value === '' || (negated && definition.negatable === false) ? { from, to } : { from: valueFrom, to };
    };
    if (message) {
      parsed.errors.push({ ...errorRange(), message });
    } else if (definition) {
      parsed.predicates.push({ from, to, name: definition.name, value, negated });
    }
  }
  return parsed;
};

/** What the caret at `position` would complete. */
export const completionAt = (
  text: string,
  position: number,
  definitions: readonly PredicateDefinition[],
): CompletionPoint | undefined => {
  const token = parseSearch(text, definitions).tokens.find(({ from, to }) => from <= position && position <= to);
  if (!token) {
    // Between words; inside quotes that hold nothing there is no word to start.
    return splitWords(text).some(({ from, to }) => from < position && position < to)
      ? undefined
      : { kind: 'name', from: position, to: position, prefix: '' };
  }
  if (token.kind === 'predicate') {
    if (position >= token.valueFrom) {
      return (
        token.definition && {
          kind: 'value',
          from: token.valueFrom,
          to: token.to,
          prefix: unquote(text.slice(token.valueFrom, position)),
          definition: token.definition,
        }
      );
    }
    return position >= token.nameFrom
      ? { kind: 'name', from: token.nameFrom, to: token.valueFrom, prefix: text.slice(token.nameFrom, position) }
      : undefined;
  }

  const nameFrom = token.from + (text[token.from] === '-' ? 1 : 0);
  const prefix = text.slice(nameFrom, position);
  return position >= nameFrom && NAME_PREFIX.test(prefix)
    ? { kind: 'name', from: nameFrom, to: token.to, prefix }
    : undefined;
};

/** A value as it must be written to be read back whole. */
export const quoteValue = (value: string): string => (/\s/.test(value) ? `"${value.replaceAll('"', '')}"` : value);

/** The definition a written name stands for, in any case. */
export const findDefinition = (
  definitions: readonly PredicateDefinition[],
  name: string,
): PredicateDefinition | undefined => {
  const lower = name.toLowerCase();
  return definitions.find(
    (definition) =>
      definition.name.toLowerCase() === lower || definition.aliases?.some((alias) => alias.toLowerCase() === lower),
  );
};

const checkPredicate = (
  definition: PredicateDefinition | undefined,
  name: string,
  value: string,
  negated: boolean,
): string | undefined => {
  if (!definition) {
    return `Unknown predicate: ${name}`;
  }
  if (value === '') {
    return `${definition.name}: needs a value`;
  }
  if (negated && definition.negatable === false) {
    return `${definition.name}: cannot be excluded`;
  }
  const { values } = definition;
  if (values && typeof values !== 'function' && !values.includes(value)) {
    return `${definition.name}: takes ${values.join(', ')}`;
  }
  return definition.validate?.(value);
};

/** The ranges of the words: runs without whitespace, in which quotes keep theirs. */
const splitWords = (text: string): SearchRange[] => {
  const words: SearchRange[] = [];
  let from: number | undefined;
  let quoted = false;
  for (let index = 0; index <= text.length; index++) {
    const character = text[index];
    const ends = character === undefined || (!quoted && /\s/.test(character));
    if (ends) {
      if (from !== undefined) {
        words.push({ from, to: index });
        from = undefined;
      }
      continue;
    }
    from ??= index;
    if (character === '"') {
      quoted = !quoted;
    }
  }
  return words;
};

const unquote = (text: string): string => text.replaceAll('"', '');
