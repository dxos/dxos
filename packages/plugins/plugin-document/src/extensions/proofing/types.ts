//
// Copyright 2026 DXOS.org
//

import { type Event } from '@dxos/async';

import { type Finding, type LinkTarget, type ProofingController } from '../../proofing/index.ts';

/** A change the user accepted for a finding. */
export type ProofingFix = { kind: 'replace'; text: string } | { kind: 'link'; target: LinkTarget };

/** A finding in editor positions; `id` follows it through edits. */
export type PlacedFinding = Finding & { id: number };

/** The finding the user clicked, with the actions the popover offers for it. */
export type ActiveFinding = {
  finding: PlacedFinding;
  /** Viewport rect of the finding's start, to anchor the popover. */
  anchor: DOMRect;
  apply: (fix: ProofingFix) => void;
  ignore: () => void;
  /** Returns the focus to the editor once the menu closes. */
  close: () => void;
};

export type ProofingOptions = {
  controller: ProofingController;
  /** Findings the user dismissed this session. */
  isIgnored: (finding: Finding) => boolean;
  ignore: (finding: Finding) => void;
  /** Fires when findings may have changed without an edit (an ignored word, a new person in the space). */
  refresh: Event;
  /** Called with the finding the user clicked, or undefined once it is edited or the caret leaves it. */
  onActive: (active: ActiveFinding | undefined) => void;
  /** Called with what each check found, e.g. to prepare suggestions before the user opens one. */
  onFindings?: (findings: readonly Finding[]) => void;
  /** Idle time after an edit before the document is checked, in ms. */
  delay?: number;
};

export const DEFAULT_DELAY = 750;

/** The parts of a change set both editors share. */
type Changes = {
  mapPos(pos: number, assoc?: -1 | 1): number;
  touchesRange(from: number, to: number): boolean | 'cover';
};

/** Follows findings through an edit; a finding whose text was edited is dropped until the next check. */
export const mapFindings = (findings: readonly PlacedFinding[], changes: Changes): PlacedFinding[] =>
  findings.flatMap((finding) => {
    if (changes.touchesRange(finding.from, finding.to)) {
      return [];
    }
    const from = changes.mapPos(finding.from, 1);
    const to = changes.mapPos(finding.to, -1);
    return to > from ? [{ ...finding, from, to }] : [];
  });

let nextId = 0;

const findingKey = ({ kind, from, to, text }: Finding) => `${kind}:${from}:${to}:${text}`;

/**
 * Gives each finding an id, so a popover can act on it after later edits move it; a finding already shown keeps its
 * id, so a check that lands while its menu is open does not orphan the menu's fix.
 */
export const placeFindings = (
  findings: readonly Finding[],
  previous: readonly PlacedFinding[] = [],
): PlacedFinding[] => {
  const ids = new Map(previous.map((finding) => [findingKey(finding), finding.id]));
  return findings.map((finding) => ({ ...finding, id: ids.get(findingKey(finding)) ?? ++nextId }));
};

/** The finding the caret is strictly inside; a caret at a word's edge belongs to the text beside it too. */
export const findingAt = (findings: readonly PlacedFinding[], pos: number): PlacedFinding | undefined =>
  findings.find((finding) => finding.from < pos && pos < finding.to);

const UNDERLINE: Record<Finding['kind'], string> = {
  spelling: 'underline decoration-wavy decoration-error-text',
  link: 'underline decoration-dotted decoration-accent-text underline-offset-3',
};

/** Classes of a finding's underline; `dx-proofing-<kind>` names the kind for tests. */
export const findingClass = (finding: Finding): string =>
  `dx-proofing dx-proofing-${finding.kind} ${UNDERLINE[finding.kind]}`;
