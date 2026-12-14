//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import { type RefObject, type SyntheticEvent, useEffect, useMemo, useRef, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EID } from '@dxos/keys';
import { log } from '@dxos/log';
import { Attention } from '@dxos/react-ui-attention';
import { type MenuItem, createMenuAction } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { osTranslations } from '@dxos/ui-theme';

import { GraphPath } from '../../app/index.ts';
import { TypeOptions } from '../../echo/index.ts';
import { CollectionOperation, LayoutOperation, NavigationOperation } from '../../operations/index.ts';

const OPEN_ICON = 'ph--arrow-square-out--regular';

type Invoke = ReturnType<typeof Hooks.useOperationInvoker>['invoke'];

/**
 * Open an object from a card, beside the plank the card lives in. A card holds an object and has no idea
 * where the nav tree shows it, so ask: {@link NavigationOperation.ResolveNavigationTargets} answers
 * best-first, so an object's canonical home (its collection, a type section) wins over the generic
 * database path. The space id has to come from the object's database — a bare `Ref` URI carries only an
 * entity id, which would resolve against the *active* space and so mis-resolve a card showing an object
 * from elsewhere.
 */
export const openObject = Effect.fnUntraced(
  function* (
    subject: Obj.Unknown,
    invoke: Invoke,
    options: { pivotId?: string; disposition?: 'add' | 'detail'; modifiers?: { shift?: boolean } },
  ) {
    // `canNavigateToSubject` guarantees a database; without one there is nothing to address.
    const db = Obj.getDatabase(subject);
    if (!db) {
      return;
    }

    const targets = yield* invoke(NavigationOperation.ResolveNavigationTargets, {
      query: { uri: EID.make({ spaceId: db.spaceId, entityId: subject.id }) },
    }).pipe(
      Effect.map(({ targets }) => targets),
      Effect.orElseSucceed(() => []),
    );

    // plugin-space answers for any loadable object, so a loaded app always gets at least the database
    // path here. The fallback is for when no resolver answers at all — an unregistered handler, or a
    // profile without plugin-space — where opening the database path still beats doing nothing.
    const path = targets[0]?.path ?? GraphPath.getObjectPathFromObject(subject);
    yield* invoke(LayoutOperation.Open, { subject: [path], disposition: 'add', ...options });
  },
  (effect, subject) =>
    effect.pipe(
      Effect.tapCause((cause) => Effect.sync(() => log.warn('failed to open object', { id: subject.id, cause }))),
      Effect.ignore,
    ),
);

/**
 * Helper for card content that opens objects (e.g. a related-object link): attach `ref` to the card's
 * root element, then pass the returned id as the Open `pivotId` with `disposition: 'add'`, so navigation
 * always adds a plank beside the card's own plank rather than replacing the deck. The card's outermost
 * attendable ancestor *is* its plank, so the pivot is resolved structurally once mounted (see
 * {@link Attention.getRootAttendableId}) and is `undefined` until then, which no menu action can observe.
 */
export const useCardPivot = (): readonly [RefObject<HTMLDivElement | null>, string | undefined] => {
  const ref = useRef<HTMLDivElement>(null);
  const [pivotId, setPivotId] = useState<string | undefined>();
  useEffect(() => {
    setPivotId(ref.current ? Attention.getRootAttendableId(ref.current) : undefined);
  }, []);
  return [ref, pivotId];
};

/** True when subject is a stored Echo object of a user-facing type, the objects the app opens as a place of their own. */
export const canNavigateToSubject = (subject: unknown): subject is Obj.Unknown =>
  Obj.isObject(subject) &&
  !!Obj.getDatabase(subject) &&
  !!Obj.getTypename(subject) &&
  TypeOptions.isUserObject(subject);

/**
 * Returns an activation handler that opens the subject in the layout, or undefined if the subject is not
 * navigable (e.g. not an Echo object, or not of a user-facing type). Use it for a card's own click.
 * A card lives inside a plank, so its object opens as a plank beside that plank (`add`), resolved
 * structurally from the target via {@link Attention.getRootAttendableId} — or, given `detailOf`, as that
 * plank's detail unless meta/ctrl is held. The destination path comes from {@link openObject}.
 */
export const useObjectNavigate = (
  subject: unknown,
  detailOf?: string,
): ((event: SyntheticEvent<HTMLElement>) => void) | undefined => {
  const { invoke } = Hooks.useOperationInvoker();

  return useMemo(() => {
    if (!canNavigateToSubject(subject)) {
      return;
    }

    return (event: SyntheticEvent<HTMLElement>) => {
      // `currentTarget` is only valid while the event is dispatching, so read the pivot before the
      // resolution the program awaits.
      const pivotId = detailOf ?? Attention.getRootAttendableId(event.currentTarget);
      const { nativeEvent } = event;
      const keys = nativeEvent instanceof MouseEvent || nativeEvent instanceof KeyboardEvent ? nativeEvent : undefined;
      const modified = !!keys && (keys.metaKey || keys.ctrlKey);
      const disposition = detailOf && !modified ? 'detail' : 'add';
      void EffectEx.runPromise(
        openObject(subject, invoke, { pivotId, disposition, modifiers: { shift: keys?.shiftKey } }),
      );
    };
  }, [subject, detailOf, invoke]);
};

export type UseObjectMenuItemsOptions = {
  /** Offers only Open, the one action that writes nothing. */
  readonly?: boolean;
};

/**
 * Returns object-scoped menu items (Open, Add to collection) for the given subject.
 * Only includes items when subject is an Echo object of a user-facing type.
 * Register them with the card's menu through `useMenuContribution(menu, …)`, where `menu` is the `MenuActions` the card owner hands down.
 * A card lives inside a plank, so opening its object always adds a plank beside that plank (`add`), never
 * replacing it. The menu renders in a portal, so it cannot resolve the plank from its own DOM: the caller
 * supplies the plank's attendable id as `pivot` — via {@link useCardPivot} when the card knows only its
 * own element.
 */
export const useObjectMenuItems = (
  subject: unknown,
  pivot?: string,
  { readonly = false }: UseObjectMenuItemsOptions = {},
): MenuItem[] => {
  const { invoke } = Hooks.useOperationInvoker();
  const { t } = UiHooks.useTranslation(osTranslations);

  return useMemo(() => {
    if (!canNavigateToSubject(subject)) {
      return [];
    }

    const open = createMenuAction(
      'navigate',
      (params) =>
        void EffectEx.runPromise(openObject(subject, invoke, { pivotId: pivot, modifiers: params?.modifiers })),
      {
        label: t('open.label'),
        icon: OPEN_ICON,
      },
    );
    if (readonly) {
      return [open];
    }

    return [
      open,
      createMenuAction(
        'addToCollection',
        () =>
          void EffectEx.runPromise(
            invoke(CollectionOperation.OpenAddToCollection, { object: subject }).pipe(
              Effect.tapCause((cause) => Effect.sync(() => log.warn('failed to open add to collection', { cause }))),
              Effect.ignore,
            ),
          ),
        {
          label: t('add-to-collection.label'),
          icon: CollectionOperation.OpenAddToCollection.meta.icon,
        },
      ),
    ];
  }, [subject, invoke, t, pivot, readonly]);
};

/** ID for object-actions (Open, Add to collection). Use with `useMenuContribution`. */
export const OBJECT_ACTIONS_CONTRIBUTION_ID = 'object-actions';

/**
 * Priority for object-actions contribution.
 */
export const OBJECT_ACTIONS_CONTRIBUTION_PRIORITY = 50;
