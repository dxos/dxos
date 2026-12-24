//
// Copyright 2026 DXOS.org
//

import { EID, Obj } from '@dxos/echo';

import { type Candidate, nearestCandidates } from './names.ts';
import * as Workspace from './Workspace.ts';

// Candidates a request lists; a larger space sends the ones whose words the text comes nearest to.
const MAX_CANDIDATES = 300;

// A markdown link or image: its text and its target, which may hold parentheses, without the title that may follow it.
const LINK = /(!?)\[([^\]]*)\]\(\s*<?((?:\([^()\s>]*\)|[^)\s>])+)(?:[\s>][^)]*)?\)/g;

// The same, or the mark of an image written another way, such as one whose target stands elsewhere in the text.
const LINK_OR_IMAGE = new RegExp(`${LINK.source}|!(?=\\[)`, 'g');

/**
 * The links of an outline, as a model writes them. An object's URI is long, and a model that copies one may get it
 * wrong, so it reads and writes a candidate's short id instead: `[Omar](c1)` is `[Omar](echo:…)` in the outline.
 */
export type OutlineLinks = {
  /** The candidates the model may link to, a line each. */
  readonly candidates: readonly string[];
  /** An outline as the model reads it. */
  readonly toModel: (outline: string) => string;
  /**
   * What the model wrote as the outline holds it. A link to nothing that was listed keeps only its text, and so does a
   * web link no outline had: a speaker could have the model write it, and an image is fetched by whoever opens it.
   */
  readonly fromModel: (markdown: string) => string;
};

/** Ids for the candidates `text` may name and for every object `outlines` already link to. */
export const makeOutlineLinks = ({
  candidates,
  text,
  outlines,
}: {
  readonly candidates: readonly Candidate<Obj.Unknown>[];
  readonly text: string;
  readonly outlines: readonly string[];
}): OutlineLinks => {
  const linked = new Map(
    outlines.flatMap((outline) =>
      [...outline.matchAll(LINK)].flatMap(([, , , url]) => {
        const id = objectIdOf(url);
        return id ? [[id, url] as const] : [];
      }),
    ),
  );
  const webLinks = new Set(
    outlines.flatMap((outline) =>
      [...outline.matchAll(LINK)].map(([, , , url]) => url).filter((url) => /^https?:/i.test(url)),
    ),
  );
  const near = new Set(nearestCandidates(candidates, text, MAX_CANDIDATES));
  // In the workspace's order, so the list, and a prompt that starts with it, changes only when the space does.
  const listed = candidates.filter((candidate) => near.has(candidate) || linked.has(candidate.entity.id));
  const urls = new Map(listed.map(({ entity }, index) => [`c${index + 1}`, String(Obj.getURI(entity))]));
  const ids = new Map(listed.map(({ entity }, index) => [entity.id, `c${index + 1}`]));

  // An object somebody else linked that is not a candidate keeps its link through a rewrite, though it is not offered.
  for (const [id, url] of linked) {
    if (!ids.has(id)) {
      const alias = `x${ids.size + 1}`;
      ids.set(id, alias);
      urls.set(alias, url);
    }
  }

  return {
    candidates: listed.map((candidate, index) => Workspace.describeCandidate(candidate, `c${index + 1}`)),
    toModel: (outline) =>
      outline.replace(LINK, (link, image, label, url) => {
        const id = objectIdOf(url);
        const alias = id && ids.get(id);
        return alias ? `${image}[${label}](${alias})` : link;
      }),
    fromModel: (markdown) =>
      markdown.replace(LINK_OR_IMAGE, (link, image = '', label = '', target = '') => {
        const url = urls.get(target);
        return url ? `${image}[${label}](${url})` : webLinks.has(target) ? link : label;
      }),
  };
};

/** The id of the object a link's target names, whichever form of its URI the link has. */
const objectIdOf = (url: string): string | undefined => {
  const eid = EID.tryParse(url);
  return eid && EID.getEntityId(eid);
};
