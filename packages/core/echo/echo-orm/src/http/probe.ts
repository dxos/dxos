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

/** Names each `select`, `filter`, `search`, `prefix` and `sort` of `mapping` once, with values that need match no record. */
export const makeProbe = (mount: Mount.Mount, mapping: Mount.TypeMapping): Probe => {
  const filters = new Map<string, ServiceProfile.HttpFilter>();
  const searches = new Map<string, ServiceProfile.HttpFilter>();
  const sorts = new Set<string>();
  for (const field of mapping.fields) {
    if (field.kind === 'const') {
      continue;
    }
    const { filter, search, prefix, sort } = field;
    if (filter !== undefined) {
      filters.set(filter, { param: filter, op: 'eq', values: [probeValue(mount, field)] });
    }
    if (search !== undefined) {
      searches.set(search, { param: search, op: 'search', values: [PROBE_TEXT] });
    }
    if (prefix !== undefined) {
      searches.set(`${prefix}*`, { param: prefix, op: 'prefix', values: [PROBE_TEXT] });
    }
    if (sort !== undefined) {
      sorts.add(sort);
    }
  }
  return {
    // A name that only a whole read selects is checked too.
    select: selectOf(mapping, true),
    filters: [...filters.values(), ...searches.values()],
    order: [...sorts].map((param) => ({ param, direction: 'asc' })),
  };
};

/** The names of `probe` that a service which takes `valid` does not have. */
export const unknownNames = ({ select, filters, order }: Probe, valid: ServiceProfile.ValidNames): string[] => {
  if (valid.of === 'select') {
    return select.filter((name) => !valid.names.includes(name));
  }
  const known = new Set(valid.names.map(toUnderscores));
  const names = new Set([...filters, ...order].map(({ param }) => param));
  return [...names].filter((name) => !known.has(toUnderscores(name)));
};

/** The filter whose made-up value `refusal` repeats, as its name may then be right. */
export const refusedValue = ({ filters }: Probe, refusal: string): string | undefined => {
  const words: ReadonlySet<string> = new Set(refusal.match(/[\w-]+(?:\.[\w-]+)*/g) ?? []);
  const names = new Set([...words].map(toUnderscores));
  return filters.find(
    ({ param, values }) => names.has(toUnderscores(param)) && values.some((value) => words.has(String(value))),
  )?.param;
};

/** `probe` without `names` where `of` says they are refused. */
export const without = (probe: Probe, { of, names }: ServiceProfile.ValidNames): Probe => {
  const isKept = ({ param }: { param: string }) => !names.includes(param);
  return of === 'select'
    ? { ...probe, select: probe.select.filter((name) => !names.includes(name)) }
    : { ...probe, filters: probe.filters.filter(isKept), order: probe.order.filter(isKept) };
};

/** A service may take a name in either spelling. */
const toUnderscores = (name: string): string => name.replaceAll('-', '_');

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
