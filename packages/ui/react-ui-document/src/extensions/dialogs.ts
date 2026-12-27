//
// Copyright 2026 DXOS.org
//

import { Command } from 'wordgard/command';
import { ChangeSet, Leaf, Mark } from 'wordgard/doc';
import { PositioningHint, type Wordgard } from 'wordgard/editor';
import { image, link } from 'wordgard/schema';
import { GardSelection, GardState } from 'wordgard/state';
import { Alignment, Figure, Image, ImageAlt, ImageSize, Link } from 'wordgard/types';

import { ObjectLabel, ObjectLink, createObjectNode, isObjectUrl } from '../model/index.ts';

//
// Requests.
//

/** The link the popover edits: the selected text, the link around the caret, or a new link at the caret. */
export type LinkRequest = {
  kind: 'link';
  from: number;
  to: number;
  label: string;
  url: string;
  /** Viewport rect to anchor the popover at. */
  anchor: DOMRect;
};

export const imageStyles = ['inline', 'start', 'center', 'end'] as const;

export type ImageStyle = (typeof imageStyles)[number];

/** The image the popover edits: the selected image, or a new one at the selection. */
export type ImageRequest = {
  kind: 'image';
  from: number;
  to: number;
  /** Whether an image is selected (and is replaced) rather than inserted. */
  update: boolean;
  src: string;
  alt: string;
  style: ImageStyle;
  width?: number;
  /** The styles the schema supports. */
  styles: readonly ImageStyle[];
  anchor: DOMRect;
};

export type DialogRequest = LinkRequest | ImageRequest;

/**
 * The request with its range moved through a change made while its form is open (e.g., a peer's edit), so the form
 * still applies to the text it was opened for. Text inserted at either end is left outside the range.
 */
export const mapDialogRequest = <Request extends DialogRequest>(request: Request, changes: ChangeSet): Request => {
  const from = changes.mapPos(request.from, 1);
  const to = Math.max(from, changes.mapPos(request.to, -1));
  return from === request.from && to === request.to ? request : { ...request, from, to };
};

export type DialogsOptions = {
  /** Called instead of opening Wordgard's own dialog. */
  onRequest: (request: DialogRequest) => void;
};

//
// Link.
//

/** The link mark at a position's text, if any. */
const linkAt = (marks: Mark.Set | undefined): string | undefined => (marks ? Link.isInSet(marks)?.value : undefined);

const linkRequest = (editor: Wordgard): LinkRequest => {
  const { state } = editor;
  const { selection, sel, doc } = state;
  const anchor = PositioningHint.get() ?? editor.coordsAtPos(selection.from);
  if (
    selection instanceof GardSelection.Node &&
    selection.node.type === ObjectLink &&
    typeof selection.node.tag.param === 'string'
  ) {
    const url = selection.node.tag.param;
    const label = selection.node.mark(ObjectLabel) ?? '';
    return { kind: 'link', from: selection.from, to: selection.to, label, url, anchor };
  }
  if (!selection.empty) {
    let url: string | undefined;
    doc.iterate(selection.from, selection.to, (node) => {
      url ??= linkAt(node.marks);
    });
    const label = doc.textContent({ from: selection.from, to: selection.to });
    return { kind: 'link', from: selection.from, to: selection.to, label, url: url ?? '', anchor };
  }

  // A caret inside a link edits the whole link (the same extent Wordgard's link tooltip shows).
  const { head } = sel;
  const before = head.nodeBefore;
  const after = head.nodeAfter;
  const url = linkAt(before?.marks) ?? linkAt(after?.marks);
  if (!url) {
    return { kind: 'link', from: head.pos, to: head.pos, label: '', url: '', anchor };
  }
  const siblings = head.parent.node.content;
  const linked = (index: number) => linkAt(siblings[index]?.marks) === url;
  // Inside a text node, `index` is that node and `inText` the offset into it.
  let from = head.pos - head.inText;
  let to = from;
  for (let index = head.index - 1; index >= 0 && linked(index); index--) {
    from -= siblings[index].length;
  }
  for (let index = head.index; index < siblings.length && linked(index); index++) {
    to += siblings[index].length;
  }
  return { kind: 'link', from, to, label: doc.textContent({ from, to }), url, anchor };
};

/** Schemes a link may use: none of them runs script when the link is followed. */
const LINK_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/** Whether `url` is safe to store as a link; a relative URL resolves to `https:`. */
export const isSafeLinkUrl = (url: string): boolean => {
  try {
    return LINK_PROTOCOLS.includes(new URL(url, 'https://localhost').protocol);
  } catch {
    return false;
  }
};

/** Whether a link form may save `url`: empty (to remove the link), an object's URL, or a safe link. */
export const isAllowedLinkUrl = (url: string): boolean => {
  const trimmed = url.trim();
  return trimmed.length === 0 || isObjectUrl(trimmed) || isSafeLinkUrl(trimmed);
};

/**
 * Applies the popover's values: an empty URL removes the link; a changed label replaces the text.
 * The text keeps the formatting of its first character.
 */
