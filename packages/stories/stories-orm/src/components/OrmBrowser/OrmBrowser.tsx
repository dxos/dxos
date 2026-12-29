//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Filter, Obj, Order, Query } from '@dxos/echo';
import { Order as SalesOrder } from '@dxos/echo-orm/testing';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { Listbox } from '@dxos/react-ui-list';
import { Masonry } from '@dxos/react-ui-masonry';
import { SearchList } from '@dxos/react-ui-search';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Menu from '@dxos/react-ui/Menu';
import * as Panel from '@dxos/react-ui/Panel';
import * as Splitter from '@dxos/react-ui/Splitter';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Organization, Person } from '@dxos/types';

import {
  type Annotations,
  AnnotationsContext,
  LabelMenuItems,
  LabelTags,
  StarButton,
  useAnnotations,
  useStarredIds,
} from './annotations.tsx';
import { type Detail, DetailForm, type Notes } from './DetailForm.tsx';
import { FadedBody } from './FadedBody.tsx';
import {
  LoadingRow,
  type PagedQuery,
  QueryStatus,
  type RunQuery,
  StatusRow,
  describeEmpty,
  usePagedQuery,
} from './paging.tsx';
import { ORGANIZATION_STYLE, PERSON_STYLE, SELECTED_ROW, describe, formatCount, styleOf } from './styles.ts';

/**
 * The organization rows carry half of the masonry's default gap (0.75rem) on each side, on top of the row's own inset,
 * so both lists space their cards alike. The card, not the square row round it, shows the keyboard's place.
 */
const LIST_ROW =
  'px-1 py-1.5 bg-transparent! before:hidden! [&:is(:hover,[data-highlighted])>.dx-card:not([data-selected])]:bg-hover-surface';
const LIST_EDGE = 'py-1.5';

/** Wide enough that a person card fills its column as an organization card fills its row. */
const LIST_MAX_COLUMN = 48;

/** The inset of a card from its column's edge, which both search rows take. */
const SEARCH_INSET = 'px-3';

/** The share of the middle column's height the lower list starts with. */
const RECORDS_SHARE = 0.4;

/** What a space holds of one type: rows a mount maps, how many are live objects, and replicated objects. */
export type SpaceTypeStats = {
  typename: string;
  /** The foreign table, when a mount maps the type. */
  table?: string;
  rows?: number;
  cached?: number;
  /** Objects of the type the space replicates; absent when no space is mounted. */
  replicated?: number;
};

/** The list under the people: what their organization leads to, or what the people themselves do. */
export type RecordList = {
  title: string;
  /** Text of the list once its query has found nothing. */
  none: string;
  query:
    | { by: 'organization'; of: (organization: Organization.Organization) => Query.Query<Obj.Unknown> }
    /** Asked with the selected person alone, or else with the first page of the people listed. */
    | { by: 'people'; of: (people: readonly Person.Person[]) => Query.Query<Obj.Unknown> };
  /** The two texts of a row; undefined for an object that is not one of the list's. */
  describe: (object: Obj.Unknown) => { label: string; details: string[] } | undefined;
  /** Each row has a star, where the browser has annotations. */
  starrable?: boolean;
  /** Makes the rows selectable: the detail shows the selected record, over the PDF at this address if it has one. */
  pdfOf?: (record: Obj.Unknown) => string | undefined;
};

const STATS_INTERVAL_MS = 2_000;

export type OrmBrowserProps = {
  runQuery: RunQuery;
  /** Counts for the metadata column; read again as queries run and on an interval, since objects are collected. */
  loadStats?: () => Promise<SpaceTypeStats[]>;
  /** Absent when no space is mounted: rows then show no stars or labels. */
  annotations?: Annotations;
  /** Absent when no space is mounted: the detail then has no notes. */
  notes?: Notes;
  /** Names the source over the first column when there are no `loadStats` to show a tab for. */
  title?: string;
  /** The people of an organization, for a source that does not follow the refs to a row. */
  peopleOf?: (organization: Organization.Organization) => Query.Query<Person.Person>;
  /** The list under the people; the orders of the organization's people when absent. */
  records?: RecordList;
  /** What answers the queries, for the time it takes in the status rows. */
  engine?: string;
  /** How long typing must pause before a search is sent. */
  searchDebounceMs?: number;
};

