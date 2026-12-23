//
// Copyright 2026 DXOS.org
//

import { type Event } from '@dxos/async';

import { type Finding, type LinkTarget, type ProofingController } from '../../proofing/index.ts';

/** A change the user accepted for a finding. */
export type ProofingFix = { kind: 'replace'; text: string } | { kind: 'link'; target: LinkTarget };

/** A finding in editor positions; `id` follows it through edits. */
export type PlacedFinding = Finding & { id: number };

/** The finding under the caret, with the actions the popover offers for it. */
export type ActiveFinding = {
  finding: PlacedFinding;
  /** Viewport rect of the finding's start, to anchor the popover. */
  anchor: DOMRect;
  apply: (fix: ProofingFix) => void;
  ignore: () => void;
};

export type ProofingOptions = {
  controller: ProofingController;
  /** Findings the user dismissed this session. */
  isIgnored: (finding: Finding) => boolean;
  ignore: (finding: Finding) => void;
  /** Fires when findings may have changed without an edit (an ignored word, a new person in the space). */
  refresh: Event;
  /** Called with the finding under the caret, or undefined when the caret leaves it. */
  onActive: (active: ActiveFinding | undefined) => void;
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

/** Gives each finding an id, so a popover can act on it after later edits move it. */
export const placeFindings = (findings: readonly Finding[]): PlacedFinding[] =>
  findings.map((finding) => ({ ...finding, id: ++nextId }));

/** The finding the caret is strictly inside; a caret at a word's end is still typing it. */
export const findingAt = (findings: readonly PlacedFinding[], pos: number): PlacedFinding | undefined =>
  findings.find((finding) => finding.from < pos && pos < finding.to);

/** CSS class of a finding's underline. */
export const findingClass = (finding: Finding): string => `dx-proofing dx-proofing-${finding.kind}`;
