//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, {
  type PropsWithChildren,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { Filter, Obj, Order, Query, Type } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { Product, Order as SalesOrder, Work } from '@dxos/echo-orm/testing';
import { proxyFetchLegacy } from '@dxos/edge-client/cors-proxy';
import { Form, type FormFieldMap, InputEditor } from '@dxos/react-ui-form';
import { Listbox } from '@dxos/react-ui-list';
import { Masonry } from '@dxos/react-ui-masonry';
import { SearchList } from '@dxos/react-ui-search';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as Menu from '@dxos/react-ui/Menu';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollContainer from '@dxos/react-ui/ScrollContainer';
import * as Splitter from '@dxos/react-ui/Splitter';
import * as Tag from '@dxos/react-ui/Tag';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Tagging, TagIndex, type Text } from '@dxos/schema';
import { Organization, Person } from '@dxos/types';
import {
  type DataExtensionsProps,
  createDataExtensions,
  createMarkdownExtensions,
  decorateMarkdown,
} from '@dxos/ui-editor';

import { type PageRequest, type QueryPage } from '../../orm/index.ts';
import { type PagerState, makePager } from './pager.ts';

/**
 * The organization rows carry half of the masonry's default gap (0.75rem) on each side, on top of the row's own inset,
 * so both lists space their cards alike. The card, not the square row round it, shows the keyboard's place.
 */
const LIST_ROW =
  'px-1 py-1.5 bg-transparent! before:hidden! [&:is(:hover,[data-highlighted])>.dx-card:not([data-selected])]:bg-hover-surface';
const LIST_EDGE = 'py-1.5';

/** The ring of a selected organization card, on a row that is no card. */
const SELECTED_ROW = 'outline -outline-offset-1 outline-focus';

/** Wide enough that a person card fills its column as an organization card fills its row. */
const LIST_MAX_COLUMN = 48;

/** Short enough that the card at an edge stays readable. */
const FADE_HEIGHT = 'h-8';

/** The inset of a card from its column's edge, which both search rows take. */
const SEARCH_INSET = 'px-3';

/** The share of the middle column's height the lower list starts with. */
const RECORDS_SHARE = 0.4;

type TypeStyle = { icon: string; hue: Icon.IconHue };

/** One icon and hue for each mapped type, so an object shows its type wherever it is listed. */
const TYPE_STYLES: Record<string, TypeStyle> = {
  [Type.getTypename(Organization.Organization)]: { icon: 'ph--building-office--regular', hue: 'sky' },
  [Type.getTypename(Person.Person)]: { icon: 'ph--user--regular', hue: 'emerald' },
  [Type.getTypename(SalesOrder)]: { icon: 'ph--receipt--regular', hue: 'amber' },
  [Type.getTypename(Product)]: { icon: 'ph--package--regular', hue: 'violet' },
  [Type.getTypename(Work)]: { icon: 'ph--article--regular', hue: 'amber' },
};

const REPLICATED_STYLE: TypeStyle = { icon: 'ph--cube--regular', hue: 'neutral' };

const styleOf = (typename: string): TypeStyle => TYPE_STYLES[typename] ?? REPLICATED_STYLE;

const ORGANIZATION_STYLE = styleOf(Type.getTypename(Organization.Organization));
const PERSON_STYLE = styleOf(Type.getTypename(Person.Person));

/** Runs one page of an ECHO query against the mounted databases; the signal tells that its answer is not wanted. */
export type RunQuery = (
  query: Query.Query<Obj.Unknown>,
  request: PageRequest,
  signal?: AbortSignal,
) => Promise<QueryPage>;

/** A label a user can put on a mapped row. */
export type Label = {
  /** The URI of the label's `Tag` object. */
  uri: string;
  label: string;
  hue: Tag.TagHue;
};

/**
 * Where stars and labels on mapped rows live. A row belongs to another system's database and cannot
 * carry them, so they are memberships in a tag index the space replicates, keyed by the row's object id.
 */
export type Annotations = {
  index: TagIndex.TagIndex;
  /** The URI of the canonical starred tag. */
  starred: string;
  labels: readonly Label[];
};

/**
 * A markdown document the space keeps beside an object. A mapped row takes no new field, so the document is joined
 * to it by a relation the space stores.
 */
export type Notes = {
  find(subject: Obj.Unknown): Promise<Text.Text | undefined>;
  /** Creates the document and its relation to the subject. */
  create(subject: Obj.Unknown): Text.Text;
  /** Calls the listener when the notes of any subject change, such as when another peer adds one. */
  subscribe(listener: () => void): () => void;
  /** Who is typing and the channel that tells the other peers, so each editor shows the others' carets. */
  presence?: Pick<DataExtensionsProps<Text.Text>, 'messenger' | 'identity'>;
};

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

