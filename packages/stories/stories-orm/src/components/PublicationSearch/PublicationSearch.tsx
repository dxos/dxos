//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { Obj, Type } from '@dxos/echo';
import { type Projection } from '@dxos/echo-orm';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { Listbox } from '@dxos/react-ui-list';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import {
  type PublicationSearch as CompiledSearch,
  type SuggestNames,
  compilePublications,
  publicationPredicates,
  suggestNames,
} from '../../search/index.ts';
import {
  type Annotations,
  AnnotationsContext,
  DetailForm,
  FadedBody,
  LoadingRow,
  QueryStatus,
  type RunQuery,
  SELECTED_ROW,
  StarButton,
  StatusRow,
  describeEmpty,
  formatCount,
  styleOf,
  usePagedQuery,
  useStarredIds,
} from '../OrmBrowser/index.ts';
import { PredicateSearch, parseSearch } from '../PredicateSearch/index.ts';

const WORK_STYLE = styleOf(Type.getTypename(Publication.Publication));

const NO_IDS: readonly string[] = [];

const isWork = Obj.instanceOf(Publication.Publication);

export type PublicationSearchProps = {
  /** Answers the queries: the works, and the authors and institutions a name stands for. */
  projection: Pick<Projection.Projection, 'run'>;
  /** Absent when no space keeps the stars: rows then show none, and `has:star` finds nothing. */
  annotations?: Annotations;
  /** Searches to start from, shown under the box. */
  examples?: readonly string[];
  /** How long typing must pause before a search or a name lookup is sent. */
  debounceMs?: number;
  /** What answers the queries, for the time it takes in the status row. */
  engine?: string;
};

/**
 * Searches publications by words and predicates in one box. The list holds the rows of the search as written, and
 * nothing else: a search that cannot be asked in full shows its error and no rows.
 */
export const PublicationSearch = ({
  projection,
  annotations,
  examples = [],
  debounceMs = 150,
  engine = 'API',
}: PublicationSearchProps) => {
  // A new key replaces the text of the box, which otherwise owns it.
  const [box, setBox] = useState({ key: 0, text: '' });
  const [draft, setDraft] = useState('');
  const [text, setText] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setText(draft), debounceMs);
    return () => clearTimeout(timer);
  }, [draft, debounceMs]);

  const suggest = useCallback<SuggestNames>(
    (kind, prefix) => EffectEx.runPromise(suggestNames(projection, kind, prefix)),
    [projection],
  );
  const predicates = useMemo(() => publicationPredicates(suggest), [suggest]);
  const parsed = useMemo(() => parseSearch(text, predicates), [text, predicates]);

  const starredIds = useStarredIds(annotations);
  // Left out while no `has:` reads them, so a star set then does not ask the list again.
  const filterIds = parsed.predicates.some(({ name }) => name === 'has') ? starredIds : NO_IDS;

  const [search, setSearch] = useState<CompiledSearch>();
  useEffect(() => {
    setSearch(undefined);
    const fiber = Effect.runFork(
      compilePublications(parsed, { projection, starredIds: filterIds }).pipe(
        Effect.tap((compiled) => Effect.sync(() => setSearch(compiled))),
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [parsed, projection, filterIds]);

  const runQuery = useCallback<RunQuery>(
    (query, request, signal) => EffectEx.runPromise(projection.run(query.ast, request), { signal }),
    [projection],
  );
  const works = usePagedQuery(runQuery, search?.query, isWork);

  // The object is held, not its id: another search can drop it from the list while its detail stays open.
  const [selected, setSelected] = useState<Publication.Publication>();
  const items = useMemo(
    () =>
      works.objects.map((work) => ({
        value: work.id,
        work,
        label: work.title ?? work.id,
        icon: WORK_STYLE.icon,
        description: `${work.year} · ${formatCount(work.citations)} citations`,
      })),
    [works.objects],
  );

  const problems = search ? [...search.errors, ...search.failures] : [];
  const empty = !search
    ? 'Looking up names…'
    : search.errors.length > 0
      ? 'The search is in error, so it has no rows.'
      : search.failures.length > 0
        ? 'A name could not be looked up, so there are no rows.'
        : (search.empty ?? describeEmpty(works, 'No publications match.'));

  return (
    <AnnotationsContext.Provider value={annotations}>
      <Layout.Grid cols={[7, 5]} grow classNames='divide-x divide-separator'>
        <Panel.Root>
          <Panel.Header>
            <Layout.Flex column classNames='px-3 pt-2'>
              <PredicateSearch
                key={box.key}
                predicates={predicates}
                initialValue={box.text}
                placeholder='Search publications: words, title: author: organization: year: citations: has:star'
                debounceMs={debounceMs}
                autoFocus
                onChange={setDraft}
                onSubmit={setText}
                testId='search.box'
              />
              <Toolbar.Root>
                {examples.map((example) => (
                  <Button.Root
                    key={example}
                    variant='ghost'
                    label={example}
                    data-testid='search.example'
                    onClick={() => {
                      setBox(({ key }) => ({ key: key + 1, text: example }));
                      setDraft(example);
                      setText(example);
                    }}
                  />
                ))}
              </Toolbar.Root>
            </Layout.Flex>
          </Panel.Header>
          <FadedBody>
            <Listbox.Root
              items={items}
              // Rows are mounted only near the view; `measured` because the loading row is shorter than the rest.
              virtual='measured'
              value={selected?.id ?? ''}
              onValueChange={(id: string) => setSelected(works.objects.find((work) => work.id === id))}
              onDeselect={() => setSelected(undefined)}
            >
              <Listbox.Viewport>
                <Listbox.Content aria-label='Publications' data-testid='search.results'>
                  {items.map((item) => (
                    <Listbox.Item
                      key={item.value}
                      id={item.value}
                      classNames={item.value === selected?.id && SELECTED_ROW}
                    >
                      <Listbox.ItemIcon hue={WORK_STYLE.hue} />
                      <Listbox.ItemText />
                      <Listbox.ItemDescription />
                      <StarButton object={item.work} name={item.label} />
                    </Listbox.Item>
                  ))}
                  {works.hasMore && <LoadingRow key='loading' cursor={works.next} onReached={works.loadMore} />}
                </Listbox.Content>
              </Listbox.Viewport>
              <Listbox.Empty>{empty}</Listbox.Empty>
            </Listbox.Root>
          </FadedBody>
          <Panel.Footer>
            {problems.length > 0 ? (
              <StatusRow role='alert' data-testid='search.errors'>
                {problems.join(' · ')}
              </StatusRow>
            ) : !search?.query ? (
              <StatusRow role='status' data-testid='search.idle'>
                {search ? `0 rows · ${search.empty}` : 'Looking up names…'}
              </StatusRow>
            ) : (
              <QueryStatus paged={works} engine={engine} cuts={search.cuts} />
            )}
          </Panel.Footer>
        </Panel.Root>
        <DetailForm detail={selected} document={selected && { url: selected.pdf }} none='Select a publication' />
      </Layout.Grid>
    </AnnotationsContext.Provider>
  );
};
