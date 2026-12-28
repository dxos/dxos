//
// Copyright 2026 DXOS.org
//

import { Obj, Type } from '@dxos/echo';
import { OrderItem, Product, Order as SalesOrder } from '@dxos/echo-orm/testing';
import * as Publication from '@dxos/plugin-openalex/Publication';
import type * as Icon from '@dxos/react-ui/Icon';
import { Organization, Person } from '@dxos/types';

export type TypeStyle = { icon: string; hue: Icon.IconHue };

/** One icon and hue for each mapped type, so an object shows its type wherever it is listed. */
const TYPE_STYLES: Record<string, TypeStyle> = {
  [Type.getTypename(Organization.Organization)]: { icon: 'ph--building-office--regular', hue: 'sky' },
  [Type.getTypename(Person.Person)]: { icon: 'ph--user--regular', hue: 'emerald' },
  [Type.getTypename(SalesOrder)]: { icon: 'ph--receipt--regular', hue: 'amber' },
  [Type.getTypename(Product)]: { icon: 'ph--package--regular', hue: 'violet' },
  [Type.getTypename(OrderItem)]: { icon: 'ph--list-numbers--regular', hue: 'rose' },
  [Type.getTypename(Publication.Publication)]: { icon: 'ph--article--regular', hue: 'amber' },
};

/** The ring of a selected row that is no card. */
export const SELECTED_ROW = 'outline -outline-offset-1 outline-focus';

const REPLICATED_STYLE: TypeStyle = { icon: 'ph--cube--regular', hue: 'neutral' };

export const styleOf = (typename: string): TypeStyle => TYPE_STYLES[typename] ?? REPLICATED_STYLE;

export const ORGANIZATION_STYLE = styleOf(Type.getTypename(Organization.Organization));
export const PERSON_STYLE = styleOf(Type.getTypename(Person.Person));

/** A mapped row carries its foreign key in meta; an object the space replicates carries none. */
export const isReplicated = (object: Obj.Unknown) => Obj.getMeta(object).keys.length === 0;

export const describe = (object: Obj.Unknown, parts: (string | undefined)[]) =>
  [...parts, isReplicated(object) ? 'replicated' : undefined].filter(Boolean).join(' · ');

export const formatCount = (value: number) => value.toLocaleString('en-US');