const AnnotationsContext = createContext<Annotations | undefined>(undefined);

const NO_TAGS = Atom.make<string[]>(() => []);
const NO_IDS = Atom.make<readonly string[]>(() => []);

/** The labels on one object, and a toggle for each tag; reads the tag index, never the object. */
const useAnnotations = (object: Obj.Unknown) => {
  const annotations = useContext(AnnotationsContext);
  const atom = useMemo(
    () => (annotations ? TagIndex.atom(annotations.index)(object.id) : NO_TAGS),
    [annotations, object.id],
  );
  const uris = useAtomValue(atom);
  const toggle = useCallback(
    (uri: string) => {
      if (!annotations) {
        return;
      }
      if (uris.includes(uri)) {
        Tagging.unset(object, uri, { index: annotations.index });
      } else {
        Tagging.set(object, uri, { index: annotations.index });
      }
    },
    [annotations, object, uris],
  );
  return {
    enabled: !!annotations,
    starred: !!annotations && uris.includes(annotations.starred),
    labels: annotations?.labels.filter((label) => uris.includes(label.uri)) ?? [],
    available: annotations?.labels ?? [],
    uris,
    toggle,
    toggleStar: () => annotations && toggle(annotations.starred),
  };
};

type PagedQuery<T extends Obj.Unknown> = PagerState<T> & {
  hasMore: boolean;
  loadMore: () => void;
};

const noop = () => {};

/** The state of a list whose query names nothing to read. */
const IDLE: PagerState<never> = { objects: [], first: [], unfit: 0, loading: false };
const getIdle = () => IDLE;
const subscribeIdle = () => noop;

/**
 * Runs `query` a page at a time: the first page whenever the query changes, the next on `loadMore`.
 * Each query has a pager of its own, so neither the rows nor the cursor of one before can show up in it.
 */
const usePagedQuery = <T extends Obj.Unknown>(
  runQuery: RunQuery,
  query: Query.Query<T> | undefined,
  isResult: (object: Obj.Unknown) => object is T,
): PagedQuery<T> => {
  const pager = useMemo(
    () => query && makePager((request, signal) => runQuery(query, request, signal), isResult),
    [runQuery, query, isResult],
  );
  const state = useSyncExternalStore<PagerState<T>>(pager?.subscribe ?? subscribeIdle, pager?.getState ?? getIdle);
  useEffect(() => {
    pager?.start();
    return pager?.close;
  }, [pager]);
  return { ...state, hasMore: state.next !== undefined, loadMore: pager?.loadMore ?? noop };
};

/** The text of a list with no rows, which says `none` only once its query has answered. */
const describeEmpty = ({ loading, error }: Pick<PagerState<Obj.Unknown>, 'loading' | 'error'>, none: string) =>
  loading ? 'Loading…' : error ? 'Not loaded.' : none;

const referencing = (organization: Organization.Organization): Query.Query<Person.Person> =>
  Query.select(Filter.id(organization.id)).referencedBy(Person.Person, 'organization');

const isOrganization = Obj.instanceOf(Organization.Organization);
const isPerson = Obj.instanceOf(Person.Person);
const isWork = Obj.instanceOf(Work);
const isRecord = (object: Obj.Unknown): object is Obj.Unknown => true;

/** A mapped row carries its foreign key in meta; an object the space replicates carries none. */
const isReplicated = (object: Obj.Unknown) => Obj.getMeta(object).keys.length === 0;

const describe = (object: Obj.Unknown, parts: (string | undefined)[]) =>
  [...parts, isReplicated(object) ? 'replicated' : undefined].filter(Boolean).join(' · ');

const formatCount = (value: number) => value.toLocaleString('en-US');

type QueryStatusProps = {
  paged: PagedQuery<Obj.Unknown>;
  engine: string;
  /** Shows a button for the next page; a list that pages as it scrolls needs none. */
  pager?: boolean;
};

/** One status row: every footer holds one, so the columns end on rows of one height. */
export const StatusRow = ({ children, ...props }: PropsWithChildren<{ 'role'?: string; 'data-testid'?: string }>) => (
  <Toolbar.Root>
    <Toolbar.Text {...props} classNames='text-xs text-fg-muted'>
      {children}
    </Toolbar.Text>
  </Toolbar.Root>
);

