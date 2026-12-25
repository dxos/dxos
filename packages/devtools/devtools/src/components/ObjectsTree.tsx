//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import React from 'react';

import { raise } from '@dxos/debug';
import { type Database, Entity, Feed, Filter, Obj, Query, Relation, Scope } from '@dxos/echo';
import { EID, EntityId } from '@dxos/keys';
import { Tree, type TreeItemDataProps, type TreeModel, type TreeNode } from '@dxos/react-ui-list';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Menu from '@dxos/react-ui/Menu';
import { getStyles, hoverableControlItem, hoverableOpenControlItem, mx } from '@dxos/ui-theme';

import {
  type JsonValue,
  type PropertyKind,
  VALUE_CLASSES,
  childId,
  entries,
  getRefEntityId,
  isRecord,
  kindOf,
  preview,
  toJson,
} from './PropertyTree/json.ts';

export interface ObjectsTreeProps {
  db: Database.Database;
  root?: Entity.Unknown;
  onSelect?: (entity: Entity.Snapshot) => void;
  onOpen?: (object: Obj.Unknown) => void;
  canOpen?: (entity: Entity.Snapshot) => boolean;
  /** Narrows the top-level rows to those whose label, or type where they have none, contains this text (case-insensitive). */
  filter?: string;
  /** Narrows the top-level rows to these entities (e.g. the matches of a query); all rows when undefined. */
  ids?: ReadonlySet<string>;
  /** Highlights the rows showing this entity. */
  selected?: string;
}

/**
 * The object graph as a JSON tree: a row is `name: value` under the real name of a property, and a
 * reference opens in place to its target's own properties. Links that are not properties sit in
 * bracketed groups: `(children)`, `(relations)` and a feed's `(messages)`. Queries follow what is open
 * (see `ObjectsTreeModel`), not the size of the space. Renders through `Tree`, so disclosure, roving
 * focus and the APG keymap are the machine's.
 */
export const ObjectsTree = ({ db, root, onSelect, onOpen, canOpen, filter, ids, selected }: ObjectsTreeProps) => {
  const [model, setModel] = useState(() => new ObjectsTreeModel(db, root ?? null, onSelect ?? (() => {})));
  useEffect(() => {
    setModel((prev) =>
      prev.database === db && prev.root === (root ?? null)
        ? prev
        : new ObjectsTreeModel(db, root ?? null, onSelect ?? (() => {})),
    );
  }, [db, root]);

  const registry = useContext(RegistryContext);
  useEffect(() => () => model.dispose(), [model]);
  useEffect(() => registry.set(model.filter, filter ?? ''), [registry, model, filter]);
  useEffect(() => registry.set(model.ids, ids), [registry, model, ids]);
  useEffect(() => registry.set(model.selected, selected), [registry, model, selected]);
  const contextValue = useMemo(() => ({ model, onOpen, canOpen }), [model, onOpen, canOpen]);

  const handleOpenChange = useCallback(
    ({ path, open }: { path: string[]; open: boolean }) => model.setOpen(registry, path, open),
    [model, registry],
  );

  const handleSelect = useCallback(
    ({ item }: { item: ObjectsTreeItem }) => model.select(registry, item.id),
    [model, registry],
  );

  return (
    <ObjectsTreeContext.Provider value={contextValue}>
      <Tree.Root
        id={ROOT_ANCHOR}
        model={model.treeModel}
        // `minmax(0, 1fr)`, not `1fr`: a bare `1fr` is `minmax(auto, 1fr)`, whose automatic minimum is the content's
        // min-content width, so a long relation typename on a deep row would widen the track and push the trailing
        // column instead of truncating.
        // No icon track: a glyph marks only an entity, inline beside the property that names it.
        columns='var(--dx-half-block-size) minmax(0, 1fr) min-content'
        onOpenChange={handleOpenChange}
        onSelect={handleSelect}
      >
        <Tree.Content>{renderRow}</Tree.Content>
      </Tree.Root>
    </ObjectsTreeContext.Provider>
  );
};

const renderRow = (node: TreeNode<ObjectsTreeItem>) =>
  node.item ? (
    <Tree.Item node={node}>
      <Tree.ItemIndicator />
      <Tree.ItemText>
        <ObjectsTreeRow item={node.item} />
      </Tree.ItemText>
      {node.item.entity && <ObjectsTreeActions item={node.item} entity={node.item.entity} />}
    </Tree.Item>
  ) : null;

