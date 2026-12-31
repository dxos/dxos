//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type ReactNode, useCallback, useEffect, useState } from 'react';

import { type Type } from '@dxos/echo';
import * as Panel from '@dxos/react-ui/Panel';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import {
  type BrowserSource,
  ObjectBrowser,
  type ObjectBrowserProps,
  SchemaBrowser,
  type SchemaBrowserProps,
} from '../components/index.ts';
import { PlankLayout } from './PlankLayout.tsx';

/** The views every source has; a story adds its own with `tabs`. */
export type SourceView = 'schema' | 'browser';

/** A view a story adds after the schema and the browser, or a companion beside them. */
export type SourceTab = {
  value: string;
  label: string;
  content: ReactNode;
};

export type SourceLayoutProps = {
  source: BrowserSource;
  /** The types the schema draws. */
  types: Type.AnyEntity[];
  /** The type the browser opens on, until a box of the schema opens another. */
  typename?: string;
  /** The view shown first: `schema`, `browser`, or the value of a tab. */
  defaultView?: string;
  /** Views after the schema and the browser. */
  tabs?: readonly SourceTab[];
  /** Beside the views, at the start. */
  aside?: ReactNode;
  /** Beside the views, at the end, behind tabs as the app shows the companions of a plank. */
  companions?: readonly SourceTab[];
  /** The companion shown first; the first of them when unset. */
  defaultCompanion?: string;
  /** Under the views. */
  status?: ReactNode;
} & Pick<ObjectBrowserProps, 'limit' | 'searchDebounceMs'> &
  Pick<SchemaBrowserProps, 'selected' | 'onSelect'>;

/**
 * The views of a source as a story shows them: a toolbar of tabs over the schema and the column browser, where a box
 * of the schema opens the browser at its type, with panes beside them as the app has a sidebar and a companion.
 */
export const SourceLayout = ({
  source,
  types,
  typename: typenameProp,
  defaultView = 'browser',
  tabs = [],
  aside,
  companions = [],
  defaultCompanion,
  status,
  selected,
  onSelect,
  limit,
  searchDebounceMs,
}: SourceLayoutProps) => {
  const counts = useAtomValue(source.counts);
  const [view, setView] = useState(defaultView);
  const [companion, setCompanion] = useState(defaultCompanion ?? companions[0]?.value);
  const [typename, setTypename] = useState(typenameProp);
  useEffect(() => setTypename(typenameProp), [typenameProp]);
  const handleOpen = useCallback((typename: string) => {
    setTypename(typename);
    setView('browser');
  }, []);

  const views = (
    <Tabs.Root asChild value={view} onValueChange={setView}>
      <Panel.Root>
        <Panel.Header>
          <Toolbar.Root>
            <Tabs.List aria-label='View'>
              <Tabs.Trigger value='schema' label='Ontology' data-testid='source-layout.tab.schema' />
              <Tabs.Trigger value='browser' label='Browser' data-testid='source-layout.tab.browser' />
              {tabs.map(({ value, label }) => (
                <Tabs.Trigger key={value} value={value} label={label} data-testid={`source-layout.tab.${value}`} />
              ))}
            </Tabs.List>
          </Toolbar.Root>
        </Panel.Header>
        <Panel.Body>
          <Tabs.Content value='schema' classNames='contents'>
            <SchemaBrowser
              classNames='h-full'
              types={types}
              counts={counts}
              selected={selected}
              onSelect={onSelect}
              onOpen={handleOpen}
            />
          </Tabs.Content>
          <Tabs.Content value='browser' classNames='contents'>
            <ObjectBrowser
              classNames='h-full'
              source={source}
              typename={typename}
              limit={limit}
              searchDebounceMs={searchDebounceMs}
            />
          </Tabs.Content>
          {tabs.map(({ value, content }) => (
            <Tabs.Content key={value} value={value} classNames='contents'>
              {content}
            </Tabs.Content>
          ))}
        </Panel.Body>
        {status && <Panel.Footer classNames='border-t border-separator'>{status}</Panel.Footer>}
      </Panel.Root>
    </Tabs.Root>
  );

  const hasCompanions = companions.length > 0;
  if (!aside && !hasCompanions) {
    return views;
  }

  return (
    <PlankLayout
      aside={aside}
      companion={
        hasCompanions && (
          <Tabs.Root asChild value={companion} onValueChange={setCompanion}>
            <Panel.Root data-testid='source-layout.companions'>
              <Panel.Header>
                <Toolbar.Root>
                  <Tabs.List aria-label='Companion'>
                    {companions.map(({ value, label }) => (
                      <Tabs.Trigger
                        key={value}
                        value={value}
                        label={label}
                        data-testid={`source-layout.companion.${value}`}
                      />
                    ))}
                  </Tabs.List>
                </Toolbar.Root>
              </Panel.Header>
              <Panel.Body>
                {companions.map(({ value, content }) => (
                  <Tabs.Content key={value} value={value} classNames='contents'>
                    {content}
                  </Tabs.Content>
                ))}
              </Panel.Body>
            </Panel.Root>
          </Tabs.Root>
        )
      }
    >
      {views}
    </PlankLayout>
  );
};