/** Shows what the query cost: rows loaded, query and mapping time, and what each source reported. */
const QueryStatus = ({
  paged: { objects, page, unfit, error, loading, hasMore, loadMore },
  engine,
  pager,
}: QueryStatusProps) => (
  <Toolbar.Root>
    <Toolbar.Text classNames='text-xs text-fg-muted' role={error ? 'alert' : 'status'}>
      {error ? (
        // The row cuts a long message short.
        <span title={error}>{error}</span>
      ) : page ? (
        <>
          <span data-testid='orm.status'>
            {formatCount(objects.length)}
            {hasMore && '+'} rows{unfit > 0 && ` (${formatCount(unfit)} left out)`} · {engine}{' '}
            {page.sources.reduce((total, { sqlMs }) => total + sqlMs, 0).toFixed(1)} ms · map {page.mapMs.toFixed(1)} ms
            · {formatCount(page.resident)} in memory
          </span>
          {' · '}
          <span data-testid='orm.sources'>
            {page.sources
              .map(
                ({ mount, state, sqlMs, truncated }) =>
                  `${mount}: ${state}, ${sqlMs.toFixed(1)} ms${truncated ? ', truncated' : ''}`,
              )
              .join('; ')}
          </span>
          {loading && ' · loading…'}
        </>
      ) : (
        loading && 'Loading…'
      )}
    </Toolbar.Text>
    {pager && (
      <Button.Root
        variant='ghost'
        iconOnly
        icon='ph--caret-right--regular'
        label='Next page'
        disabled={!hasMore}
        onClick={loadMore}
        data-testid='orm.next'
      />
    )}
  </Toolbar.Root>
);

/** A panel body whose list fades out at an edge it has scrolled past, so a cut card reads as more to come. */
const FadedBody = ({ children }: PropsWithChildren) => {
  const [edges, setEdges] = useState({ top: false, bottom: true });
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = bodyRef.current;
    const handleScroll = ({ target }: Event) => {
      if (target instanceof HTMLElement) {
        const top = target.scrollTop > 0;
        const bottom = target.scrollTop + target.clientHeight < target.scrollHeight - 1;
        setEdges((previous) => (previous.top === top && previous.bottom === bottom ? previous : { top, bottom }));
      }
    };
    // Scroll events do not bubble, and the scroller is inside the list, so they are read on the way down.
    body?.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => body?.removeEventListener('scroll', handleScroll, { capture: true });
  }, []);
  return (
    <Panel.Body classNames='relative' ref={bodyRef}>
      {children}
      <ScrollContainer.Fade edge='top' visible={edges.top} classNames={FADE_HEIGHT} />
      <ScrollContainer.Fade edge='bottom' visible={edges.bottom} classNames={FADE_HEIGHT} />
    </Panel.Body>
  );
};

type LoadingRowProps = {
  /** The cursor of the next page; a new one asks again, even when the page before added no rows. */
  cursor?: string;
  onReached: () => void;
};

/**
 * The last row of a list that has more pages. A windowed list mounts it only when the view nears the
 * end, so mounting it is the signal to fetch the next page.
 */
const LoadingRow = ({ cursor, onReached }: LoadingRowProps) => {
  useEffect(() => {
    onReached();
  }, [cursor, onReached]);
  return (
    <Layout.Flex gap='sm' align='center' classNames='p-2 text-sm text-fg-muted' role='status' data-testid='orm.loading'>
      <Icon.Icon icon='ph--spinner--regular' classNames='animate-spin' />
      Loading…
    </Layout.Flex>
  );
};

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

type StarButtonProps = {
  object: Obj.Unknown;
  name: string;
};

const StarButton = ({ object, name }: StarButtonProps) => {
  const { enabled, starred, toggleStar } = useAnnotations(object);
  if (!enabled) {
    return null;
  }
  return (
    <Button.Root
      variant='ghost'
      iconOnly
      icon={starred ? 'ph--star--fill' : 'ph--star--regular'}
      label={starred ? `Remove star from ${name}` : `Star ${name}`}
      data-testid='orm.star'
      onClick={(event) => {
        event.stopPropagation();
        toggleStar();
      }}
    />
  );
};

type LabelMenuItemsProps = {
  object: Obj.Unknown;
};

