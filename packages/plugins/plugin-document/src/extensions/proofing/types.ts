//
// Copyright 2026 DXOS.org
//

import { type Event } from '@dxos/async';
import { getHostPlatform } from '@dxos/util';

import { type Finding, type LinkTarget, type ProofingController } from '../../proofing/index.ts';

/** A change the user accepted for a finding. */
export type ProofingFix = { kind: 'replace'; text: string } | { kind: 'link'; target: LinkTarget };

/** A finding in editor positions; `id` follows it through edits. */
export type PlacedFinding = Finding & { id: number };

/** The text a menu acts on: the selection it was opened inside, the word under the pointer, or empty at the pointer. */
export type MenuTarget = {
  from: number;
  to: number;
  text: string;
  selection: boolean;
  /** The paragraph the target starts in, for actions that read or rewrite the sentence around it. */
  paragraph: Paragraph;
};

/**
 * A paragraph's text and where it starts. Rich text writes an inline object as its label, so its text and its editor
 * positions diverge: `positions` then gives the editor position of each text offset, and of the end.
 */
export type Paragraph = { from: number; text: string; positions?: readonly number[] };

/** The offset into the paragraph's text of an editor position. */
export const paragraphOffset = ({ from, text, positions }: Paragraph, pos: number): number => {
  if (!positions) {
    return pos - from;
  }
  const index = positions.findIndex((position) => position >= pos);
  return index < 0 ? text.length : index;
};

/** The editor position of an offset into the paragraph's text. */
export const paragraphPosition = ({ from, text, positions }: Paragraph, offset: number): number =>
  positions ? positions[Math.max(0, Math.min(offset, text.length))] : from + offset;

/** A range of {@link MenuTarget.paragraph}, in offsets into its text. */
export type ParagraphRange = { from: number; to: number };

/**
 * A menu the user opened in the editor, with the edits it can make. A click on an underline opens the finding's
 * fixes; a right-click opens every action for the word or selection under the pointer.
 */
export type EditorMenu = {
  mode: 'fixes' | 'context';
  /** Viewport rect the menu opens under: the finding, or the pointer. */
  anchor: DOMRect;
  target?: MenuTarget;
  finding?: PlacedFinding;
  /** Applies a fix to {@link finding}. */
  apply: (fix: ProofingFix) => void;
  /** Replaces {@link target}, or the range of its paragraph when one is given; empty text deletes it. */
  replace: (text: string, range?: ParagraphRange) => void;
  /** Replaces the selection, or inserts at the pointer; a click on an underline has no pointer to insert at. */
  insert: (text: string) => void;
  /** Dismisses {@link finding} for the session. */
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
  /** Called with the menu the user opened, or undefined once the document changes under it. */
  onMenu: (menu: EditorMenu | undefined) => void;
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

/**
 * The finding a click selects: the one whose underline was clicked (`start` is where that underline begins), else the
 * one the caret is strictly inside, since a caret at a word's edge belongs to the text beside it too. The underline
 * decides a one-character finding, which no caret is strictly inside.
 */
export const findingAt = (findings: readonly PlacedFinding[], pos: number, start?: number): PlacedFinding | undefined =>
  (start === undefined
    ? undefined
    : findings.find((finding) => finding.from === start && start <= pos && pos <= finding.to)) ??
  findings.find((finding) => finding.from < pos && pos < finding.to);

/** The editor range a paragraph range covers, or the target itself. */
export const inParagraph = (target: MenuTarget, range?: ParagraphRange): Pick<MenuTarget, 'from' | 'to'> =>
  range
    ? { from: paragraphPosition(target.paragraph, range.from), to: paragraphPosition(target.paragraph, range.to) }
    : target;

/** The first finding that overlaps a menu's target. */
export const findingIn = (findings: readonly PlacedFinding[], { from, to }: MenuTarget): PlacedFinding | undefined =>
  findings.find((finding) => finding.from < to && from < finding.to);

const UNDERLINE: Record<Finding['kind'], string> = {
  spelling: 'underline decoration-wavy decoration-error-text',
  link: 'underline decoration-dotted decoration-accent-text underline-offset-3',
  grammar: 'underline decoration-wavy decoration-warning-text',
};

/** Classes of a finding's underline; `dx-proofing-<kind>` names the kind for tests. */
export const findingClass = (finding: Finding): string =>
  `dx-proofing dx-proofing-${finding.kind} ${UNDERLINE[finding.kind]}`;

/**
 * Whether a press is a Mac's Control-click: it raises the context menu, but reaches an editor as a primary-button press
 * that would move the caret (collapsing the selection the menu is for) and take the focus back from the menu.
 */
export const isControlClick = (event: Pick<MouseEvent, 'button' | 'ctrlKey'>): boolean =>
  event.button === 0 && event.ctrlKey && getHostPlatform() === 'macos';

/** Whether a context menu came from the pointer (the right button or a Control-click) rather than the keyboard. */
export const isPointerContextMenu = (event: Pick<MouseEvent, 'button' | 'ctrlKey'>): boolean =>
  event.button === 2 || isControlClick(event);

/**
 * Whether a key opens the editor's menu at the caret: the platform keys (Shift+F10, the menu key) and Mod+., which
 * code editors use for quick fixes and which a Mac keyboard can reach.
 */
export const isMenuShortcut = (
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey'>,
): boolean =>
  event.key === 'ContextMenu' ||
  (event.key === 'F10' && event.shiftKey) ||
  (event.key === '.' && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey);
