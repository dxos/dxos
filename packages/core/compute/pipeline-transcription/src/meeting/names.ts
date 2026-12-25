//
// Copyright 2026 DXOS.org
//

import { parseTextLocal } from '@dxos/nlp/local';

// Runs of capitalized words ("Okapi Payments", "Lucía Ferreira"); letters outside ASCII count, so accents do not split a name.
const PROPER_NOUN = /(?<![\p{L}\p{N}])\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*/gu;

// Words of an organization's name that do not tell it apart, so none of them names it alone.
const GENERIC_WORDS = new Set([
  'analytics',
  'and',
  'bank',
  'biotech',
  'co',
  'company',
  'corp',
  'data',
  'energy',
  'freight',
  'games',
  'group',
  'health',
  'inc',
  'insurance',
  'labs',
  'llc',
  'ltd',
  'media',
  'of',
  'payments',
  'retail',
  'robotics',
  'the',
]);

/** Lowercase, without accents, a possessive or punctuation, so "Lucía's" and "lucia" compare equal. */
export const normalizeName = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Edits (insert, delete, substitute, swap two neighbours) that turn one string into the other. */
const editDistance = (left: string, right: string): number => {
  const rows = Array.from({ length: left.length + 1 }, (_, row) =>
    Array.from({ length: right.length + 1 }, (_, column) => (row === 0 ? column : column === 0 ? row : 0)),
  );
  for (let row = 1; row <= left.length; row++) {
    for (let column = 1; column <= right.length; column++) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      rows[row][column] = Math.min(
        rows[row - 1][column] + 1,
        rows[row][column - 1] + 1,
        rows[row - 1][column - 1] + cost,
      );
      if (row > 1 && column > 1 && left[row - 1] === right[column - 2] && left[row - 2] === right[column - 1]) {
        rows[row][column] = Math.min(rows[row][column], rows[row - 2][column - 2] + 1);
      }
    }
  }
  return rows[left.length][right.length];
};

/** The misspelling a name of this length tolerates: none for a short one, where one edit makes another word. */
const tolerance = (alias: string): number => (alias.length < 5 ? 0 : alias.length < 9 ? 1 : 2);

/** One way a transcript may say an entity's name; `strict` is one a misspelling does not reach. */
export type Alias<T> = { entity: T; alias: string; acronym: boolean; strict?: boolean };

/** What a quote names: one entity, several (so none is linked), or nothing the space knows. */
export type NameMatch<T> =
  | { _tag: 'match'; entity: T; exact: boolean }
  | { _tag: 'ambiguous'; entities: readonly T[] }
  | { _tag: 'none' };

/** The aliases of a person: their full name and, for a name of several words, each word alone. */
export const personAliases = <T>(entity: T, name: string): Alias<T>[] => {
  const full = normalizeName(name);
  const words = full.split(' ');
  return [full, ...(words.length > 1 ? words : [])].map((alias) => ({ entity, alias, acronym: false }));
};

/** The aliases of an organization: its full name, each word that tells it apart, and the initials of a longer name. */
export const organizationAliases = <T>(entity: T, name: string): Alias<T>[] => {
  const full = normalizeName(name);
  const words = full.split(' ');
  const distinct = words.length > 1 ? words.filter((word) => word.length >= 3 && !GENERIC_WORDS.has(word)) : [];
  return [
    { entity, alias: full, acronym: false },
    ...distinct.map((alias) => ({ entity, alias, acronym: false })),
    ...(words.length > 2 ? [{ entity, alias: words.map((word) => word[0]).join(''), acronym: true }] : []),
  ];
};

/** The alias of an agent's session: the agent's name, which opens the session's ("Kai in Q3 revenue review"). */
export const sessionAliases = <T>(entity: T, name: string): Alias<T>[] => {
  const [agent] = normalizeName(name).split(' ');
  return agent ? [{ entity, alias: agent, acronym: false }] : [];
};

/**
 * The aliases of a titled object, most telling first: its whole title, then each word the title writes in capitals
 * ("ECHO" of "ECHO design"). Neither is matched by a misspelling, since a title is often an everyday word ("Review").
 */
export const titleAliases = <T>(entity: T, title: string): [Alias<T>[], Alias<T>[]] => {
  const full = normalizeName(title);
  const capitals = [...new Set(title.split(/[^\p{L}\p{N}]+/u).filter((word) => /^\p{Lu}{2,}$/u.test(word)))]
    .map(normalizeName)
    .filter((word) => word !== full);
  return full.length === 0
    ? [[], []]
    : [
        [{ entity, alias: full, acronym: false, strict: true }],
        capitals.map((alias) => ({ entity, alias, acronym: true, strict: true })),
      ];
};

/**
 * Finds the entity a quote names: an alias spelt the same once accents, case and a possessive are set aside, else the
 * aliases nearest in spelling within {@link tolerance}. Initials match only a quote written in capitals ("MHD").
 */
