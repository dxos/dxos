//
// Copyright 2026 DXOS.org
//

import { Leaf, type Node, type Plot } from 'wordgard/doc';
import { Decoration, Wordgard } from 'wordgard/editor';
import { GardState, Transaction } from 'wordgard/state';

import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import { ObjectLink, createObjectNode } from '@dxos/react-ui-document';
import { type MarkdownView, indexToPosition, toMarkdown, viewToStored } from '@dxos/react-ui-document/model';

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
  isMenuShortcut,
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

/** The selection the pointer is inside, else the word under it, else an empty target at the pointer. */
export const targetAt = (state: GardState, pos: number): MenuTarget => {
  const { selection } = state;
  const inside = !selection.empty && selection.from <= pos && pos <= selection.to;
  const range = inside ? selection : state.wordAt(pos);
  const from = range?.from ?? pos;
  const block = state.doc.resolve(from).textblockParent;
  return {
    from,
    to: range?.to ?? pos,
    text: range ? state.doc.textContent({ from: range.from, to: range.to }) : '',
    selection: inside,
    paragraph: block
      ? { from: block.start, text: state.doc.textContent({ from: block.start, to: block.end }) }
      : { from: pos, text: '' },
  };
};

const replaceTarget = (editor: Wordgard, target: Pick<MenuTarget, 'from' | 'to'>, text: string) => {
  const insert: Node[] = text ? [Leaf.text(text, editor.state.sel.activeMarks)] : [];
  editor.dispatch({
    changes: { from: target.from, to: target.to, insert },
    selection: { anchor: target.from + text.length },
    userEvent: 'input',
  });
  editor.focus();
};

/**
 * Proofs a rich text document while it is edited: checks its markdown view once the user pauses, underlines what the
 * rules find, and opens the fixes for an underline the user clicks, and every action for the word or selection the user right-clicks. The counterpart of `proofing` for CodeMirror; the
 * document changes only when a fix is applied.
 */
export const proofingDocument = (options: ProofingOptions): GardState.Extension => {
  const { controller, isIgnored, ignore, refresh, onMenu, onFindings, delay = DEFAULT_DELAY } = options;

  const scheduler = Wordgard.Plugin.define((editor) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let sequence = 0;
    let open = false;

    const check = () => {
      const { doc } = editor.state;
      const view = toMarkdown(doc);
      const current = ++sequence;
      EffectEx.runPromise(controller.check(view.markdown))
        .then((findings) => {
          // A later check (after an edit or a refresh) supersedes this one.
          if (current === sequence && editor.state.doc === doc) {
            const visible = findings.filter((finding) => !isIgnored(finding));
            editor.dispatch({
              effects: setFindings.of({
                doc,
                findings: placeFindings(toEditorRanges(doc, view, visible), editor.state.field(findingsField)),
              }),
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
      onMenu({
        ...menu,
        apply: (fix) => menu.finding && applyFix(editor, menu.finding.id, fix),
        replace: (text, range) => menu.target && replaceTarget(editor, inParagraph(menu.target, range), text),
        insert: (text) => {
          const at = menu.target?.selection ? menu.target : pos === undefined ? undefined : { from: pos, to: pos };
          if (at) {
            replaceTarget(editor, at, text);
          }
        },
        ignore: () => {
          if (menu.finding) {
            ignore(menu.finding);
            refresh.emit();
          }
        },
        close: () => editor.focus(),
      });
    };

    // Opened by a click, not by the caret: a menu takes the focus, which would interrupt typing.
    const handleClick = () =>
      requestAnimationFrame(() => {
        const { selection } = editor.state;
        const finding = selection.empty ? findingAt(editor.state.field(findingsField), selection.head) : undefined;
        if (!finding) {
          close();
          return;
        }

        const start = editor.coordsAtPos(finding.from);
        const end = editor.coordsAtPos(finding.to);
        report({
          mode: 'fixes',
          finding,
          anchor: new DOMRect(start.left, start.top, end.right - start.left, start.height),
        });
      });

    const openContext = (pos: number, anchor: DOMRect) => {
      const target = targetAt(editor.state, pos);
      report({ mode: 'context', target, finding: findingIn(editor.state.field(findingsField), target), anchor }, pos);
    };

    /** Opens the menu at the caret, for the keyboard. */
    const openAtCaret = () => {
      const { head } = editor.state.selection;
      const coords = editor.coordsAtPos(head);
      openContext(head, new DOMRect(coords.left, coords.bottom, 0, 0));
    };

    // Shift keeps the browser's own menu, which alone can paste.
    const handleContextMenu = (event: MouseEvent) => {
      if (event.shiftKey) {
        return;
      }

      event.preventDefault();
      // A context menu not raised by the right button came from the keyboard, so it belongs at the caret.
      if (event.button !== 2) {
        openAtCaret();
        return;
      }

      const { pos } = editor.posAtCoords({ x: event.clientX, y: event.clientY });
      openContext(pos, new DOMRect(event.clientX, event.clientY, 0, 0));
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isMenuShortcut(event)) {
        event.preventDefault();
        openAtCaret();
      }
    };

    let unsubscribe: (() => void) | undefined;
    const stop = () => {
      clearTimeout(timeout);
      editor.dom.removeEventListener('click', handleClick);
      editor.dom.removeEventListener('contextmenu', handleContextMenu);
      editor.dom.removeEventListener('keydown', handleKeyDown);
      unsubscribe?.();
      unsubscribe = undefined;
      close();
    };

    return {
      update: (update) => {
        if (update.docChanged) {
          schedule();
          close();
        }
      },
      connect: () => {
        editor.dom.addEventListener('click', handleClick);
        editor.dom.addEventListener('contextmenu', handleContextMenu);
        editor.dom.addEventListener('keydown', handleKeyDown);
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
  ];
};
