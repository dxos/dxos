//
// Copyright 2026 DXOS.org
//

import { type Extension, Facet } from '@codemirror/state';

import { type Database, EID, Obj } from '@dxos/echo';

import { type AnchorTarget, AnchorWidget } from './anchor.ts';
import { type LinkWidgetProps, linkWidgets, matchSchemes } from './link-widgets.ts';
import { type WidgetDef } from './widgets.ts';

/** URL schemes that name an ECHO object. */
export const OBJECT_URL_SCHEMES = ['eid:', 'echo:'];

/** The element inside an object's embed that takes the cursor once attended, for an object an extension just made; asked once. */
export const objectEmbedFocus = Facet.define<
  (objectId: string) => string | undefined,
  (objectId: string) => string | undefined
>({
  // The first claim wins, and later ones are not asked, as asking can consume a claim.
  combine: (claims) => (objectId) =>
    claims.reduce<string | undefined>((found, claim) => found ?? claim(objectId), undefined),
});

/** A link widget's props, with the URL under the name the object machinery uses. */
export type ObjectLinkProps<TContext = unknown> = LinkWidgetProps<TContext> & { eid: string };

/** Loads what a chip shows of the object an object URL names; undefined when it cannot be loaded. */
export type ObjectLinkResolver = (eid: string) => Promise<AnchorTarget | undefined>;

/** Resolves an object URL against a database to the object's label and its type's icon. */
export const createObjectLinkResolver =
  (db: Database.Database): ObjectLinkResolver =>
  async (eid) => {
    const parsed = EID.tryParse(eid);
    if (!parsed) {
      return undefined;
    }
    try {
      const object = await db.makeRef<Obj.Unknown>(parsed).load();
      return { label: Obj.getLabel(object) ?? undefined, icon: Obj.getIcon(object)?.icon };
    } catch {
      return undefined;
    }
  };

export type ObjectLinksOptions = {
  /** URL scheme prefixes that make a link an object link. */
  schemes?: string[];
  /** Overrides the default chip's preview trigger. */
  trigger?: 'hover' | 'click';
  /** Loads the linked object for the default chip, which then leads with the object's icon. */
  resolve?: ObjectLinkResolver;
  /** The inline widget for `[label](eid:…)`; the anchor chip by default. */
  link?: WidgetDef<ObjectLinkProps>;
  /** The block widget for `![label](eid:…)`; none by default. */
  image?: WidgetDef<ObjectLinkProps>;
};

/**
 * Object links as widgets: an inline chip for `[label](eid:…)` (which carries the preview popover)
 * and, when the host provides one, a block for `![label](eid:…)`.
 */
export const objectLinks = ({
  schemes = OBJECT_URL_SCHEMES,
  trigger,
  resolve,
  link = {
    factory: ({ label, eid }) =>
      new AnchorWidget(
        label,
        eid,
        trigger,
        // Only the icon: the label is the author's own text.
        resolve && (() => resolve(eid).then((target) => ({ icon: target?.icon }))),
      ),
  },
  image,
}: ObjectLinksOptions = {}): Extension =>
  linkWidgets<ObjectLinkProps>({
    match: matchSchemes(schemes),
    link,
    image,
    // The URL under the name the object-side code reads.
    props: (props) => ({ ...props, eid: props.url }),
  });