/** The property (or bracketed link) that names the row, then its value on one line. */
const ObjectsTreeRow = ({ item }: { item: ObjectsTreeItem }) => (
  <span className='flex items-center gap-2 min-w-0 text-sm'>
    {item.name !== undefined && (
      <span className='shrink-0 font-mono text-fg-subtle'>{item.kind === 'group' ? item.name : `${item.name}:`}</span>
    )}
    {item.entity ? (
      <EntityValue entity={item.entity} direction={item.direction} />
    ) : item.kind === 'ref' ? (
      <span className='flex items-center gap-1 min-w-0 text-fg-subtle'>
        <Icon.Icon icon='ph--link-break--regular' size='sm' classNames='shrink-0' />
        <span className='truncate font-mono'>{isRecord(item.value) ? String(item.value['/']) : ''}</span>
      </span>
    ) : item.kind === 'group' ? (
      item.count !== undefined && <span className='text-fg-subtle'>{item.count}</span>
    ) : (
      item.kind !== 'entity' && (
        <span className={mx('truncate font-mono', VALUE_CLASSES[item.kind])}>{preview(item.kind, item.value)}</span>
      )
    )}
  </span>
);

/** An entity as its icon, label (or message text) and type; a relation leads with its direction from the row it hangs off. */
const EntityValue = ({ entity, direction }: { entity: Entity.Unknown; direction?: RelationDirection }) => {
  const { icon, hue, label, typename, deleted } = describe(useAtomValue(Entity.atom(entity)));
  return (
    <span className='flex items-center gap-1 min-w-0'>
      {direction && (
        <Icon.Icon
          icon={direction === 'outgoing' ? 'ph--arrow-right--regular' : 'ph--arrow-left--regular'}
          size='sm'
          classNames='shrink-0 text-fg-subtle'
        />
      )}
      <Icon.Icon icon={icon} size='sm' classNames={['shrink-0', hue && getStyles(hue).text]} />
      <span className={mx('truncate', deleted && 'line-through opacity-60')}>{label}</span>
      <span className='truncate text-xs text-fg-subtle'>{typename}</span>
    </span>
  );
};

/** Trailing column: the entity's action menu. */
const ObjectsTreeActions = ({ item, entity }: { item: ObjectsTreeItem; entity: Entity.Unknown }) => {
  const { model, onOpen, canOpen } = useContext(ObjectsTreeContext) ?? raise(new Error('ObjectsTreeContext not found'));
  const visibleRef = useVisibleRow(model, item.id);
  const snapshot = useAtomValue(Entity.atom(entity));
  const deleted = Entity.isDeleted(snapshot);
  // The database refuses to remove an item of a feed.
  const inFeed = isFeedItem(entity);
  const object = Obj.isObject(entity) ? entity : undefined;

  const showOpen = onOpen != null && !deleted && object !== undefined && (canOpen == null || canOpen(snapshot));
  const handleOpen = useCallback(() => object && onOpen?.(object), [object, onOpen]);
  const handleCopyDXN = useCallback(() => {
    void navigator.clipboard.writeText(Entity.getURI(entity) ?? '');
  }, [entity]);
  const handleCopyJSON = useCallback(() => {
    void navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
  }, [snapshot]);
  const handlePrintToConsole = useCallback(() => {
    // eslint-disable-next-line no-console
    console.log(entity);
  }, [entity]);
  const handleDelete = useCallback(async () => {
    model.database.remove(entity);
    await model.database.flush({ indexes: true });
  }, [entity, model.database]);
  const handleRestore = useCallback(async () => {
    model.database.add(entity);
    await model.database.flush({ indexes: true });
  }, [entity, model.database]);

  return (
    <div ref={visibleRef} className='flex shrink-0 items-center gap-1'>
      <Menu.Root>
        <Menu.Trigger asChild>
          <Button.Root
            classNames={['shrink-0 px-2 pointer-fine:px-1', hoverableControlItem, hoverableOpenControlItem]}
            variant='ghost'
            icon='ph--dots-three-vertical--regular'
            iconOnly
            label='Actions'
            data-testid='objects-tree.row.actions'
          />
        </Menu.Trigger>
        <Menu.Content>
          {showOpen && (
            <Menu.Item
              onClick={handleOpen}
              item={{ value: 'Open', label: 'Open', icon: 'ph--arrow-square-out--regular' }}
            />
          )}
          {!inFeed && !deleted && (
            <Menu.Item onClick={handleDelete} item={{ value: 'Delete', label: 'Delete', icon: 'ph--trash--regular' }} />
          )}
          {!inFeed && deleted && (
            <Menu.Item
              onClick={handleRestore}
              item={{ value: 'Restore', label: 'Restore', icon: 'ph--arrow-counter-clockwise--regular' }}
            />
          )}

          <Menu.Separator />
          <Menu.Item
            onClick={handleCopyDXN}
            item={{ value: 'Copy DXN', label: 'Copy DXN', icon: 'ph--copy--regular' }}
          />
          <Menu.Item
            onClick={handleCopyJSON}
            item={{ value: 'Copy JSON', label: 'Copy JSON', icon: 'ph--brackets-curly--regular' }}
          />
          <Menu.Item
            onClick={handlePrintToConsole}
            item={{ value: 'Print to console', label: 'Print to console', icon: 'ph--terminal-window--regular' }}
          />
        </Menu.Content>
      </Menu.Root>
    </div>
  );
};

