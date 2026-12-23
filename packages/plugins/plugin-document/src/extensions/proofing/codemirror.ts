//
// Copyright 2026 DXOS.org
//

import { type Extension, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import * as Effect from 'effect/Effect';

import { log } from '@dxos/log';

import { type Finding } from '../../proofing/index.ts';
import {
  type ActiveFinding,
  DEFAULT_DELAY,
  type PlacedFinding,
  type ProofingFix,
  type ProofingOptions,
  findingAt,
  findingClass,
  mapFindings,
  placeFindings,
} from './types.ts';

/** New findings for the document the check read. */
export const setFindings = StateEffect.define<{ doc: Text; findings: PlacedFinding[] }>();

/** The findings drawn now, in editor positions. */
export const findingsField = StateField.define<PlacedFinding[]>({
  create: () => [],
  update: (findings, tr) => {
    for (const effect of tr.effects) {
      // A result for an older document is dropped: the next check reads this one.
      if (effect.is(setFindings) && !tr.docChanged && effect.value.doc === tr.startState.doc) {
        return effect.value.findings;
      }
    }
    return tr.docChanged ? mapFindings(findings, tr.changes) : findings;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (findings) =>
      Decoration.set(
        findings.map((finding) => Decoration.mark({ class: findingClass(finding) }).range(finding.from, finding.to)),
      ),
    ),
});

/** Escapes the characters that would end a markdown link label early. */
const linkLabel = (text: string): string => text.replace(/[[\]\\]/g, '\\$&');

const applyFix = (view: EditorView, id: number, fix: ProofingFix) => {
  const finding = view.state.field(findingsField).find((finding) => finding.id === id);
  if (!finding) {
    return;
  }

  const insert = fix.kind === 'replace' ? fix.text : `[${linkLabel(finding.text)}](${fix.target.uri})`;
  view.dispatch({
    changes: { from: finding.from, to: finding.to, insert },
    selection: { anchor: finding.from + insert.length },
    userEvent: 'input.complete',
  });
  view.focus();
};

/**
 * Proofs a markdown document while it is edited: checks it once the user pauses, underlines what the rules find, and
 * reports the finding under the caret so a popover can offer fixes. The document changes only when a fix is applied.
 */
export const proofing = (options: ProofingOptions): Extension => {
  const { controller, isIgnored, ignore, refresh, onActive, delay = DEFAULT_DELAY } = options;

  const scheduler = ViewPlugin.define((view) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let active: number | undefined;

    const check = () => {
      const doc = view.state.doc;
      Effect.runPromise(controller.check(doc.toString()))
        .then((findings: Finding[]) => {
          if (view.state.doc === doc) {
            view.dispatch({
              effects: setFindings.of({ doc, findings: placeFindings(findings.filter((finding) => !isIgnored(finding))) }),
            });
          }
        })
        .catch((error) => log.warn('proofing failed', { error }));
    };

    const schedule = (wait = delay) => {
      clearTimeout(timeout);
      timeout = setTimeout(check, wait);
    };

    const report = (state = view.state) => {
      const { main } = state.selection;
      const finding = main.empty ? findingAt(state.field(findingsField), main.head) : undefined;
      if (finding?.id === active) {
        return;
      }

      active = finding?.id;
      if (!finding) {
        onActive(undefined);
        return;
      }

      const coords = view.coordsAtPos(finding.from);
      const result: ActiveFinding = {
        finding,
        anchor: new DOMRect(coords?.left ?? 0, coords?.top ?? 0, 0, (coords?.bottom ?? 0) - (coords?.top ?? 0)),
        apply: (fix) => applyFix(view, finding.id, fix),
        ignore: () => {
          ignore(finding);
          refresh.emit();
        },
      };
      onActive(result);
    };

    const unsubscribe = refresh.on(() => schedule(0));
    schedule(0);

    return {
      update: (update: ViewUpdate) => {
        if (update.docChanged) {
          schedule();
        }
        if (update.docChanged || update.selectionSet || update.transactions.some((tr) => tr.effects.length > 0)) {
          // Measuring coordinates is not allowed while the view updates.
          queueMicrotask(() => report());
        }
      },
      destroy: () => {
        clearTimeout(timeout);
        unsubscribe();
        if (active !== undefined) {
          onActive(undefined);
        }
      },
    };
  });

  return [findingsField, scheduler, theme];
};

const theme = EditorView.baseTheme({
  '.dx-proofing-spelling': {
    textDecorationLine: 'underline',
    textDecorationStyle: 'wavy',
    textDecorationColor: 'var(--color-error-text)',
    textDecorationSkipInk: 'none',
  },
  '.dx-proofing-link': {
    textDecorationLine: 'underline',
    textDecorationStyle: 'dotted',
    textDecorationColor: 'var(--color-accent-text)',
    textUnderlineOffset: '3px',
  },
});
