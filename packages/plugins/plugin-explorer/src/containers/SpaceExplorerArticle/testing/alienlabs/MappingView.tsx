//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import { Loading } from '@dxos/react-ui/testing';
import { Person } from '@dxos/types';

import * as Provenance from '../Provenance.ts';
import { EVERYTHING, useLoaded, useReaderSpace } from '../useReaderSpace.ts';
import { viewOf } from '../view.ts';
import { loadAccess } from './company.ts';
import { DIRECTORY_MOUNT, DIRECTORY_SOURCE, GITHUB_MOUNT } from './mounts.ts';

/** The widest a line is, which is what a third of the page holds. */
const LINE_WIDTH = 74;

/**
 * JSON with every value that fits on a line written on one, so that a mapping reads as its author wrote it. `lead` is
 * how much of the line is taken before the value: its indent and its key.
 */
const compact = (value: unknown, indent = '', lead = 0): string => {
  const inline = JSON.stringify(value);
  if (inline === undefined || typeof value !== 'object' || value === null) {
    return inline ?? 'null';
  }
  const spaced = JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ');
  if (lead + spaced.length < LINE_WIDTH) {
    return spaced;
  }
  const inner = `${indent}  `;
  const entries = Array.isArray(value)
    ? value.map((entry) => compact(entry, inner, inner.length))
    : Object.entries(value).map(([key, entry]) => {
        const name = `${JSON.stringify(key)}: `;
        return `${name}${compact(entry, inner, inner.length + name.length)}`;
      });
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  return `${open}\n${entries.map((entry) => `${inner}${entry}`).join(',\n')}\n${indent}${close}`;
};

type PaneProps = { title: string; note: string; icon: string; data: unknown; testId: string };

const Pane = ({ title, note, icon, data, testId }: PaneProps) => (
  <Flex column classNames='overflow-hidden border-e border-separator' data-testid={testId}>
    <Flex gap='sm' align='center' classNames='shrink-0 border-b border-separator px-3 py-2'>
      <Icon.Icon icon={icon} />
      <h2 className='shrink-0 text-sm font-medium'>{title}</h2>
      <span className='truncate text-xs text-fg-subtle'>{note}</span>
    </Flex>
    <SyntaxHighlighter language='json' classNames='dx-grow text-[11px]'>
      {compact(data)}
    </SyntaxHighlighter>
  </Flex>
);

/** The employee whose object is shown. */
const EXAMPLE = 'emp_omar';

/** The directory's mapping of its one table of people, as it is written in the mount. */
const DIRECTORY_SNIPPET = {
  mount: DIRECTORY_MOUNT.name,
  tag: DIRECTORY_MOUNT.tag,
  source: DIRECTORY_MOUNT.source,
  ...DIRECTORY_MOUNT.types.find(({ table }) => table === 'people'),
};

/** GitHub's mapping of its table of users, which names no column of any other system. */
const GITHUB_SNIPPET = {
  mount: GITHUB_MOUNT.name,
  tag: GITHUB_MOUNT.tag,
  source: GITHUB_MOUNT.source,
  ...GITHUB_MOUNT.facets?.find(({ table }) => table === 'users'),
};

/**
 * Two mounts beside the one object they make: the directory maps its `people` table to Person with a key for every
 * system, and GitHub, which knows nothing of the directory, gives the same Person a facet by its own key alone.
 */
export const MappingView = () => {
  const model = useLoaded(loadAccess);
  const view = useMemo(() => model && viewOf(model), [model]);
  const reader = useReaderSpace(EVERYTHING, view);
  const [person] = useQuery(
    reader?.space.db,
    Filter.foreignKeys(Person.Person, [{ source: DIRECTORY_SOURCE, id: EXAMPLE }]),
  );
  const json = useMemo(() => {
    if (!person) {
      return undefined;
    }
    const { '@meta': meta, ...rest } = Obj.toJSON(person);
    // The record of where each value came from is the item view's to show; here it would bury the facets.
    const { [Provenance.RecordAnnotation.key]: _, ...annotations } = meta?.annotations ?? {};
    return { ...rest, '@meta': { ...meta, annotations } };
  }, [person]);

  if (!json) {
    return <Loading data={{ mapping: 'loading' }} />;
  }
  return (
    <div className='dx-fill grid grid-cols-3 overflow-hidden' data-testid='company.mapping'>
      <Pane
        title='Directory mount'
        note='people → Person, with a key for every system'
        icon={DIRECTORY_MOUNT.icon}
        data={DIRECTORY_SNIPPET}
        testId='company.mapping.directory'
      />
      <Pane
        title='GitHub mount'
        note='users → a facet of Person, by its own key'
        icon={GITHUB_MOUNT.icon}
        data={GITHUB_SNIPPET}
        testId='company.mapping.github'
      />
      <Pane
        title='The Person they make'
        note='one object: keys in meta.keys, facets in meta.annotations'
        icon='ph--user--regular'
        data={json}
        testId='company.mapping.person'
      />
    </div>
  );
};