/** One menu item per label; choosing it puts the label on the object or takes it off. */
const LabelMenuItems = ({ object }: LabelMenuItemsProps) => {
  const { available, uris, toggle } = useAnnotations(object);
  return (
    <>
      {available.map((label) => (
        <Menu.Item
          key={label.uri}
          item={{
            value: label.uri,
            label: label.label,
            icon: uris.includes(label.uri) ? 'ph--check-square--regular' : 'ph--square--regular',
          }}
          onClick={() => toggle(label.uri)}
        />
      ))}
    </>
  );
};

type LabelTagsProps = {
  object: Obj.Unknown;
};

const LabelTags = ({ object }: LabelTagsProps) => {
  const { labels } = useAnnotations(object);
  return (
    <>
      {labels.map((label) => (
        <Tag.Tag key={label.uri} hue={label.hue} data-testid='orm.label'>
          {label.label}
        </Tag.Tag>
      ))}
    </>
  );
};

type Detail = Organization.Organization | Person.Person | Work;

type DetailFormProps = {
  detail?: Detail;
  /** The organization the person was reached through, which is the person's employer. */
  employer?: Organization.Organization;
  notes?: Notes;
  /** Given for a detail that is a document, whose `url` is absent when there is no copy to show. */
  document?: { url?: string };
};

/**
 * A markdown editor bound to the document itself, not to a copy of its text: each keystroke is a change to the
 * replicated document, and a change made elsewhere appears here as it arrives.
 */
const NoteEditor = ({ note, presence }: { note: Text.Text; presence?: Notes['presence'] }) => {
  // Memoised: a new binding each render would rebuild the editor and drop its focus.
  const extensions = useMemo(
    () => [
      createDataExtensions({ id: note.id, text: Doc.createAccessor(note, ['content']), ...presence }),
      createMarkdownExtensions(),
      decorateMarkdown(),
    ],
    [note, presence],
  );
  return (
    <InputEditor
      key={note.id}
      rows={4}
      placeholder='Markdown'
      initialValue={note.content}
      extensions={extensions}
      testId='orm.detail.notes'
    />
  );
};

type NotesFieldProps = {
  notes: Notes;
  subject: Detail;
};

/** The subject's notes; the document is created with the first press, not with the row. */
const NotesField = ({ notes, subject }: NotesFieldProps) => {
  const [note, setNote] = useState<Text.Text>();
  // Until the lookup answers, a press would make a second document beside one the subject already has.
  const [lookedUp, setLookedUp] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const find = () =>
      void notes.find(subject).then((found) => {
        if (!cancelled) {
          // A document already shown stays: a later answer names the same one, or a second one made concurrently.
          setNote((current) => current ?? found);
          setLookedUp(true);
        }
      });
    setNote(undefined);
    setLookedUp(false);
    find();
    const unsubscribe = notes.subscribe(find);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [notes, subject]);

  return (
    <Form.Field label='Notes' standalone={!note}>
      {note ? (
        <NoteEditor note={note} presence={notes.presence} />
      ) : (
        <Button.Root
          icon='ph--plus--regular'
          label='Add notes'
          disabled={!lookedUp}
          data-testid='orm.detail.notes.add'
          onClick={() => setNote(notes.create(subject))}
        />
      )}
    </Form.Field>
  );
};

/** The address comes from another system, and one such as `javascript:` would run in this page. */
const isWebUrl = (url: string) => /^https?:/i.test(url);
const isShowable = (url: string) => isWebUrl(url) || /^data:application\/pdf[;,]/i.test(url);

type PdfViewerProps = {
  url?: string;
  title: string;
};

type PdfState = { kind: 'loading' } | { kind: 'ready'; src: string } | { kind: 'failed' };

const PDF_MAGIC = '%PDF-';

/**
 * Reads the PDF through the EDGE proxy and gives the frame a local copy: most publishers forbid a frame of their own
 * address, and a page they send in place of the PDF never reaches the frame.
 */
const usePdf = (url?: string): PdfState | undefined => {
  const [state, setState] = useState<PdfState>();
  useEffect(() => {
    if (!url) {
      setState(undefined);
      return;
    }
    if (!isWebUrl(url)) {
      setState({ kind: 'ready', src: url });
      return;
    }

    const controller = new AbortController();
    let local: string | undefined;
    setState({ kind: 'loading' });
    proxyFetchLegacy(new URL(url), { signal: controller.signal })
      .then(async (response) => {
        const bytes = response.ok ? await response.arrayBuffer() : undefined;
        const isPdf = bytes && new TextDecoder().decode(bytes.slice(0, PDF_MAGIC.length)) === PDF_MAGIC;
        if (controller.signal.aborted) {
          return;
        }
        if (bytes && isPdf) {
          local = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
          setState({ kind: 'ready', src: local });
        } else {
          setState({ kind: 'failed' });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ kind: 'failed' });
        }
      });
    return () => {
      controller.abort();
      if (local) {
        URL.revokeObjectURL(local);
      }
    };
  }, [url]);
  return state;
};

