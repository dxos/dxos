//
// Copyright 2026 DXOS.org
//

import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import {
  type ObjectLinkProps,
  type ObjectLinkResolver,
  type WidgetDef,
  type WidgetState,
  type XmlWidgetRegistry,
} from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import { diffRange, syncChange } from './diff-range.ts';
import { type BlockMarkdownOptions, createBlockExtensions } from './extensions.ts';
import { type HighlightRange, setHighlights } from './highlight.ts';
import { useSelectionGroup } from './selection-group.ts';
import { WidgetDataProvider } from './widget-data.tsx';

export type MarkdownBlockProps = Util.ThemedClassName<{
  text: string;
  /** Values the text's widgets read by index through {@link useWidgetData}. */
  data?: readonly unknown[];
  /**
   * Drip appended text in per frame (the typewriter) instead of dispatching whole deltas. The
   * source's chunk size is whatever the transport delivered — often a whole block — and painting
   * that in one frame reads as blocks appearing fully formed rather than an answer being written.
   * When it turns off (the turn ended), whatever is still queued lands at once.
   */
  stream?: boolean;
  /**
   * When false the view mounts with `EditorView.editable.of(false)`, which drops `contenteditable`
   * from the DOM. Browsers refuse to extend one selection across two contenteditable hosts, so this
   * is what decides whether a drag can span adjacent items.
   */
  editable?: boolean;
  /** How markdown is decorated, e.g. which links and images stay as source; keep the identity stable. */
  markdown?: BlockMarkdownOptions;
  registry?: XmlWidgetRegistry;
  /** The block widget for an object embedded as a card (`![label](echo://…)`). */
  objectImage?: WidgetDef<ObjectLinkProps>;
  /** Loads a linked object (`[label](echo://…)`) so its chip leads with the object's icon. */
  resolveObjectLink?: ObjectLinkResolver;
  /** Host extensions appended to the block's own; keep the identity stable, a new one is applied to the view. */
  extensions?: Extension;
  hits?: readonly HighlightRange[];
  /** Number of block widgets this item currently has mounted; 0 once it unmounts. */
  onWidgetsChange?: (count: number) => void;
}>;

/**
 * One message as its own markdown document.
 *
 * Each item owns a document, so streaming appends and per-message editing stay local — where a
 * single thread-wide document needs a cursor and a range table to know which message it is touching.
 */