export const matchName = <T>(aliases: readonly Alias<T>[], quote: string): NameMatch<T> => {
  const name = normalizeName(quote);
  // Without its possessive, so "MHD's" reads as initials as "MHD" does.
  const capitals = /^\p{Lu}{2,}$/u.test(quote.trim().replace(/['’]s$/u, ''));
  const candidates = aliases.filter(({ acronym }) => !acronym || capitals);
  const pick = (found: readonly Alias<T>[], exact: boolean): NameMatch<T> | undefined => {
    const entities = [...new Set(found.map(({ entity }) => entity))];
    return entities.length === 1
      ? { _tag: 'match', entity: entities[0], exact }
      : entities.length > 1
        ? { _tag: 'ambiguous', entities }
        : undefined;
  };
  const exact = pick(
    candidates.filter(({ alias }) => alias === name),
    true,
  );
  if (exact) {
    return exact;
  }
  const scored = candidates
    .filter(({ acronym, strict }) => !acronym && !strict)
    .map((alias) => ({ alias, distance: editDistance(alias.alias, name) }))
    .filter(({ alias, distance }) => distance <= tolerance(alias.alias));
  const nearest = Math.min(...scored.map(({ distance }) => distance));
  return (
    pick(
      scored.filter(({ distance }) => distance === nearest).map(({ alias }) => alias),
      false,
    ) ?? { _tag: 'none' }
  );
};

/**
 * Finds what a noun names: a person, an organization or an agent first, else the one object titled so. `initial` marks
 * one word opening a sentence, which names a title only when capitals alone do not explain its spelling ("DXOS").
 */
export const matchNoun = <T>(
  names: readonly Alias<T>[],
  titles: readonly (readonly Alias<T>[])[],
  quote: string,
  initial = false,
): NameMatch<T> => {
  const named = matchName(names, quote);
  if (named._tag !== 'none' || (initial && !/\p{Lu}.*\p{Lu}/u.test(quote))) {
    return named;
  }
  for (const tier of titles) {
    const titled = matchName(tier, quote);
    if (titled._tag !== 'none') {
      return titled;
    }
  }
  return named;
};

/** A word written in capitals ("DXOS", "MHD's"), which the tagger often calls a common noun though it names something. */
const isCapitals = (word: string): boolean => /^\p{Lu}{2,}(?:['’]s)?$/u.test(word);

/**
 * The capitalized words of `text` that may name something, as runs of neighbours ("Okapi Payments", "Lucía Ferreira"):
 * a word the tagger calls a proper noun, or one written in capitals that is not an interjection ("OK"). A capital that
 * only opens a sentence or a greeting ("Hello", "The") names nothing, so it is left out of the run, and splits it where
 * it stands between names.
 */
export const findNames = (text: string): { quote: string; start: number }[] => {
  const tags = new Map(
    parseTextLocal(text).sentences.flatMap(({ tokens }) => tokens.map(({ start, upos }) => [start, upos] as const)),
  );
  return Array.from(text.matchAll(PROPER_NOUN)).flatMap((match) => {
    const runs: { quote: string; start: number }[] = [];
    let run: { start: number; end: number } | undefined;
    for (const word of match[0].matchAll(/\S+/g)) {
      const start = (match.index ?? 0) + (word.index ?? 0);
      const upos = tags.get(start);
      if (upos === 'PROPN' || (isCapitals(word[0]) && upos !== 'INTJ')) {
        run = run ? { start: run.start, end: start + word[0].length } : { start, end: start + word[0].length };
      } else if (run) {
        runs.push({ quote: text.slice(run.start, run.end), start: run.start });
        run = undefined;
      }
    }
    if (run) {
      runs.push({ quote: text.slice(run.start, run.end), start: run.start });
    }
    return runs;
  });
};

/** An object a transcript may name, with the other names it goes by. */
export type Candidate<T> = { kind: string; name: string; also: readonly string[]; entity: T };

/**
 * What the model may link to, from kinds in order of preference: of two kinds that share a name the earlier is meant,
 * and a name several objects of one kind share is left out, since nothing tells them apart.
 */
export const listCandidates = <T>(kinds: readonly (readonly Candidate<T>[])[]): Candidate<T>[] => {
  const taken = new Set<string>();
  return kinds.flatMap((kind) => {
    const names = Map.groupBy(
      kind.filter(({ name }) => normalizeName(name).length > 0),
      ({ name }) => normalizeName(name),
    );
    return [...names].flatMap(([name, candidates]) => {
      if (taken.has(name)) {
        return [];
      }
      taken.add(name);
      return candidates.length === 1 ? candidates : [];
    });
  });
};

/** At most `limit` candidates: those with a word nearest to one of the text's come first, in their own order. */
export const nearestCandidates = <T>(
  candidates: readonly Candidate<T>[],
  text: string,
  limit: number,
): readonly Candidate<T>[] => {
  if (candidates.length <= limit) {
    return candidates;
  }
  const words = [...new Set(normalizeName(text).split(' '))];
  const distance = ({ name, also }: Candidate<T>): number =>
    Math.min(
      ...[name, ...also].flatMap((alias) =>
        normalizeName(alias)
          .split(' ')
          .flatMap((part) => words.map((word) => editDistance(part, word) / Math.max(part.length, word.length, 1))),
      ),
    );
  return candidates
    .map((candidate) => ({ candidate, distance: distance(candidate) }))
    .toSorted((left, right) => left.distance - right.distance)
    .slice(0, limit)
    .map(({ candidate }) => candidate);
};

/** Where `quote` stands in `text` as whole words, every time it does. */
export const findQuote = (text: string, quote: string): number[] => {
  const found: number[] = [];
  for (let start = text.indexOf(quote); quote.length > 0 && start >= 0; start = text.indexOf(quote, start + 1)) {
    const before = text.slice(0, start);
    const after = text.slice(start + quote.length);
    if (!/[\p{L}\p{N}]$/u.test(before) && !/^[\p{L}\p{N}]/u.test(after)) {
      found.push(start);
    }
  }
  return found;
};