/** Reports the row to the model while it intersects the viewport, which is what bounds the presence query and paging. */
const useVisibleRow = (model: ObjectsTreeModel, id: string) => {
  const registry = useContext(RegistryContext);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    let hide: (() => void) | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        hide ??= model.show(registry, id);
      } else {
        hide?.();
        hide = undefined;
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      hide?.();
    };
  }, [model, registry, id]);
  return ref;
};

type ObjectsTreeContextValue = {
  model: ObjectsTreeModel;
  onOpen?: (object: Obj.Unknown) => void;
  canOpen?: (entity: Entity.Snapshot) => boolean;
};
const ObjectsTreeContext = createContext<ObjectsTreeContextValue | null>(null);

type RelationDirection = 'outgoing' | 'incoming';

/**
 * A row. `kind` is the JSON kind of a property, `entity` for a member of a list, or `group` for a
 * bracketed list of links that are not properties.
 */
export type ObjectsTreeItem = {
  /** Path from the top-level entity, so one entity reached twice is two rows and a cycle ends where it is closed. */
  id: string;
  kind: PropertyKind | 'entity' | 'group';
  /** Property name, array index or bracketed link; unset for a member of a list. */
  name?: string;
  value: JsonValue;
  /** The row's own entity, or the target of a reference; unset for a dangling reference. */
  entity?: Entity.Unknown;
  direction?: RelationDirection;
  /** Members of a group, where known before it is opened. */
  count?: number;
};

/** Rows per list; scrolling near the end of what is listed adds the next page. */
const PAGE_SIZE = 100;
/** How close to the end of the listed rows a visible row must be to add the next page. */
const PAGE_MARGIN = 20;
/** Rows enter and leave view many times per scroll; paging is decided once they settle. */
const VISIBLE_SETTLE_MS = 100;

/** Members of a list in order; `complete` is false while more exist than are listed. */
type ObjectsTreeList = { items: readonly ObjectsTreeItem[]; complete: boolean };

const EMPTY_LIST: ObjectsTreeList = { items: [], complete: true };

/**
 * Queries follow what is open: one space-wide list query whose rows are paged in as the user scrolls,
 * and for each open entity one query for its links and one for the targets of its references. A closed
 * row holds none, since every entity has properties and so draws its toggle without asking.
 *
 * @internal Exported for tests.
 */