const referencing = (organization: Organization.Organization): Query.Query<Person.Person> =>
  Query.select(Filter.id(organization.id)).referencedBy(Person.Person, 'organization');

const isOrganization = Obj.instanceOf(Organization.Organization);
const isPerson = Obj.instanceOf(Person.Person);
const isWork = Obj.instanceOf(Publication.Publication);
const isRecord = (object: Obj.Unknown): object is Obj.Unknown => true;

type SpaceMetadataProps = {
  loadStats: () => Promise<SpaceTypeStats[]>;
  /** Changes when a query has run, so the counts are read again at once. */
  revision: number;
  /** The column's first row, which the search view shows too. */
  header: ReactNode;
};

/** The types of the space, with what each holds: rows in the source, live objects, and replicated objects. */
const SpaceMetadata = ({ loadStats, revision, header }: SpaceMetadataProps) => {
  const [stats, setStats] = useState<SpaceTypeStats[]>([]);
  useEffect(() => {
    let current = true;
    const read = () =>
      loadStats().then(
        (next) => current && setStats(next),
        () => undefined,
      );
    void read();
    const timer = setInterval(read, STATS_INTERVAL_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [loadStats, revision]);

  const sum = (pick: (entry: SpaceTypeStats) => number | undefined) =>
    stats.reduce((total, entry) => total + (pick(entry) ?? 0), 0);
  const items = useMemo(
    () =>
      stats.map((entry) => ({
        value: entry.typename,
        label: entry.table ? `${entry.typename} (${entry.table})` : entry.typename,
        icon: styleOf(entry.typename).icon,
        description: [
          entry.rows !== undefined && `${formatCount(entry.rows)} rows`,
          entry.cached !== undefined && `${formatCount(entry.cached)} cached`,
          entry.replicated !== undefined && `${formatCount(entry.replicated)} replicated`,
        ]
          .filter(Boolean)
          .join(' · '),
      })),
    [stats],
  );

  return (
    <Panel.Root>
      <Panel.Header>{header}</Panel.Header>
      <Panel.Body>
        <Listbox.Root items={items}>
          <Listbox.Viewport>
            <Listbox.Content aria-label='Types' data-testid='orm.metadata'>
              {items.map((item) => (
                <Listbox.Item key={item.value} id={item.value}>
                  <Listbox.ItemIcon hue={styleOf(item.value).hue} />
                  <Listbox.ItemText />
                  <Listbox.ItemDescription />
                </Listbox.Item>
              ))}
            </Listbox.Content>
          </Listbox.Viewport>
        </Listbox.Root>
      </Panel.Body>
      <Panel.Footer>
        <StatusRow data-testid='orm.metadata.summary'>
          {formatCount(stats.length)} types · {formatCount(sum((entry) => entry.rows))} rows ·{' '}
          {formatCount(sum((entry) => entry.cached))} cached · {formatCount(sum((entry) => entry.replicated))}{' '}
          replicated
        </StatusRow>
      </Panel.Footer>
    </Panel.Root>
  );
};

/** A person as a card: the title row carries the star and the label menu. */
const PersonTile = ({ data: person }: { data: Person.Person }) => {
  const { enabled, starred, labels, toggleStar } = useAnnotations(person);
  const name = person.fullName ?? person.id;
  const role = describe(person, [person.jobTitle, person.department]);
  const email = person.emails?.[0]?.value;
  return (
    <Card.Root grid size='sm' data-testid='orm.person'>
      <Card.Header>
        <Layout.Block>
          <Icon.Icon icon={starred ? 'ph--star--fill' : PERSON_STYLE.icon} hue={PERSON_STYLE.hue} />
        </Layout.Block>
        <Card.Title>{name}</Card.Title>
        {enabled && (
          <Card.Menu label={`Actions for ${name}`}>
            <Menu.Item
              item={{ value: 'star', label: starred ? 'Remove star' : 'Star', icon: 'ph--star--regular' }}
              onClick={toggleStar}
            />
            <LabelMenuItems object={person} />
          </Card.Menu>
        )}
      </Card.Header>
      {role && (
        <Card.Row icon='ph--briefcase--regular'>
          <Card.Text variant='muted'>{role}</Card.Text>
        </Card.Row>
      )}
      {email && (
        <Card.Row icon='ph--envelope-simple--regular'>
          <Card.Text variant='muted'>{email}</Card.Text>
        </Card.Row>
      )}
      {labels.length > 0 && (
        <Card.Row icon='ph--tag--regular'>
          <Layout.Flex gap='xs' wrap>
            <LabelTags object={person} />
          </Layout.Flex>
        </Card.Row>
      )}
    </Card.Root>
  );
};

/** An organization as a card in the master list: the list row around it carries selection and the keys. */
const OrganizationCard = ({ organization, selected }: OrganizationHeaderProps & { selected: boolean }) => {
  const { labels } = useAnnotations(organization);
  const name = organization.name ?? organization.id;
  return (
    // `full` gives the card the row's whole width, where a row otherwise places its parts in columns.
    <Card.Root grid size='sm' selected={selected} data-place='full' data-testid='orm.organization.card'>
      <Card.Header>
        <Layout.Block>
          <Icon.Icon icon={ORGANIZATION_STYLE.icon} hue={ORGANIZATION_STYLE.hue} />
        </Layout.Block>
        <Card.Title>{name}</Card.Title>
        <StarButton object={organization} name={name} />
      </Card.Header>
      {organization.status && (
        <Card.Row icon='ph--flag--regular'>
          <Card.Text variant='muted'>{organization.status}</Card.Text>
        </Card.Row>
      )}
      {organization.website && (
        <Card.Row icon='ph--globe--regular'>
          <Card.Text variant='muted'>{organization.website}</Card.Text>
        </Card.Row>
      )}
      {labels.length > 0 && (
        <Card.Row icon='ph--tag--regular'>
          <Layout.Flex gap='xs' wrap>
            <LabelTags object={organization} />
          </Layout.Flex>
        </Card.Row>
      )}
    </Card.Root>
  );
};

type OrganizationHeaderProps = {
  organization: Organization.Organization;
};

/** The selected organization over its people: its fields, labels, star and the menu that sets labels. */
const OrganizationHeader = ({ organization }: OrganizationHeaderProps) => {
  const { enabled } = useAnnotations(organization);
  const name = organization.name ?? organization.id;
  return (
    <Toolbar.Root data-testid='orm.organization'>
      <Layout.Block>
        <Icon.Icon icon={ORGANIZATION_STYLE.icon} hue={ORGANIZATION_STYLE.hue} />
      </Layout.Block>
      <Toolbar.Text classNames='px-0'>
        {describe(organization, [name, organization.status, organization.website])}
      </Toolbar.Text>
      <LabelTags object={organization} inset />
      <StarButton object={organization} name={name} />
      {enabled && (
        <Menu.Root>
          <Menu.Trigger asChild>
            <Button.Root variant='ghost' iconOnly icon='ph--tag--regular' label={`Labels for ${name}`} />
          </Menu.Trigger>
          <Menu.Content>
            <LabelMenuItems object={organization} />
          </Menu.Content>
        </Menu.Root>
      )}
    </Toolbar.Root>
  );
};

const formatCurrency = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** The orders of the selected organization's people, which another database holds. */
const ORDERS: RecordList = {
  title: 'Orders',
  none: 'No orders.',
  query: {
    by: 'organization',
    of: (organization) =>
      Query.select(Filter.id(organization.id))
        .referencedBy(Person.Person, 'organization')
        .referencedBy(SalesOrder, 'contact')
        .orderBy(Order.property('placedAt', 'desc')),
  },
  describe: (object) =>
    Obj.instanceOf(SalesOrder, object)
      ? {
          // The order number is the row's key, which the mapping keeps in meta rather than in a field.
          label: Obj.getMeta(object).keys[0]?.id ?? object.id,
          details: [formatCurrency(object.total), object.state],
        }
      : undefined,
};

type RecordListPanelProps = {
  list: RecordList;
  /** Whose records these are, where that is not the organization's people as a whole. */
  scope?: string;
  records: PagedQuery<Obj.Unknown>;
  engine: string;
  /** Text of the list when it holds no record. */
  empty: string;
  selectedId?: string;
  /** Called with nothing when the selected record is pressed again. */
  onSelect: (record?: Obj.Unknown) => void;
};

const RecordListPanel = ({ list, scope, records, engine, empty, selectedId, onSelect }: RecordListPanelProps) => {
  const items = useMemo(
    () =>
      records.objects.flatMap((record) => {
        const row = list.describe(record);
        const style = styleOf(Obj.getTypename(record) ?? '');
        return row
          ? [
              {
                value: record.id,
                record,
                label: row.label,
                icon: style.icon,
                hue: style.hue,
                description: describe(record, row.details),
              },
            ]
          : [];
      }),
    [list, records.objects],
  );
  return (
    <Panel.Root>
      <Panel.Header>
        <Layout.Flex classNames='p-2 text-sm text-fg-muted' data-testid='orm.records.title'>
          {[list.title, scope].filter(Boolean).join(' of ')}
        </Layout.Flex>
      </Panel.Header>
      <Panel.Body>
        <Listbox.Root
          items={items}
          {...(list.pdfOf && {
            value: selectedId ?? '',
            onValueChange: (id: string) => onSelect(records.objects.find((record) => record.id === id)),
            onDeselect: () => onSelect(undefined),
          })}
        >
          <Listbox.Viewport>
            <Listbox.Content aria-label={list.title} data-testid='orm.records'>
              {items.map((item) => (
                <Listbox.Item key={item.value} id={item.value} classNames={item.value === selectedId && SELECTED_ROW}>
                  <Listbox.ItemIcon hue={item.hue} />
                  <Listbox.ItemText />
                  <Listbox.ItemDescription />
                  {list.starrable && <StarButton object={item.record} name={item.label} />}
                </Listbox.Item>
              ))}
            </Listbox.Content>
          </Listbox.Viewport>
          <Listbox.Empty>{empty}</Listbox.Empty>
        </Listbox.Root>
      </Panel.Body>
      <Panel.Footer>
        <QueryStatus paged={records} engine={engine} pager />
      </Panel.Footer>
    </Panel.Root>
  );
};

/**
 * Master-detail browser over mounted databases: organizations in a list on the left; on the right the people who
 * reference the selected organization as cards, over their records. Each is one ECHO query, fetched a page at a time.
 */
export const OrmBrowser = ({
  runQuery,
  loadStats,
  annotations,
  notes,
  title = 'Organizations',
  peopleOf = referencing,
  records: recordList = ORDERS,
  engine = 'SQL',
  searchDebounceMs,
}: OrmBrowserProps) => {
  const [organizationText, setOrganizationText] = useState('');
  const [personText, setPersonText] = useState('');
  // The object is held, not its id: a search can drop it from the list while its detail stays open.
  const [selected, setSelected] = useState<Organization.Organization>();
  const selectedId = selected?.id;

  // The splitter sizes a pane in rem, so the 40% the records start with is measured from the column once.
  const detailRef = useRef<HTMLDivElement>(null);
  const [recordsSize, setRecordsSize] = useState<number>();
  useLayoutEffect(() => {
    const element = detailRef.current;
    if (element) {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      setRecordsSize((element.clientHeight * RECORDS_SHARE) / rem);
    }
  }, []);

  const [starredOnly, setStarredOnly] = useState(false);
  const [view, setView] = useState('search');
  const [detail, setDetail] = useState<Detail>();
  // Apart from `detail`, which says whose records are listed and must outlast a press on one of them.
  const [work, setWork] = useState<Publication.Publication>();
  const starredIds = useStarredIds(annotations);
  // Undefined while the filter is off, so a star set then does not rebuild the query and reload the list.
  const filterIds = starredOnly ? starredIds : undefined;

  const organizationQuery = useMemo(() => {
    // The stars live in the space's tag index, so the filter reaches the mounted database as a list of ids.
    if (filterIds?.length === 0) {
      return undefined;
    }
    const base = Query.select(Filter.type(Organization.Organization));
    const starred = filterIds ? base.select(Filter.id(...filterIds)) : base;
    const filtered = organizationText ? starred.select(Filter.text(organizationText)) : starred;
    return filtered.orderBy(Order.property('name', 'asc'));
  }, [organizationText, filterIds]);
  const organizations = usePagedQuery(runQuery, organizationQuery, isOrganization);

  const personQuery = useMemo(() => {
    if (!selected) {
      return undefined;
    }
    const base = peopleOf(selected);
    const filtered = personText ? base.select(Filter.text(personText)) : base;
    return filtered.orderBy(Order.property('fullName', 'asc'));
  }, [peopleOf, selected, personText]);
  const people = usePagedQuery(runQuery, personQuery, isPerson);

  const person = isPerson(detail) ? detail : undefined;
  // Held to the first page, so that the next page of people does not start the list below again.
  const subjects = useMemo(() => (person ? [person] : people.first), [person, people.first]);
  const byOrganization = recordList.query.by === 'organization' ? selected : undefined;
  const byPeople = recordList.query.by === 'people' && selected && subjects.length > 0 ? subjects : undefined;
  const recordQuery = useMemo(() => {
    const { query } = recordList;
    if (query.by === 'organization') {
      return byOrganization && query.of(byOrganization);
    }
    return byPeople && query.of(byPeople);
  }, [recordList, byOrganization, byPeople]);
  const records = usePagedQuery(runQuery, recordQuery, isRecord);
  const scope = !byPeople
    ? undefined
    : person
      ? (person.fullName ?? person.id)
      : `the ${people.hasMore || people.objects.length > people.first.length ? 'first ' : ''}${formatCount(byPeople.length)} people listed`;

  const options = useMemo(
    () =>
      organizations.objects.map((organization) => ({
        value: organization.id,
        label: organization.name ?? organization.id,
        icon: ORGANIZATION_STYLE.icon,
        description: describe(organization, [organization.status, organization.website]),
      })),
    [organizations.objects],
  );

  const select = (id: string) => {
    // A second press on the selected organization clears it.
    const next = id === selectedId ? undefined : organizations.objects.find((organization) => organization.id === id);
    if (next || id === selectedId) {
      setDetail(next);
      setWork(undefined);
      setSelected(next);
      setPersonText('');
    }
  };

  const tabs = loadStats ? (
    <Toolbar.Root>
      <Toolbar.ToggleGroup
        type='single'
        aria-label='View'
        value={view}
        // A press on the pressed tab reports no value, and one view is always shown.
        onValueChange={(value) => value && setView(value)}
      >
        <ToggleGroup.Item value='search' label='Search' data-testid='orm.tab.search' />
        <ToggleGroup.Item value='stats' label='Stats' data-testid='orm.tab.stats' />
      </Toolbar.ToggleGroup>
    </Toolbar.Root>
  ) : (
    <Toolbar.Root>
      <Toolbar.Text data-testid='orm.title'>{title}</Toolbar.Text>
    </Toolbar.Root>
  );
  const personProps = useCallback(
    (id: string) => ({
      'aria-selected': detail?.id === id,
      'onActivate': () => {
        const person = people.objects.find((candidate) => candidate.id === id);
        if (person) {
          setDetail((previous) => (previous?.id === id ? selected : person));
          setWork(undefined);
        }
      },
    }),
    [people.objects, selected, detail],
  );

  return (
    <AnnotationsContext.Provider value={annotations}>
      <Layout.Grid cols={[3, 5, 4]} grow classNames='divide-x divide-separator'>
        {view === 'stats' && loadStats ? (
          <SpaceMetadata
            loadStats={loadStats}
            revision={organizations.objects.length + people.objects.length + records.objects.length}
            header={tabs}
          />
        ) : (
          <SearchList.Root defaultValue={organizationText} debounceMs={searchDebounceMs} onSearch={setOrganizationText}>
            <Panel.Root>
              <Panel.Header>
                <Layout.Flex column>
                  {tabs}
                  {/* Inset as the cards are, so the filter star stands over the cards' stars. */}
                  <Layout.Flex column grow={false} classNames={SEARCH_INSET}>
                    <SearchList.Input
                      placeholder='Search organizations'
                      end={
                        annotations && (
                          <Button.Root
                            variant='ghost'
                            iconOnly
                            icon={starredOnly ? 'ph--star--fill' : 'ph--star--regular'}
                            label={starredOnly ? 'Show all organizations' : 'Show starred organizations'}
                            aria-pressed={starredOnly}
                            data-testid='orm.starred-only'
                            onClick={() => setStarredOnly((value) => !value)}
                          />
                        )
                      }
                    />
                  </Layout.Flex>
                </Layout.Flex>
              </Panel.Header>
              <FadedBody>
                <Listbox.Root
                  items={options}
                  // Rows are mounted only near the view; `measured` because the loading row is shorter than the rest.
                  virtual='measured'
                  // The card's border shows the selection, so `LIST_ROW` hides the row's own ring and fill.
                  value={selectedId ?? ''}
                  onValueChange={select}
                  onDeselect={() => selectedId && select(selectedId)}
                >
                  <Listbox.Viewport>
                    <Listbox.Content classNames={LIST_EDGE} aria-label='Organizations' data-testid='orm.organizations'>
                      {organizations.objects.map((organization) => (
                        <Listbox.Item key={organization.id} id={organization.id} classNames={LIST_ROW}>
                          <OrganizationCard organization={organization} selected={organization.id === selectedId} />
                        </Listbox.Item>
                      ))}
                      {organizations.hasMore && (
                        <LoadingRow key='loading' cursor={organizations.next} onReached={organizations.loadMore} />
                      )}
                    </Listbox.Content>
                  </Listbox.Viewport>
                  <Listbox.Empty>{describeEmpty(organizations, 'No organizations match.')}</Listbox.Empty>
                </Listbox.Root>
              </FadedBody>
              <Panel.Footer>
                <QueryStatus paged={organizations} engine={engine} />
              </Panel.Footer>
            </Panel.Root>
          </SearchList.Root>
        )}

        <Splitter.Root
          orientation='vertical'
          anchor='end'
          resizable
          minSize={8}
          size={recordsSize}
          onSizeChange={setRecordsSize}
          ref={detailRef}
        >
          <Splitter.Panel position='start'>
            <SearchList.Root key={selectedId} debounceMs={searchDebounceMs} onSearch={setPersonText}>
              <Panel.Root>
                <Panel.Header>
                  <Layout.Flex column>
                    {selected ? (
                      <OrganizationHeader organization={selected} />
                    ) : (
                      <Toolbar.Root>
                        <Toolbar.Text classNames='text-fg-muted'>Select an organization</Toolbar.Text>
                      </Toolbar.Root>
                    )}
                    <Layout.Flex column grow={false} classNames={SEARCH_INSET}>
                      <SearchList.Input placeholder='Search people' disabled={!selected} />
                    </Layout.Flex>
                  </Layout.Flex>
                </Panel.Header>
                <FadedBody>
                  <Masonry.Root Tile={PersonTile} maxColumnWidth={LIST_MAX_COLUMN}>
                    <Masonry.Content>
                      <Masonry.Viewport
                        items={people.objects}
                        getId={(person) => person.id}
                        // The grid moves focus with the arrow keys and draws the selected tile's ring; a click or Enter selects.
                        itemProps={personProps}
                        // The ring is as wide as the border of a selected organization card.
                        classNames='[--dx-focus-ring-width:1px]'
                      />
                    </Masonry.Content>
                  </Masonry.Root>
                </FadedBody>
                <Panel.Footer>
                  <QueryStatus paged={people} engine={engine} pager />
                </Panel.Footer>
              </Panel.Root>
            </SearchList.Root>
          </Splitter.Panel>
          <Splitter.ResizeTrigger aria-label={`Resize ${recordList.title.toLowerCase()}`} />
          <Splitter.Panel position='end'>
            <RecordListPanel
              list={recordList}
              scope={scope}
              records={records}
              engine={engine}
              selectedId={work?.id}
              onSelect={(record) => setWork(isWork(record) ? record : undefined)}
              // With no people there is no query, so what the people's list says holds here too.
              empty={
                selected ? describeEmpty(recordQuery ? records : people, recordList.none) : 'Select an organization.'
              }
            />
          </Splitter.Panel>
        </Splitter.Root>
        <DetailForm
          detail={work ?? detail}
          employer={selected}
          notes={notes}
          document={work && { url: recordList.pdfOf?.(work) }}
        />
      </Layout.Grid>
    </AnnotationsContext.Provider>
  );
};
