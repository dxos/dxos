//
// Copyright 2026 DXOS.org
//

import * as Mount from '../Mount.ts';
import { spellKey } from './compile.ts';
import { selectOf } from './record.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

/** Every request parameter of one mapping, in one request that asks whether the service takes them. */
export type Probe = Pick<ServiceProfile.HttpPlan, 'select' | 'filters' | 'order'>;

/** Stands for any text; an error that repeats it is about the value and not the name. */
const PROBE_TEXT = 'probe';

/** Names each `select`, `filter`, `search` and `sort` of `mapping` once, with values that need match no record. */
export const makeProbe = (mount: Mount.Mount, mapping: Mount.TypeMapping): Probe => {
  const filters = new Map<string, ServiceProfile.HttpFilter>();
  const searches = new Map<string, ServiceProfile.HttpFilter>();
  const sorts = new Set<string>();
  for (const field of mapping.fields) {
    if (field.kind === 'const') {
      continue;
    }
    const { filter, search, sort } = field;
    if (filter !== undefined) {
      filters.set(filter, { param: filter, op: 'eq', values: [probeValue(mount, field)] });
    }
    if (search !== undefined) {
      searches.set(search, { param: search, op: 'search', values: [PROBE_TEXT] });
    }
    if (sort !== undefined) {
      sorts.add(sort);
    }
  }
  return {
    select: selectOf(mapping),
    filters: [...filters.values(), ...searches.values()],
    order: [...sorts].map((param) => ({ param, direction: 'asc' })),
  };
};

/** What the text of a refusal says about a probe: the name it is about, and whether it objects to the value alone. */
export const blame = (probe: Probe, refusal: string): { name: string; isValue: boolean } | undefined => {
  const words: readonly string[] = refusal.match(/[\w-]+(?:\.[\w-]+)*/g) ?? [];
  const names = new Set([
    ...probe.select,
    ...probe.filters.map(({ param }) => param),
    ...probe.order.map(({ param }) => param),
  ]);
  // The first one, as a service may go on to list the names it does take.
  const name = words.find((word) => names.has(word));
  if (name === undefined) {
    return undefined;
  }
  const values = probe.filters.filter(({ param }) => param === name).flatMap(({ values }) => values);
  return { name, isValue: values.some((value) => typeof value === 'string' && words.includes(value)) };
};

/** `probe` with `name` in no parameter. */
export const without = ({ select, filters, order }: Probe, name: string): Probe => ({
  select: select.filter((column) => column !== name),
  filters: filters.filter(({ param }) => param !== name),
  order: order.filter(({ param }) => param !== name),
});

/** A value of the type the service compares the field with. */
const probeValue = (
  mount: Mount.Mount,
  field: Exclude<Mount.FieldMapping, { kind: 'const' }>,
): ServiceProfile.Scalar => {
  switch (field.kind) {
    case 'enum':
      return 0;
    case 'concat':
      return PROBE_TEXT;
    case 'ref': {
      const target = Mount.findType(mount, field.target);
      return target ? spellKey(target, '1') : PROBE_TEXT;
    }
    case 'column':
      switch (field.codec) {
        case 'number':
        case 'unix-ms':
        case 'unix-s':
          return 0;
        case 'boolean':
          return true;
        case 'iso-date':
          return '2000-01-01';
        default:
          return PROBE_TEXT;
      }
  }
};
