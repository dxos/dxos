//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { Leaf, type Node, type Plot } from 'wordgard/doc';
import { Decoration, Wordgard } from 'wordgard/editor';
import { GardState, Transaction } from 'wordgard/state';

import { ObjectLink, createObjectNode } from '@dxos/react-ui-document';
import { type MarkdownView, indexToPosition, toMarkdown, viewToStored } from '@dxos/react-ui-document/model';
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

/**
 * Maps findings from offsets in a rich document's markdown view to editor positions: markdown offset → Automerge
 * text index → editor position. A finding that covers only markdown syntax is dropped.
 */
export const toEditorRanges = (doc: Plot.Doc, view: MarkdownView, findings: readonly Finding[]): Finding[] =>
  findings.flatMap((finding) => {
    const stored = viewToStored(view, finding);
    const from = indexToPosition(doc, stored.from);
    const to = indexToPosition(doc, stored.to);
    return to > from ? [{ ...finding, from, to }] : [];
  });

const setFindings = Transaction.Effect.define<{ doc: Plot.Doc; findings: PlacedFinding[] }>();

const findingsField = GardState.Field.define<PlacedFinding[]>({
  name: 'proofing.findings',
  create: () => [],
  update: (findings, tr) => {
    const effect = tr.effects.find((effect) => effect.is(setFindings));
    // A result for an older document is dropped: the next check reads this one.
    if (effect?.is(setFindings) && !tr.docChanged && effect.value.doc === tr.startState.doc) {
      return effect.value.findings;
    }
    return tr.docChanged ? mapFindings(findings, tr.changes) : findings;
  },
});

const applyFix = (editor: Wordgard, id: number, fix: ProofingFix) => {
  const finding = editor.state.field(findingsField).find((finding) => finding.id === id);
  if (!finding) {
    return;
  }

  const insert: Node[] =
    fix.kind === 'replace'
      ? [Leaf.text(fix.text, editor.state.sel.activeMarks)]
      : [createObjectNode(ObjectLink, { url: fix.target.uri, label: finding.text })];
  const length = insert.reduce((sum, node) => sum + node.length, 0);
  editor.dispatch({
    changes: { from: finding.from, to: finding.to, insert },
    selection: { anchor: finding.from + length },
    userEvent: 'input.complete',
  });
  editor.focus();
};

/**
 * Proofs a rich text document while it is edited: checks its markdown view once the user pauses, underlines what the
 * rules find, and reports the finding under the caret so a popover can offer fixes. The counterpart of `proofing` for
 * CodeMirror; the document changes only when a fix is applied.
 */
export const proofingDocument = (options: ProofingOptions): GardState.Extension => {
  const { controller, isIgnored, ignore, refresh, onActive, delay = DEFAULT_DELAY } = options;

  const scheduler = Wordgard.Plugin.define((editor) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let active: number | undefined;

    const check = () => {
      const { doc } = editor.state;
      const view = toMarkdown(doc);
      Effect.runPromise(controller.check(view.markdown))
        .then((findings) => {
          if (editor.state.doc === doc) {
            const visible = findings.filter((finding) => !isIgnored(finding));
            editor.dispatch({
              effects: setFindings.of({ doc, findings: placeFindings(toEditorRanges(doc, view, visible)) }),
            });
          }
        })
        .catch((error) => log.warn('proofing failed', { error }));
    };

    const schedule = (wait = delay) => {
      clearTimeout(timeout);
      timeout = setTimeout(check, wait);
    };

    const report = () => {
      const { selection } = editor.state;
      const finding = selection.empty ? findingAt(editor.state.field(findingsField), selection.head) : undefined;
      if (finding?.id === active) {
        return;
      }

      active = finding?.id;
      if (!finding) {
        onActive(undefined);
        return;
      }

      const result: ActiveFinding = {
        finding,
        anchor: editor.coordsAtPos(finding.from),
        apply: (fix) => applyFix(editor, finding.id, fix),
        ignore: () => {
          ignore(finding);
          refresh.emit();
        },
      };
      onActive(result);
    };

    let unsubscribe: (() => void) | undefined;
    const stop = () => {
      clearTimeout(timeout);
      unsubscribe?.();
      unsubscribe = undefined;
      if (active !== undefined) {
        active = undefined;
        onActive(undefined);
      }
    };

    return {
      update: (update) => {
        if (update.docChanged) {
          schedule();
        }
        if (update.docChanged || update.selectionSet || update.transactions.some((tr) => tr.effects.length > 0)) {
          // Measuring coordinates is not allowed while the editor updates.
          queueMicrotask(report);
        }
      },
      connect: () => {
        unsubscribe ??= refresh.on(() => schedule(0));
        schedule(0);
      },
      disconnect: stop,
      remove: stop,
    };
  });

  return [
    findingsField,
    scheduler,
    Decoration.Range.source.of((state) =>
      Decoration.Range.set(
        state
          .field(findingsField)
          .map((finding): [Decoration.Range, number, number] => [
            Decoration.Range.wrapper('span', { attributes: { class: findingClass(finding) } }),
            finding.from,
            finding.to,
          ]),
      ),
    ),
    theme,
  ];
};

const theme = Wordgard.theme({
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
