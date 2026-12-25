//
// Copyright 2026 DXOS.org
//

import { Collection, type Database, Obj, Ref } from '@dxos/echo';
import { Organization, Person } from '@dxos/types';

import { COMPANIES, type CompanyRecord } from '../content/companies.ts';

/** The types a showcase space holds. */
export const showcaseTypes = [Collection.Collection, Organization.Organization, Person.Person];

/** Name of the collection that holds the companies in the order every container shows them. */
export const SHOWCASE_NAME = 'Showcase';

/** The Monday every date in the fixture is measured from, so the stories look the same on any day. */
export const REFERENCE_DATE = new Date(2026, 5, 1);

/** Added to the demo's own companies, so that a windowed or wrapping container has something to window or wrap. */
const MORE_COMPANIES: CompanyRecord[] = [
  { name: 'Alder & Finch', status: 'prospect', description: 'Bespoke joinery.', people: ['Nora Vance'] },
  {
    name: 'Basalt Energy',
    status: 'qualified',
    description: 'Heat storage in crushed rock, sold to district heating networks that want to shift demand overnight.',
    people: ['Omar Haddad', 'Lena Fischer'],
  },
  { name: 'Cinder Press', status: 'active', description: 'Small-run art books.', people: ['Yuki Mori'] },
  {
    name: 'Driftwood Hotels',
    status: 'commit',
    description: 'Nine small hotels along one stretch of coast, each run by the people who live there.',
    people: ['Paulo Reis', 'Greta Holm'],
  },
  { name: 'Ember Studio', status: 'reject', description: 'Lighting for theatres.', people: ['Felix Braun'] },
  {
    name: 'Fernbank Seeds',
    status: 'prospect',
    description: 'Heritage seed varieties and the records of who grew them.',
    people: ['Asha Rao'],
  },
  { name: 'Granite Mutual', status: 'qualified', description: 'Insurance for builders.', people: ['Tom Whitaker'] },
  {
    name: 'Harbor Optics',
    status: 'active',
    description: 'Lenses for survey drones, ground and coated in the same building.',
    people: ['Chen Wei', 'Sofia Lund'],
  },
  { name: 'Ironwood Tools', status: 'commit', description: 'Hand tools.', people: ['Diego Marin'] },
  {
    name: 'Juniper Transit',
    status: 'prospect',
    description: 'On-demand buses for towns that lost their timetable.',
    people: ['Hana Kobayashi'],
  },
  { name: 'Kestrel Air', status: 'reject', description: 'Medical courier flights.', people: ['Emeka Nwosu'] },
  {
    name: 'Larkspur Games',
    status: 'active',
    description: 'Board games designed to be finished before the food arrives.',
    people: ['Maya Stone', 'Luca Ferri'],
  },
  { name: 'Meridian Maps', status: 'qualified', description: 'Trail maps.', people: ['Elin Berg'] },
  {
    name: 'Nimbus Weather',
    status: 'commit',
    description: 'Street-level forecasts for people who work outside.',
    people: ['Rafael Costa'],
  },
  { name: 'Orchard Bank', status: 'prospect', description: 'Lending to growers.', people: ['Clara Novak'] },
  {
    name: 'Pinecone Schools',
    status: 'qualified',
    description: 'Forest kindergartens, and the paperwork that lets them open.',
    people: ['Ida Sorensen', 'Ben Asante'],
  },
  { name: 'Quill Legal', status: 'active', description: 'Contracts in plain words.', people: ['Zara Malik'] },
  {
    name: 'Rookery Records',
    status: 'commit',
    description: 'Field recordings, pressed in runs of three hundred.',
    people: ['Owen Pryce'],
  },
];

const RECORDS: CompanyRecord[] = [...COMPANIES, ...MORE_COMPANIES];

export type Period = { start: Date; end: Date };

/** What a container needs beyond the companies' own fields: when, and how much. */
export type Plan = { meeting: Period; engagement: Period; value: number };

const DAYS = 5;
const SLOTS = 5;

const at = (day: number, hour = 0): Date =>
  new Date(REFERENCE_DATE.getFullYear(), REFERENCE_DATE.getMonth(), REFERENCE_DATE.getDate() + day, hour);

const planOf = (index: number): Plan => {
  const hour = 9 + 2 * (Math.floor(index / DAYS) % SLOTS);
  const first = 6 * index;
  return {
    meeting: { start: at(index % DAYS, hour), end: at(index % DAYS, hour + 1 + (index % 2)) },
    engagement: { start: at(first), end: at(first + 14 + (index % 4) * 10) },
    value: 10 + ((index * 37) % 90),
  };
};

/** By name rather than position, since the user can reorder the companies. */
const PLANS = new Map(RECORDS.map(({ name }, index) => [name, planOf(index)]));

export const getPlan = (name: string | undefined): Plan => PLANS.get(name ?? '') ?? planOf(0);

/** Writes the companies, the people who work there, and the collection that orders them. */
export const seedShowcase = (db: Database.Database): void => {
  const organizations = RECORDS.map(({ name, description, status, people }) => {
    const website = `https://${name.split(' ')[0].toLowerCase()}.example`;
    const organization = db.add(Organization.make({ name, description, website, status }));
    for (const fullName of people) {
      db.add(Person.make({ fullName, organization: Ref.make(organization) }));
    }
    return organization;
  });
  db.add(
    Obj.make(Collection.Collection, { name: SHOWCASE_NAME, objects: organizations.map((item) => Ref.make(item)) }),
  );
};
