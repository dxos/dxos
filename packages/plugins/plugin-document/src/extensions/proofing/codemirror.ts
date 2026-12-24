//
// Copyright 2026 DXOS.org
//

import { type Extension, Prec, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';

import { type Finding } from '../../proofing/index.ts';
import {
  DEFAULT_DELAY,
  type EditorMenu,
  type MenuTarget,
  type PlacedFinding,
  type ProofingFix,
  type ProofingOptions,
  findingAt,
  findingClass,
  findingIn,
  inParagraph,
  isControlClick,
  isMenuShortcut,
  isPointerContextMenu,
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

/** The selection the pointer is inside, else the word under it, else an empty target at the pointer. */
const targetAt = (view: EditorView, pos: number): MenuTarget => {
  const { main } = view.state.selection;
  const range = !main.empty && main.from <= pos && pos <= main.to ? main : view.state.wordAt(pos);
  const from = range?.from ?? pos;
  // A markdown paragraph is a line: soft wraps are the editor's, not the text's.
  const line = view.state.doc.lineAt(from);
  return {
    from,
    to: range?.to ?? pos,
    text: range ? view.state.sliceDoc(range.from, range.to) : '',
    selection: range === main,
    paragraph: { from: line.from, text: line.text },
  };
};

const replaceTarget = (view: EditorView, target: Pick<MenuTarget, 'from' | 'to'>, text: string) => {
  view.dispatch({
    changes: { from: target.from, to: target.to, insert: text },
    selection: { anchor: target.from + text.length },
    userEvent: 'input',
  });
  view.focus();
};

/**
 * Proofs a markdown document while it is edited: checks it once the user pauses, underlines what the rules find, and
 * opens the fixes for an underline the user clicks, and every action for the word or selection the user right-clicks. The document changes only when a fix is applied.
 */
export const proofing = (options: ProofingOptions): Extension => {
  const { controller, isIgnored, ignore, refresh, onMenu, onFindings, delay = DEFAULT_DELAY } = options;

  const scheduler = ViewPlugin.define((view) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let sequence = 0;
    let open = false;
    // Counts menus opened, so a click's deferred handler does not close a menu opened after it (a quick right-click).
    let opened = 0;
    let destroyed = false;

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
      if (open) {
        open = false;
        onMenu(undefined);
      }
    };

    const report = (menu: Omit<EditorMenu, 'apply' | 'replace' | 'insert' | 'ignore' | 'close'>, pos?: number) => {
      open = true;
      opened++;
      // An action or a clipboard write can finish after an edit moved the target, so an edit is made only to the
      // document the menu was opened on.
      const doc = view.state.doc;
      const current = () => {
        if (destroyed || view.state.doc !== doc) {
          log.info('menu edit dropped: the document changed');
          return false;
        }
        return true;
      };
      onMenu({
        ...menu,
        apply: (fix) => menu.finding && applyFix(view, menu.finding.id, fix),
        replace: (text, range) =>
          menu.target && current() && replaceTarget(view, inParagraph(menu.target, range), text),
        insert: (text) => {
          const at = menu.target?.selection ? menu.target : pos === undefined ? undefined : { from: pos, to: pos };
          if (at && current()) {
            replaceTarget(view, at, text);
          }
        },
        ignore: () => {
          if (menu.finding) {
            ignore(menu.finding);
            refresh.emit();
          }
        },
        close: () => view.focus(),
      });
    };

    // Opened by a click, not by the caret: a menu takes the focus, which would interrupt typing.
    const handleClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey) {
        return;
      }
      const clicked = opened;
      const underline = event.target instanceof Element ? event.target.closest('.dx-proofing') : null;
      const underlineStart = underline ? view.posAtDOM(underline) : undefined;
      requestAnimationFrame(() => {
        if (opened !== clicked) {
          return;
        }
        const { main } = view.state.selection;
        const finding = main.empty ? findingAt(view.state.field(findingsField), main.head, underlineStart) : undefined;
        if (!finding) {
          close();
          return;
        }

        const start = view.coordsAtPos(finding.from);
        const end = view.coordsAtPos(finding.to);
        report({
          mode: 'fixes',
          finding,
          anchor: new DOMRect(
            start?.left ?? 0,
            start?.top ?? 0,
            (end?.right ?? 0) - (start?.left ?? 0),
            (start?.bottom ?? 0) - (start?.top ?? 0),
          ),
        });
      });
    };

    const openContext = (pos: number, anchor: DOMRect) => {
      const target = targetAt(view, pos);
      report({ mode: 'context', target, finding: findingIn(view.state.field(findingsField), target), anchor }, pos);
    };

    /** Opens the menu at the caret, for the keyboard. */
    const openAtCaret = () => {
      const { head } = view.state.selection.main;
      const coords = view.coordsAtPos(head);
      openContext(head, new DOMRect(coords?.left ?? 0, coords?.bottom ?? 0, 0, 0));
    };

    // Shift keeps the browser's own menu, which alone can paste.
    const handleContextMenu = (event: MouseEvent) => {
      if (event.shiftKey) {
        return;
      }

      event.preventDefault();
      // A context menu not raised by the pointer came from the keyboard, so it belongs at the caret.
      if (!isPointerContextMenu(event)) {
        openAtCaret();
        return;
      }

      // The nearest position, so whitespace past a line's end still opens the menu.
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
      openContext(pos, new DOMRect(event.clientX, event.clientY, 0, 0));
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isMenuShortcut(event)) {
        event.preventDefault();
        openAtCaret();
      }
    };

    view.contentDOM.addEventListener('click', handleClick);
    view.contentDOM.addEventListener('contextmenu', handleContextMenu);
    view.contentDOM.addEventListener('keydown', handleKeyDown);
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
        destroyed = true;
        clearTimeout(timeout);
        view.contentDOM.removeEventListener('click', handleClick);
        view.contentDOM.removeEventListener('contextmenu', handleContextMenu);
        view.contentDOM.removeEventListener('keydown', handleKeyDown);
        unsubscribe();
        close();
      },
    };
  });

  // Highest precedence draws underlines inside other marks (CodeMirror nests a higher-precedence mark innermost), so they
  // do not split a comment's mark.
  return [
    Prec.highest(findingsField),
    scheduler,
    Prec.highest(EditorView.domEventHandlers({ mousedown: (event) => isControlClick(event) })),
  ];
};
