//
// Copyright 2025 DXOS.org
//

import { EditorView, WidgetType } from '@codemirror/view';

import { getSize } from '@dxos/ui-theme';

/** What an anchor's target says about itself once loaded; a field left out keeps what the chip already shows. */
export type AnchorTarget = {
  label?: string;
  icon?: string;
  /** Styles the icon, e.g. with the hue of the status it stands for. */
  iconClassNames?: string;
  /** Names the icon when it says something the label does not, e.g. a task's status. */
  iconLabel?: string;
  /** A second glyph after the label, e.g. a pull request's approval; `null` removes the one shown. */
  badge?: AnchorBadge | null;
};

/** A glyph that says something of its own beside an anchor's icon. */
export type AnchorBadge = {
  icon: string;
  classNames?: string;
  /** Says what the glyph stands for, on hover and to a screen reader. */
  label: string;
};

/** Reports what the chip's target says about itself, now and on every change, until the returned function is called. */
export type AnchorWatch = (onChange: (target: AnchorTarget) => void) => () => void;

const DESTROY_EVENT = 'dx-widget-destroy';

/** Runs `cleanup` once `destroyWidget` is called for `dom`; kept by the element, since CodeMirror moves one between equal widgets. */
export const onWidgetDestroy = (dom: HTMLElement, cleanup: () => void) =>
  dom.addEventListener(DESTROY_EVENT, cleanup, { once: true });

export const destroyWidget = (dom: HTMLElement) => dom.dispatchEvent(new Event(DESTROY_EVENT));

/** The leading icon of an anchor chip, sized to the chip's text. */
export const createAnchorIcon = (icon: string, classNames?: string, label?: string): HTMLElement => {
  // An icon element carries no text, so the anchor's `textContent` stays the label it reports.
  const element = document.createElement('dx-icon');
  element.setAttribute('icon', icon);
  element.className = ['inline-block align-[-0.125em] me-1', getSize(4), classNames].filter(Boolean).join(' ');
  if (label) {
    element.setAttribute('role', 'img');
    element.setAttribute('aria-label', label);
  }
  return element;
};

const createAnchorBadge = ({ icon, classNames, label }: AnchorBadge): HTMLElement => {
  const element = createAnchorIcon(icon, classNames, label);
  element.classList.replace('me-1', 'ms-1');
  element.title = label;
  return element;
};

/**
 * Inline widget for echo/eid links (e.g., `[Label](echo:///123)`).
 * The <dx-anchor> tag is a web component that renders a link chip and popover.
 */
export class AnchorWidget extends WidgetType {
  constructor(
    readonly _label: string,
    readonly _dxn: string,
    /** Overrides the element's default (`hover`) preview trigger. */
    readonly _trigger?: 'hover' | 'click',
    /** Resolves the target asynchronously: its name (e.g. for a bare `#` link) and its icon. */
    readonly _resolve?: () => Promise<AnchorTarget | undefined>,
    /** Leading icon, e.g. `{ icon: 'ph--git-pull-request--regular', classNames: 'text-green-500' }`. */
    readonly _icon?: { icon: string; classNames?: string },
    /** Follows the target for as long as the chip is mounted; takes the place of `_resolve`. */
    readonly _watch?: AnchorWatch,
  ) {
    super();
  }

  override eq(other: this) {
    // Resolver presence participates: when the database arrives after the first build, the rebuilt
    // widget gains a resolver, and an id-only match would keep the old DOM with the bare label.
    return (
      this._dxn === other._dxn &&
      this._label === other._label &&
      this._trigger === other._trigger &&
      !!this._resolve === !!other._resolve &&
      !!this._watch === !!other._watch &&
      this._icon?.icon === other._icon?.icon &&
      this._icon?.classNames === other._icon?.classNames
    );
  }

  override toDOM(_view: EditorView) {
    const root = document.createElement('dx-anchor');
    // Digits of one width, so that chips that differ only in a number line up.
    root.classList.add('dx-tag-anchor', 'tabular-nums');
    root.setAttribute('eid', this._dxn);
    if (this._trigger) {
      root.setAttribute('trigger', this._trigger);
    }
    let icon = this._icon && root.appendChild(createAnchorIcon(this._icon.icon, this._icon.classNames));
    // The label lives in its own node so a resolved label replaces it without removing the icon.
    const label = root.appendChild(document.createTextNode(this._label));
    let badge: HTMLElement | undefined;
    const show = (target: AnchorTarget) => {
      if (target.label) {
        label.textContent = target.label;
      }
      // An icon the link itself declares (a pull request's state) says more than the target's type.
      if (target.icon && !this._icon) {
        const next = createAnchorIcon(target.icon, target.iconClassNames, target.iconLabel);
        if (icon) {
          icon.replaceWith(next);
        } else {
          root.insertBefore(next, label);
        }
        icon = next;
      }
      if (target.badge !== undefined) {
        badge?.remove();
        badge = target.badge ? root.appendChild(createAnchorBadge(target.badge)) : undefined;
      }
    };
    if (this._watch) {
      onWidgetDestroy(root, this._watch(show));
    } else if (this._resolve) {
      void this._resolve().then((resolved) => {
        // The widget may have been culled/replaced; only retouch a live element.
        if (resolved && root.isConnected) {
          show(resolved);
        }
      });
    }
    return root;
  }

  override destroy(dom: HTMLElement) {
    destroyWidget(dom);
  }
}
