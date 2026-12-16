//
// Copyright 2025 DXOS.org
//

import * as Schema from 'effect/Schema';

import { EID, EntityId } from '@dxos/keys';

export const ReferencedQuotes = Schema.Struct({
  references: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      quote: Schema.String, // TODO(burdon): Quote?
    }),
  )
    .pipe(Schema.mutable)
    .annotate({
      // TODO(burdon): Does this description make sense?
      description: `
      The references to the context objects that are mentioned in the transcript. 
      Quote should match the original transcript text exactly, while id is the id of the context object.
    `,
    }),
});
export type ReferencedQuotes = Schema.Schema.Type<typeof ReferencedQuotes>;

/**
 * Finds and replaces all quotes with DXNs references.
 */
// TODO(dmaretskyi): Lookup and verifiy ids from provided context.
export const insertReferences = (text: string, quotes: ReferencedQuotes): string => {
  // Process longer quotes first so e.g. "Sarah Johnson" is linked before "Sarah". Combined with the
  // link-aware replacement below this stops a shorter or overlapping quote from rewriting text that
  // is already part of an inserted link (which would produce nested `[[..](..)](..)` markdown).
  const references = quotes.references
    .filter((quote) => EntityId.isValid(quote.id))
    .sort((left, right) => right.quote.length - left.quote.length);

  for (const quote of references) {
    // Case-insensitive match of the (regex-escaped) quote as a whole mention, so "Al" never rewrites "Dallas".
    const escaped = quote.quote.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
    text = replaceOutsideLinks(text, regex, `[${quote.quote}](${EID.make({ entityId: quote.id })})`);
  }

  return text;
};

const MARKDOWN_LINK = /\[[^\]]*\]\([^)]*\)/g;

/** Applies a replacement to every span of `text` that is not already inside a `[label](url)` link. */
const replaceOutsideLinks = (text: string, regex: RegExp, replacement: string): string => {
  let result = '';
  let plainStart = 0;
  for (const link of text.matchAll(MARKDOWN_LINK)) {
    const index = link.index ?? 0;
    result += text.slice(plainStart, index).replace(regex, replacement) + link[0];
    plainStart = index + link[0].length;
  }
  return result + text.slice(plainStart).replace(regex, replacement);
};