/** The browser's own viewer: `Media.Player` plays no PDF. The frame has no `sandbox`, in which that viewer draws nothing. */
const PdfViewer = ({ url, title }: PdfViewerProps) => {
  const state = usePdf(url);
  if (state?.kind === 'ready') {
    return (
      <iframe
        key={state.src}
        src={state.src}
        title={`PDF of ${title}`}
        className='dx-grow w-full border-none'
        data-testid='orm.detail.pdf'
      />
    );
  }
  return (
    <Layout.Flex classNames='px-3 text-sm text-fg-muted' role='status' data-testid='orm.detail.no-pdf'>
      {state?.kind === 'loading'
        ? 'Loading PDF…'
        : state?.kind === 'failed'
          ? 'The publisher did not return a PDF.'
          : 'No open-access PDF'}
    </Layout.Flex>
  );
};

const typeOf = (detail?: Detail) =>
  Obj.instanceOf(Organization.Organization, detail)
    ? Organization.Organization
    : Obj.instanceOf(Work, detail)
      ? Work
      : Person.Person;

/** Left out of the form: the id is in the footer, a work's PDF is shown, and its authors are ids with no names. */
const HIDDEN_FIELDS = ['id', 'pdf', 'authors'];

/** The fields of the selected object, read-only: a mapped row belongs to its own database. */
const DetailForm = ({ detail, employer, notes, document }: DetailFormProps) => {
  const type = typeOf(detail);
  const url = document?.url && isShowable(document.url) ? document.url : undefined;
  const style = styleOf(Type.getTypename(type));
  // The type of a work names no field as its label.
  const name = detail && (isWork(detail) ? detail.title : (Obj.getLabel(detail) ?? detail.id));
  // The form's own ref field looks its target up in a database, and a mapped row is in none.
  const fieldMap = useMemo<FormFieldMap>(
    () => ({
      organization: ({ jsonPath, label, presentation }) => (
        <Form.Field path={jsonPath} label={label} presentation={presentation}>
          <Input.Root disabled value={employer?.name ?? ''} data-testid='orm.detail.employer' />
        </Form.Field>
      ),
    }),
    [employer],
  );
  const fields = detail && (
    <Form.Content>
      <Form.Fields exclude={HIDDEN_FIELDS} />
      {notes && <NotesField notes={notes} subject={detail} />}
    </Form.Content>
  );
  return (
    <Panel.Root>
      <Panel.Header>
        <Layout.Flex column>
          <Toolbar.Root>
            {detail && (
              <Layout.Block>
                <Icon.Icon icon={style.icon} hue={style.hue} />
              </Layout.Block>
            )}
            <Toolbar.Text classNames={detail ? 'px-0' : 'text-fg-muted'}>
              {name ?? 'Select an organization or a person'}
            </Toolbar.Text>
          </Toolbar.Root>
          {/* As tall as the search rows of the other columns, so the three bodies start level. */}
          <Toolbar.Root classNames='min-h-8'>
            {/* A publisher can refuse to be framed, which the page is not told. */}
            {url && isWebUrl(url) && (
              <Toolbar.Link href={url} data-testid='orm.detail.pdf.open'>
                Open PDF in new tab
              </Toolbar.Link>
            )}
          </Toolbar.Root>
        </Layout.Flex>
      </Panel.Header>
      <Panel.Body>
        {detail && (
          <Form.Root key={detail.id} schema={Type.getSchema(type)} values={detail} fieldMap={fieldMap} readonly>
            {document ? (
              <Layout.Flex column classNames='h-full'>
                <Form.Viewport>{fields}</Form.Viewport>
                <PdfViewer url={url} title={name ?? detail.id} />
              </Layout.Flex>
            ) : (
              <Form.Viewport scroll>{fields}</Form.Viewport>
            )}
          </Form.Root>
        )}
      </Panel.Body>
      <Panel.Footer>
        <StatusRow data-testid='orm.detail.id'>{detail?.id}</StatusRow>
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
      <LabelTags object={organization} />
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
  const [work, setWork] = useState<Work>();
  const starredAtom = useMemo(
    () => (annotations ? TagIndex.taggedIdsAtom(annotations.index, annotations.starred) : NO_IDS),
    [annotations],
  );
  const starredIds = useAtomValue(starredAtom);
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