export const MarkdownBlock = memo(
  ({
    classNames,
    text: textProp,
    data,
    stream,
    editable = false,
    markdown,
    registry,
    objectImage,
    resolveObjectLink,
    extensions: hostExtensions,
    hits,
    onWidgetsChange,
  }: MarkdownBlockProps) => {
    const themeMode = Hooks.useThemeMode();
    // CodeMirror stores every line break as `\n`, so the cursors below measure the text the same way;
    // a `\r\n` counted as two characters would put an append past the end of the document.
    const text = useMemo(() => textProp.replace(/\r\n?/g, '\n'), [textProp]);
    const [view, setView] = useState<EditorView | null>(null);
    // React widgets render in portals into hosts the extension places in the document, so the item has
    // to own them: a widget's tree belongs to the React root that rendered the item, not to CodeMirror.
    const [widgets, setWidgets] = useState<WidgetState[]>([]);
    const rootRef = useRef<HTMLDivElement>(null);

    // Read through a ref so the group never lands in the extension deps: rebuilding extensions
    // reconstructs the view, which would discard the selection the reader just made.
    const selectionGroup = useSelectionGroup();
    const selectionGroupRef = useRef(selectionGroup);
    selectionGroupRef.current = selectionGroup;

    const extensions = useMemo<Extension[]>(
      () => [
        ...createBlockExtensions({
          markdown,
          registry,
          objectImage,
          resolveObjectLink,
          editable,
          themeMode,
          setWidgets,
        }),
        EditorView.updateListener.of((update) => {
          if (update.selectionSet && !update.state.selection.main.empty) {
            selectionGroupRef.current.claim(update.view);
          }
        }),
      ],
      [markdown, editable, themeMode, registry, objectImage, resolveObjectLink],
    );

    // Applied to the view that is there, since a rebuild would discard the reader's selection.
    const [hostCompartment] = useState(() => new Compartment());
    const hostExtensionsRef = useRef(hostExtensions);
    const appliedHostExtensions = useRef<Extension>(undefined);
    hostExtensionsRef.current = hostExtensions;

    // Deliberately NOT `useTextEditor`, which builds the view in a passive effect — i.e. after paint.
    // The virtualizer measures each row as it mounts, so a row whose document does not exist yet
    // measures at chrome height and then grows, shifting every row below it. Constructing the view in
    // the layout phase gives the row its real height before the first paint, so it is measured once.
    // The document belongs to the model, not the view: a message whose text changes is reconciled
    // rather than remounted, so the virtualizer's measurement for this row survives the update.
    //
    // Two cursors: `targetRef` is the model's latest text, `dispatchedRef` is what the document
    // holds. Outside streaming they move together; while streaming, the drip below advances
    // `dispatchedRef` a few characters per frame toward the target.
    const targetRef = useRef(text);
    const dispatchedRef = useRef(text);
    const dripRaf = useRef(0);

    const latestTextRef = useRef(text);
    latestTextRef.current = text;
    useLayoutEffect(() => {
      const parent = rootRef.current;
      if (!parent) {
        return;
      }

      // Built detached and attached once: given a `parent`, the view writes its attributes on a live
      // element, and each write invalidates the document's style for every row that mounts.
      const instance = new EditorView({
        state: EditorState.create({
          doc: latestTextRef.current,
          extensions: [extensions, hostCompartment.of(hostExtensionsRef.current ?? [])],
        }),
      });
      appliedHostExtensions.current = hostExtensionsRef.current;
      cancelAnimationFrame(dripRaf.current);
      dripRaf.current = 0;
      dispatchedRef.current = latestTextRef.current;
      parent.appendChild(instance.dom);
      const unregister = selectionGroupRef.current.register(instance);
      setView(instance);

      return () => {
        unregister();
        instance.destroy();
        setView(null);
      };
    }, [extensions, hostCompartment]);

    useLayoutEffect(() => {
      if (view && appliedHostExtensions.current !== hostExtensions) {
        appliedHostExtensions.current = hostExtensions;
        view.dispatch({ effects: hostCompartment.reconfigure(hostExtensions ?? []) });
      }
    }, [view, hostExtensions, hostCompartment]);

    useEffect(() => {
      if (!view) {
        return;
      }

      targetRef.current = text;
      if (dispatchedRef.current === text) {
        return;
      }

      // A non-append (a rewrite, a view-type switch, a status tag changing) lands atomically —
      // dripping a replacement would show the reader a half-rewritten document — and replaces only
      // the span that differs, so the decorations and widgets either side of it survive.
      if (!text.startsWith(dispatchedRef.current)) {
        cancelAnimationFrame(dripRaf.current);
        dripRaf.current = 0;
        dispatchedRef.current = text;
        view.dispatch({ changes: diffRange(view.state.doc.toString(), text) });
        return;
      }

      if (!stream) {
        // The turn is over (or was never streaming): whatever is pending lands at once.
        cancelAnimationFrame(dripRaf.current);
        dripRaf.current = 0;
        dispatchedRef.current = text;
        view.dispatch({ changes: syncChange(view.state.doc, text) });
        return;
      }

      // The typewriter: a bounded slice of the backlog per frame, so the cadence is a write rather
      // than a paste and a burst still catches up within a second. XML tags land whole — a dripped
      // half-tag would flash literal markup before the parser can classify it.
      if (dripRaf.current) {
        return;
      }

      const tick = () => {
        const target = targetRef.current;
        const dispatched = dispatchedRef.current;
        if (!target.startsWith(dispatched)) {
          // The target was rewritten mid-drip; the effect above handles it on its next run.
          dripRaf.current = 0;
          return;
        }

        const backlog = target.slice(dispatched.length);
        if (!backlog.length) {
          dripRaf.current = 0;
          return;
        }

        let take = Math.max(2, Math.ceil(backlog.length / 30));
        if (backlog[0] === '<') {
          const close = backlog.indexOf('>');
          take = close === -1 ? 0 : Math.max(take, close + 1);
        } else {
          const tag = backlog.indexOf('<');
          if (tag !== -1) {
            take = Math.min(take, tag);
          }
        }

        if (take > 0) {
          const next = dispatched + backlog.slice(0, take);
          dispatchedRef.current = next;
          view.dispatch({ changes: syncChange(view.state.doc, next) });
        }

        dripRaf.current = requestAnimationFrame(tick);
      };

      dripRaf.current = requestAnimationFrame(tick);
    }, [view, text, stream]);

    // The queue dies with the item; the document is rebuilt from the model on the next mount.
    useEffect(() => () => cancelAnimationFrame(dripRaf.current), []);

    // Nothing is dispatched to clear highlights that were never set: a transaction makes CodeMirror
    // re-measure the document, and a viewport of rows mounting is a viewport of forced layouts for a
    // search that is not running.
    const highlighted = useRef(false);
    useEffect(() => {
      if (!view || (!hits?.length && !highlighted.current)) {
        return;
      }

      highlighted.current = Boolean(hits?.length);
      view.dispatch({ effects: setHighlights.of(hits ?? []) });
    }, [view, hits]);

    // Reported rather than derived: the widgets are portals into the item's own document, so nothing
    // above the item can count them without reaching into the DOM.
    useEffect(() => {
      onWidgetsChange?.(widgets.length);
      return () => onWidgetsChange?.(0);
    }, [widgets.length, onWidgetsChange]);

    // A block widget is measured once, when CodeMirror mounts it. Its content is React rendered into a
    // portal, so anything that changes height afterwards — a disclosure opening, an image loading —
    // leaves the editor holding a stale height and drawing the lines below it over the widget.
    //
    // Observing the portal roots and asking for a re-measure is what keeps the document's geometry
    // honest; the row's own height then follows through the virtualizer's observer.
    useEffect(() => {
      if (!view || !widgets.length) {
        return;
      }

      const observer = new ResizeObserver(() => view.requestMeasure());
      for (const { root } of widgets) {
        observer.observe(root);
      }

      return () => observer.disconnect();
    }, [view, widgets]);

    return (
      <>
        {/* No query container here: a prompt's bubble is sized by this element's text, which
            inline-size containment would stop contributing. */}
        <div className={mx(classNames)} ref={rootRef} />
        <WidgetDataProvider data={data}>
          {widgets.map(({ Component, root, id, props }) => (
            <div key={id}>{createPortal(<Component view={view ?? undefined} {...props} />, root)}</div>
          ))}
        </WidgetDataProvider>
      </>
    );
  },
);

MarkdownBlock.displayName = 'MarkdownBlock';
