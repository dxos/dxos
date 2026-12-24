//
// Copyright 2026 DXOS.org
//

import { type Extension, Facet } from '@codemirror/state';

import { type Database, EID, Obj } from '@dxos/echo';
import { log } from '@dxos/log';

import { OBJECT_URL_SCHEMES } from '../../util/index.ts';
import { type AnchorTarget, AnchorWidget } from './anchor.ts';
import { type LinkWidgetProps, linkWidgets, matchSchemes } from './link-widgets.ts';
import { type WidgetDef } from './widgets.ts';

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

/** Follows the object an object URL names: reports what a chip shows of it, now and on every change. */
export type ObjectLinkWatcher = (eid: string, onChange: (target: AnchorTarget) => void) => () => void;

/**
 * Follows the object an object URL names in a database. A link says the object's label and its type's icon unless
 * `describe` says more of it, such as a task's status.
 */
export const createObjectLinkWatcher =
  (db: Database.Database, describe?: (object: Obj.Unknown) => AnchorTarget | undefined): ObjectLinkWatcher =>
  (eid, onChange) => {
    const parsed = EID.tryParse(eid);
    if (!parsed) {
      return () => {};
    }

    let unsubscribe: (() => void) | undefined;
    let stopped = false;
    db.makeRef<Obj.Unknown>(parsed)
      .load()
      .then(
        (object) => {
          if (stopped) {
            return;
          }
          const update = () =>
            onChange({
              label: Obj.getLabel(object) ?? undefined,
              icon: Obj.getIcon(object)?.icon,
              ...describe?.(object),
            });
          unsubscribe = Obj.subscribe(object, update);
          update();
        },
        // An object that cannot be loaded leaves the chip with the text the author gave it.
        (error) => log('link target not loaded', { eid, error }),
      );
    return () => {
      stopped = true;
      unsubscribe?.();
    };
  };

export type ObjectLinksOptions = {
  /** URL scheme prefixes that make a link an object link. */
  schemes?: string[];
  /** Overrides the default chip's preview trigger. */
  trigger?: 'hover' | 'click';
  /** Loads the linked object for the default chip, which then leads with the object's icon. */
  resolve?: ObjectLinkResolver;
  /** Follows the linked object for the default chip while it is on screen, in place of `resolve`. */
  watch?: ObjectLinkWatcher;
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
  watch,
  link = {
    factory: ({ label, eid }) =>
      new AnchorWidget(
        label,
        eid,
        trigger,
        // Only the icon: the label is the author's own text.
        resolve && (() => resolve(eid).then((target) => ({ icon: target?.icon }))),
        undefined,
        watch && ((onChange) => watch(eid, ({ label: _, ...target }) => onChange(target))),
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