export const applyLink = (
  editor: Wordgard,
  { from, to, label }: LinkRequest,
  values: { label?: string; url?: string },
) => {
  const { doc } = editor.state;
  const url = values.url?.trim() ?? '';
  if (!isAllowedLinkUrl(url)) {
    editor.focus();
    return;
  }
  const text = values.label || url;
  let marks: Mark.Set | undefined;
  const remove: ChangeSet.Change[] = [];
  doc.iterate(from, to, (node, pos) => {
    if (node.isText) {
      marks ??= node.marks;
    }
    const mark = Link.isInSet(node.marks);
    if (mark) {
      remove.push({ from: Math.max(pos, from), to: Math.min(pos + node.length, to), remove: mark });
    }
  });

  if (url && isObjectUrl(url) && editor.state.schema.has(ObjectLink)) {
    // An object URL is drawn as a chip; the text becomes its label.
    const node = createObjectNode(ObjectLink, { url, label: text });
    editor.dispatch({
      changes: { from, to, insert: [node] },
      selection: { anchor: from + node.length },
      userEvent: 'input',
    });
  } else if (!url) {
    if (remove.length > 0) {
      editor.dispatch({ changes: remove, userEvent: 'mark.remove' });
    }
  } else if (from < to && text === label) {
    editor.dispatch({ changes: { from, to, add: Link.of(url) }, selection: { anchor: to }, userEvent: 'mark.add' });
  } else if (text) {
    const node = Leaf.text(text, Link.of(url).addToSet(marks ?? editor.state.sel.activeMarks));
    editor.dispatch({
      changes: { from, to, insert: [node] },
      selection: { anchor: from + text.length },
      userEvent: 'input',
    });
  }
  editor.focus();
};

//
// Image.
//

const supportedStyles = (state: GardState): ImageStyle[] =>
  imageStyles.filter((style) =>
    style === 'inline'
      ? state.schema.has(Image)
      : state.schema.has(Figure) && (style === 'start' || state.schema.markAllowed(Alignment, Figure)),
  );

const imageRequest = (editor: Wordgard): ImageRequest => {
  const { state } = editor;
  const { selection } = state;
  const anchor = PositioningHint.get() ?? editor.coordsForElement(selection.from) ?? editor.coordsAtPos(selection.from);
  const styles = supportedStyles(state);
  const node = selection instanceof GardSelection.Node ? selection.node : undefined;
  if (node && (node.type === Image || node.type === Figure) && typeof node.tag.param === 'string') {
    const align = node.tag.mark(Alignment);
    return {
      kind: 'image',
      from: selection.from,
      to: selection.to,
      update: true,
      src: node.tag.param,
      alt: node.tag.mark(ImageAlt) ?? '',
      style: node.type === Image ? 'inline' : (align ?? 'start'),
      width: node.tag.mark(ImageSize),
      styles,
      anchor,
    };
  }

  return {
    kind: 'image',
    from: selection.from,
    to: selection.to,
    update: false,
    src: '',
    alt: '',
    style: styles[0] ?? 'inline',
    styles,
    anchor,
  };
};

/** Inserts the image, or replaces the selected one, and selects it. */
export const applyImage = (
  editor: Wordgard,
  { from, to }: ImageRequest,
  values: { src?: string; alt?: string; style?: ImageStyle; width?: number },
) => {
  const src = values.src?.trim();
  if (!src) {
    editor.focus();
    return;
  }

  const style = values.style ?? 'inline';
  let marks = Mark.none;
  if (style === 'center' || style === 'end') {
    marks = Alignment.of(style).addToSet(marks);
  }
  if (values.alt) {
    marks = ImageAlt.of(values.alt).addToSet(marks);
  }
  if (values.width) {
    marks = ImageSize.of(values.width).addToSet(marks);
  }

  const node = style === 'inline' ? Image.of(src, marks) : Figure.of(src, marks);
  const change: ChangeSet.Change = { from, to, insert: [node], fit: true };
  const pos = ChangeSet.create(editor.state.doc, change).findInserted((token) => token === node) ?? from;
  editor.dispatch({ changes: change, selection: GardSelection.node(pos, node), userEvent: 'insert.image' });
  editor.focus();
};

//
// Extension.
//

/** Wordgard's command that opens its link dialog; it is not exported, but the link button runs it. */
const toggleLink = link.button.run;

/**
 * Replaces Wordgard's link and image dialogs (from the menu, toolbar and key bindings) with a request the host
 * renders, e.g. as a popover form (see `DocumentEditor.View`).
 */
export const dialogs = ({ onRequest }: DialogsOptions): GardState.Extension => [
  typeof toggleLink === 'function'
    ? Command.handler(toggleLink, (editor) => {
        if (editor.state.readOnly) {
          return false;
        }
        onRequest(linkRequest(editor));
        return true;
      })
    : [],
  Command.handler(image.insert, (editor) => {
    if (editor.state.readOnly) {
      return false;
    }
    onRequest(imageRequest(editor));
    return true;
  }),
];
