//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { type PropsWithChildren, createContext, useCallback, useContext, useMemo, useState } from 'react';

import { Collection, type Database, Filter, Obj, Ref } from '@dxos/echo';
import { useClientStory } from '@dxos/react-client/testing';
import type * as Focus from '@dxos/react-ui/Focus';
import { Loading } from '@dxos/react-ui/testing';
import { Organization, Person } from '@dxos/types';
import { type ChromaticPalette } from '@dxos/ui-types';

import { type Plan, SHOWCASE_NAME, getPlan } from './fixture.ts';

export type CompanyStatus = NonNullable<Organization.Organization['status']>;

/** The stages in board order, with the hue every container gives them. */
export const STATUSES: { id: CompanyStatus; title: string; hue: ChromaticPalette }[] = [
  { id: 'prospect', title: 'Prospect', hue: 'indigo' },
  { id: 'qualified', title: 'Qualified', hue: 'purple' },
  { id: 'active', title: 'Active', hue: 'amber' },
  { id: 'commit', title: 'Commit', hue: 'emerald' },
  { id: 'reject', title: 'Reject', hue: 'rose' },
];

/** One item of the fixture, as every container receives it. */
export type Company = Plan & {
  id: string;
  name: string;
  description: string;
  status: CompanyStatus;
  statusTitle: string;
  hue: ChromaticPalette;
  people: { id: string; name: string }[];
};

type Showcase = {
  companies: Company[];
  /** The selected company, shared by every container on the page. */
  selected?: string;
  onSelect: (id: string | undefined) => void;
  /** The selection as a tiled container takes it, one item at a time. */
  itemProps: (id: string) => Focus.ItemBinding;
  /** Moves the item at one index to another. */
  onMove: (from: number, to: number) => void;
  /** Puts a company before another (at the end without one), in another stage if one is given. */
  onPlace: (id: string, before: string | undefined, status?: CompanyStatus) => void;
};

const ShowcaseContext = createContext<Showcase | undefined>(undefined);

export const useShowcase = (): Showcase => {
  const showcase = useContext(ShowcaseContext);
  if (!showcase) {
    throw new Error('Missing ShowcaseProvider');
  }
  return showcase;
};

const createAtoms = (db: Database.Database) => {
  const collections = db.query(Filter.type(Collection.Collection, { name: SHOWCASE_NAME })).atom;
  const people = db.query(Filter.type(Person.Person)).atom;
  const organizations = Atom.make((get): Organization.Organization[] => {
    const collection = get(collections)[0];
    const refs = collection ? get(Obj.atomProperty(collection, 'objects')) : [];
    return refs
      .map((ref) => get(Obj.atomReactive(ref)))
      .filter((object): object is Organization.Organization => Obj.instanceOf(Organization.Organization, object));
  });

  const companies = Atom.make((get): Company[] => {
    const staff = get(people).map((person) => {
      const { id, fullName, organization } = get(Obj.atom(person));
      return { id, name: fullName ?? '', employer: organization && get(Obj.atom(organization))?.id };
    });
    return get(organizations).map((organization) => {
      const { id, name = '', description = '', status = 'prospect' } = get(Obj.atom(organization));
      const { title, hue } = STATUSES.find((option) => option.id === status) ?? STATUSES[0];
      return {
        id,
        name,
        description,
        status,
        statusTitle: title,
        hue,
        people: staff.filter(({ employer }) => employer === id).map(({ id, name }) => ({ id, name })),
        ...getPlan(name),
      };
    });
  });

  return { collections, organizations, companies };
};

const DatabaseProvider = ({ db, children }: PropsWithChildren<{ db: Database.Database }>) => {
  const atoms = useMemo(() => createAtoms(db), [db]);
  const collection = useAtomValue(atoms.collections)[0];
  const organizations = useAtomValue(atoms.organizations);
  const companies = useAtomValue(atoms.companies);
  const [selected, onSelect] = useState<string>();

  const setOrder = useCallback(
    (next: Organization.Organization[]) => {
      if (collection) {
        // Refs are made anew: one read back from an array of refs is its stored form, which the array rejects.
        Obj.update(collection, (collection) => {
          collection.objects = next.map((organization) => Ref.make(organization));
        });
      }
    },
    [collection],
  );

  const onMove = useCallback(
    (from: number, to: number) => {
      const next = [...organizations];
      const [item] = next.splice(from, 1);
      if (item) {
        next.splice(to, 0, item);
        setOrder(next);
      }
    },
    [organizations, setOrder],
  );

  const onPlace = useCallback(
    (id: string, before: string | undefined, status?: CompanyStatus) => {
      const item = organizations.find((organization) => organization.id === id);
      if (!item) {
        return;
      }
      if (status) {
        Obj.update(item, (item) => {
          item.status = status;
        });
      }
      if (before !== id) {
        const rest = organizations.filter((organization) => organization.id !== id);
        const index = rest.findIndex((organization) => organization.id === before);
        setOrder(index === -1 ? [...rest, item] : [...rest.slice(0, index), item, ...rest.slice(index)]);
      }
    },
    [organizations, setOrder],
  );

  const itemProps = useCallback(
    (id: string) => ({ 'aria-selected': id === selected, 'onActivate': () => onSelect(id) }),
    [selected],
  );

  const showcase = useMemo<Showcase>(
    () => ({ companies, selected, onSelect, itemProps, onMove, onPlace }),
    [companies, selected, itemProps, onMove, onPlace],
  );

  // Containers that read their items once, on mount, wait for the first query result.
  return companies.length > 0 ? (
    <ShowcaseContext.Provider value={showcase}>{children}</ShowcaseContext.Provider>
  ) : (
    <Loading />
  );
};

/** Gives the containers inside it one live view of the fixture, and one selection. */
export const ShowcaseProvider = ({ children }: PropsWithChildren) => {
  const { space } = useClientStory();
  return space ? <DatabaseProvider db={space.db}>{children}</DatabaseProvider> : <Loading />;
};
