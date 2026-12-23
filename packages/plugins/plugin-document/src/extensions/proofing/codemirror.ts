//
// Copyright 2026 DXOS.org
//

import { type Extension, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

import * as EffectEx from '@dxos/effect/EffectEx';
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
 * opens the fixes for an underline the user clicks. The document changes only when a fix is applied.
 */
export const proofing = (options: ProofingOptions): Extension => {
  const { controller, isIgnored, ignore, refresh, onActive, onFindings, delay = DEFAULT_DELAY } = options;

  const scheduler = ViewPlugin.define((view) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let sequence = 0;
    let active: number | undefined;

    const check = () => {
      const doc = view.state.doc;
      const current = ++sequence;
      EffectEx.runPromise(controller.check(doc.toString()))
        .then((findings: Finding[]) => {
          // A later check (after an edit or a refresh) supersedes this one.
          if (current === sequence && view.state.doc === doc) {
            const visible = findings.filter((finding) => !isIgnored(finding));
            view.dispatch({
              effects: setFindings.of({ doc, findings: placeFindings(visible, view.state.field(findingsField)) }),
            });
            onFindings?.(visible);
          }
        })
        .catch((error) => log.warn('proofing failed', { error }));
    };

    const schedule = (wait = delay) => {
      clearTimeout(timeout);
      timeout = setTimeout(check, wait);
    };

    const close = () => {
      if (active !== undefined) {
        active = undefined;
        onActive(undefined);
      }
    };

    // Opened by a click, not by the caret: a menu takes the focus, which would interrupt typing.
    const handleClick = () =>
      requestAnimationFrame(() => {
        const { main } = view.state.selection;
        const finding = main.empty ? findingAt(view.state.field(findingsField), main.head) : undefined;
        if (!finding) {
          close();
          return;
        }

        const coords = view.coordsAtPos(finding.from);
        const bottom = view.coordsAtPos(finding.to);
        active = finding.id;
        const result: ActiveFinding = {
          finding,
          anchor: new DOMRect(
            coords?.left ?? 0,
            coords?.top ?? 0,
            (bottom?.right ?? 0) - (coords?.left ?? 0),
            (coords?.bottom ?? 0) - (coords?.top ?? 0),
          ),
          apply: (fix) => applyFix(view, finding.id, fix),
          ignore: () => {
            ignore(finding);
            refresh.emit();
          },
          close: () => view.focus(),
        };
        onActive(result);
      });

    view.contentDOM.addEventListener('click', handleClick);
    const unsubscribe = refresh.on(() => schedule(0));
    schedule(0);

    return {
      update: (update: ViewUpdate) => {
        if (update.docChanged) {
          schedule();
          close();
        }
      },
      destroy: () => {
        clearTimeout(timeout);
        view.contentDOM.removeEventListener('click', handleClick);
        unsubscribe();
        close();
      },
    };
  });

  return [findingsField, scheduler];
};