export class ObjectsTreeModel {
  #onSelect: (entity: Entity.Snapshot) => void;
  #database: Database.Database;
  #root: Entity.Unknown | null;
  /** Top-level label filter, set by the component's `filter` prop. */
  readonly filter = Atom.make('');
  /** Top-level id filter, set by the component's `ids` prop. */
  readonly ids = Atom.make<ReadonlySet<string> | undefined>(undefined);
  /** Highlighted entity, set by the component's `selected` prop. */
  readonly selected = Atom.make<string | undefined>(undefined);
  /** Rows in view. */
  #shown = new Set<string>();
  #settleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(database: Database.Database, root: Entity.Unknown | null, onSelect: (entity: Entity.Snapshot) => void) {
    this.#database = database;
    this.#root = root;
    this.#onSelect = onSelect;
    this.#spaceQuery = this.#queryAtom(Query.select(Filter.everything()).options({ deleted: 'include' }));
  }

  get database(): Database.Database {
    return this.#database;
  }

  get root(): Entity.Unknown | null {
    return this.#root;
  }

  /** Selects the row's entity, or the entity a property row belongs to. */
  select(registry: Registry.AtomRegistry, id: string): void {
    for (let current: string | undefined = id; current !== undefined; current = parentId(current)) {
      const entity = registry.get(this.#item(current))?.entity;
      if (entity) {
        this.#onSelect(registry.get(Entity.atom(entity)));
        return;
      }
    }
  }

  setOpen(registry: Registry.AtomRegistry, path: string[], open: boolean): void {
    registry.set(this.#open(path.at(-1) ?? ''), open);
  }

  /** Marks a row as in view until the returned callback runs, which is what pages its list in. */
  show(registry: Registry.AtomRegistry, id: string): () => void {
    this.#shown.add(id);
    this.#scheduleSettle(registry);
    return () => {
      this.#shown.delete(id);
    };
  }

  /** Drops a pending settle, which would otherwise write to a registry the tree no longer uses. */
  dispose(): void {
    clearTimeout(this.#settleTimer);
    this.#settleTimer = undefined;
  }

  #scheduleSettle(registry: Registry.AtomRegistry): void {
    clearTimeout(this.#settleTimer);
    this.#settleTimer = setTimeout(() => this.#settle(registry), VISIBLE_SETTLE_MS);
  }

  #settle(registry: Registry.AtomRegistry): void {
    for (const list of new Set([...this.#shown].map((id) => parentId(id) ?? ROOT_ANCHOR))) {
      const { items, complete } = registry.get(this.#children(list));
      if (!complete && items.slice(-PAGE_MARGIN).some(({ id }) => this.#shown.has(id))) {
        registry.set(this.#limit(list), registry.get(this.#limit(list)) + PAGE_SIZE);
      }
    }
  }

  /** `TreeModel` view over the same atoms; a row's id is already unique to its path, so only the last segment is read. */
  get treeModel(): TreeModel<ObjectsTreeItem> {
    return {
      childIds: (id?: string) => this.#childIds(id ?? ROOT_ANCHOR),
      item: (id: string) => this.#item(id),
      itemProps: (path: string[]) => this.#itemProps(path.at(-1) ?? ''),
      itemOpen: (path: string[]) => this.#open(path.at(-1) ?? ''),
      itemCurrent: (path: string[]) => this.#current(path.at(-1) ?? ''),
    };
  }

  #open = Atom.family((_id: string) => Atom.make(false));

  /** Number of rows listed under a list. */
  #limit = Atom.family((_id: string) => Atom.make(PAGE_SIZE));

  #current = Atom.family((id: string) =>
    Atom.make((get) => {
      const selected = get(this.selected);
      return selected !== undefined && get(this.#item(id))?.entity?.id === selected;
    }),
  );

  /** Empty until the row is open, so a closed row starts no query and closing one releases what it held. */
  #childIds = Atom.family((id: string) =>
    Atom.make((get): string[] =>
      id === ROOT_ANCHOR || get(this.#open(id)) ? get(this.#children(id)).items.map((item) => item.id) : [],
    ),
  );

  /** A row is read from its parent's children, so it follows the parent as it changes. */
  #item = Atom.family((id: string) =>
    Atom.make((get): ObjectsTreeItem | undefined => get(this.#childMap(parentId(id) ?? ROOT_ANCHOR)).get(id)),
  );

  /** Keyed by id so resolving every row of a list is linear in its length, not quadratic. */
  #childMap = Atom.family((id: string) =>
    Atom.make((get) => new Map(get(this.#children(id)).items.map((item) => [item.id, item]))),
  );

  #children = Atom.family((id: string) =>
    Atom.make((get): ObjectsTreeList => {
      if (id === ROOT_ANCHOR) {
        return get(this.#list);
      }
      const item = get(this.#item(id));
      if (!item) {
        return EMPTY_LIST;
      }
      if (item.kind === 'group') {
        const members = this.#members(get, id);
        const limit = get(this.#limit(id));
        return { items: members.slice(0, limit), complete: members.length <= limit };
      }
      if (item.entity) {
        return { items: this.#entityRows(get, item.id, item.entity), complete: true };
      }
      const rows = entries(item.value).map(([key, value]) => makeProperty(id, key, value));
      return { items: this.#resolve(get, rows), complete: true };
    }),
  );

  #itemProps = Atom.family((id: string) =>
    Atom.make((get): TreeItemDataProps => {
      const item = get(this.#item(id));
      const label = item?.entity
        ? describe(get(Entity.atom(item.entity))).label
        : item && item.kind !== 'group' && item.kind !== 'entity'
          ? preview(item.kind, item.value)
          : '';
      // `parentOf` needs only to say whether the row can open; the rows themselves are read once it does.
      const branch = item !== undefined && (item.entity !== undefined || item.kind === 'group');
      const nested = item ? entries(item.value).map(([key]) => childId(id, key)) : [];
      return {
        id,
        label: [item?.name, label].filter(Boolean).join(' '),
        ...((branch || nested.length > 0) && { parentOf: nested }),
      };
    }),
  );

  /** An entity's own properties, then its links: single ones as references, lists as groups. */
  #entityRows(get: Atom.AtomContext, id: string, entity: Entity.Unknown): ObjectsTreeItem[] {
    const snapshot = get(Entity.atom(entity));
    const properties = entries(toJson(entity)).filter(([key]) => !HIDDEN_KEYS.has(key));
    const parent = Obj.isObject(entity) ? (get(Obj.parentAtom(entity)) ?? Obj.getParent(entity)) : undefined;
    const links: [LinkName, string | undefined][] = Relation.isSnapshot(snapshot)
      ? [
          ['source', Relation.getSourceURI(snapshot)],
          ['target', Relation.getTargetURI(snapshot)],
        ]
      : [['parent', parent && Entity.getURI(parent)]];
    const rows = [
      ...properties.map(([key, value]) => makeProperty(id, key, value)),
      ...links.flatMap(([name, uri]) =>
        uri ? [{ ...makeProperty(id, `(${name})`, { '/': uri }), id: linkId(id, name) }] : [],
      ),
    ];

    const { children, relations } = get(this.#links(entity));
    const group = (name: GroupName, count?: number): ObjectsTreeItem => ({
      id: linkId(id, name),
      kind: 'group',
      name: `(${name})`,
      value: null,
      count,
    });
    return [
      ...this.#resolve(get, rows),
      ...(children.length > 0 ? [group('children', children.length)] : []),
      ...(relations.length > 0 ? [group('relations', relations.length)] : []),
      // Listed uncounted, since counting a feed's messages would read them before the group is opened.
      ...(Obj.instanceOf(Feed.Feed, entity) ? [group('messages')] : []),
    ];
  }

  #members(get: Atom.AtomContext, id: string): ObjectsTreeItem[] {
    const entity = get(this.#item(parentId(id) ?? ''))?.entity;
    if (!entity) {
      return [];
    }
    const member = (entity: Entity.Unknown, direction?: RelationDirection): ObjectsTreeItem => ({
      id: childId(id, entity.id),
      kind: 'entity',
      value: null,
      entity,
      direction,
    });
    switch (id) {
      case linkId(parentId(id) ?? '', 'children'):
        return get(this.#links(entity)).children.map((child) => member(child));
      case linkId(parentId(id) ?? '', 'relations'):
        return get(this.#links(entity)).relations.map(({ relation, direction }) => member(relation, direction));
      default:
        return Obj.instanceOf(Feed.Feed, entity) ? get(this.#messages(entity)).map((message) => member(message)) : [];
    }
  }

  /** Looks up the targets of the references among `rows` with one query, however many there are. */
  #resolve(get: Atom.AtomContext, rows: ObjectsTreeItem[]): ObjectsTreeItem[] {
    const targetOf = ({ value }: ObjectsTreeItem) => getRefEntityId(value, this.#database.spaceId);
    const ids = new Set(rows.flatMap((row) => targetOf(row) ?? []));
    if (ids.size === 0) {
      return rows;
    }
    const targets = new Map(get(this.#targets([...ids].sort().join(','))).map((entity) => [entity.id, entity]));
    return rows.map((row) => {
      const target = targetOf(row);
      return target ? { ...row, entity: targets.get(target) } : row;
    });
  }

  /** A reference can point into a feed (e.g. a reply), so feeds are searched too. */
  #targets = Atom.family((key: string) =>
    this.#queryAtom(Query.select(Filter.id(...validIds(key))).options({ deleted: 'include' }), { includeFeeds: true }),
  );

  /** Children and relations of an entity. A feed's children are its messages, which are read only once their group is opened. */
  #links = Atom.family((entity: Entity.Unknown) => {
    const [anchor] = validIds(entity.id);
    const relations = [Query.select(Filter.id(anchor)).sourceOf(), Query.select(Filter.id(anchor)).targetOf()];
    const entities = this.#queryAtom(
      Query.all(
        ...(Obj.instanceOf(Feed.Feed, entity) ? [] : [Query.select(Filter.id(anchor)).children()]),
        ...relations,
      ).options({ deleted: 'include' }),
    );
    return Atom.make((get) => {
      const unique = [...new Map(get(entities).map((entity) => [entity.id, entity])).values()];
      const directed = unique.filter(Relation.isRelation).map((relation) => ({
        relation,
        direction: EID.getEntityId(Relation.getSourceURI(relation)) === entity.id ? outgoing : incoming,
      }));
      return {
        children: unique.filter((entity) => !Relation.isRelation(entity)),
        relations: [
          ...directed.filter(({ direction }) => direction === outgoing),
          ...directed.filter(({ direction }) => direction === incoming),
        ],
      };
    });
  });

  #messages = Atom.family((feed: Feed.Feed): Atom.Atom<Entity.Unknown[]> => {
    const uri = Feed.getFeedUri(feed);
    return uri
      ? this.#database.query(Query.select(Filter.everything()).from(Scope.feed(uri.toString()))).atom
      : Atom.make<Entity.Unknown[]>([]);
  });

  /**
   * The top level, paged as the user scrolls. A text filter has to see every label, so only then is
   * the list unpaged.
   */
  #list = Atom.make((get): ObjectsTreeList => {
    const filter = get(this.filter).trim().toLowerCase();
    // Labels are read only while filtering, so an unfiltered list does not depend on every row's snapshot.
    const matches = (entity: Entity.Unknown) =>
      !filter ||
      describe(get(Entity.atom(entity)))
        .searchText.toLowerCase()
        .includes(filter);
    const list = (entities: readonly Entity.Unknown[]) =>
      entities
        .filter(matches)
        .map((entity): ObjectsTreeItem => ({ id: entity.id, kind: 'entity', value: null, entity }));
    if (this.#root !== null) {
      return { items: list([this.#root]), complete: true };
    }

    const limit = get(this.#limit(ROOT_ANCHOR));
    const ids = get(this.ids);
    // The `ids` set is queried whole and paged like the space: paging the ids themselves stalls when a
    // page resolves to relations or missing entities, since no row of it mounts to ask for the next.
    const entities =
      ids === undefined
        ? get(this.#spaceQuery)
        : get(this.#idsQuery([...ids].filter((id) => EntityId.isValid(id)).join(',')));
    // Unfiltered, an object with a parent shows only under it; a search or an id set lists its matches wherever they sit.
    // Both reads: the atom re-runs this when a parent is set after the object was added, which changes no query result,
    // and the direct read covers a parent set without a change notification the atom sees.
    const isRoot = (entity: Obj.Unknown) =>
      get(Obj.parentAtom(entity)) === undefined && Obj.getParent(entity) === undefined;
    const objects = entities.filter(
      (entity) => Obj.isObject(entity) && (filter.length > 0 || ids !== undefined || isRoot(entity)),
    );
    return {
      items: list(filter ? objects : objects.slice(0, limit)),
      complete: filter.length > 0 || objects.length <= limit,
    };
  });

  /**
   * Paged here rather than with `.limit()`: a windowed query is answered only by the index, and a
   * live one can sit empty, while this one is served from the working set.
   */
  #spaceQuery: Atom.Atom<Entity.Unknown[]>;

  #idsQuery = Atom.family((key: string): Atom.Atom<Entity.Unknown[]> => {
    const ids = validIds(key);
    return ids.length > 0
      ? this.#queryAtom(Query.select(Filter.id(...ids)).options({ deleted: 'include' }))
      : Atom.make<Entity.Unknown[]>([]);
  });

  #queryAtom(query: Query.Any, options?: { includeFeeds?: boolean }): Atom.Atom<Entity.Unknown[]> {
    return this.#database.query(query.from(this.#database, options)).atom;
  }
}

/** Synthetic parent of the top level, which is always open. */
const ROOT_ANCHOR = 'objects';

const outgoing: RelationDirection = 'outgoing';
const incoming: RelationDirection = 'incoming';

type GroupName = 'children' | 'relations' | 'messages';

type LinkName = GroupName | 'parent' | 'source' | 'target';

/** The `:` is a character `childId` always escapes, so no property can take a bracketed link's id. */
const linkId = (id: string, name: LinkName) => `${id}/:${name}`;

/** Undefined for a top-level row. */
const parentId = (id: string): string | undefined => {
  const index = id.lastIndexOf('/');
  return index < 0 ? undefined : id.slice(0, index);
};

/** Ids from a family key; the key is built from validated ids, so this only narrows their type. */
const validIds = (key: string): EntityId[] => key.split(',').filter((id) => EntityId.isValid(id));

/** The same rule the database applies when it refuses to remove one. */
const isFeedItem = (entity: Entity.Unknown): boolean =>
  Obj.isObject(entity) &&
  (Obj.instanceOf(Feed.Feed, Obj.getParent(entity)) || Entity.getKeys(entity, Feed.POSITION_KEY).length > 0);

/** Shown by the row itself or as a link, rather than as properties. */
const HIDDEN_KEYS = new Set(['@type', '@uri', '@parent', '@relationSource', '@relationTarget', '@deleted']);

/** Properties whose text is a secret, which a debug view must not put on screen. */
const SECRET_KEYS = new Set(['token', 'accessToken', 'refreshToken', 'apiKey', 'secret', 'password']);

/** Replaces the text of a secret property; every other value is returned as it is. */
export const redactSecret = <T,>(key: string, value: T): T | string =>
  SECRET_KEYS.has(key) && typeof value === 'string' && value.length > 0 ? '[redacted]' : value;

const makeProperty = (id: string, name: string, value: JsonValue): ObjectsTreeItem => {
  const shown = redactSecret(name, value);
  return { id: childId(id, name), kind: kindOf(shown), name, value: shown };
};

const DEFAULT_OBJECT_ICON = 'ph--cube--regular';
const DEFAULT_RELATION_ICON = 'ph--link--regular';

/** What a row shows of an entity: a message has no label of its own, so its text stands in. */
const describe = (entity: Entity.Snapshot) => {
  const { icon, hue } = Entity.getIcon(entity) ?? {
    icon: Relation.isSnapshot(entity) ? DEFAULT_RELATION_ICON : DEFAULT_OBJECT_ICON,
    hue: undefined,
  };
  const typename = Entity.getTypename(entity);
  const text = redactLabel(entity, Entity.getLabel(entity)) || blockText(entity);
  return {
    icon,
    hue,
    label: text || `…${entity.id.slice(-6)}`,
    searchText: text || typename || '',
    typename,
    deleted: Entity.isDeleted(entity),
  };
};

/** A schema can name a secret property as its label, which only the value gives away. */
const redactLabel = (entity: Entity.Snapshot, label: string | undefined): string | undefined => {
  const secret = [...SECRET_KEYS].find((key) => Reflect.get(entity, key) === label);
  return secret && label ? redactSecret(secret, label) : label;
};

/** Text of an entity made of content blocks (a message), on one line. */
const blockText = (entity: Entity.Snapshot): string => {
  const blocks: unknown = Reflect.get(entity, 'blocks');
  return Array.isArray(blocks)
    ? blocks
        .flatMap((block) => (typeof block?.text === 'string' ? [block.text] : []))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';
};
