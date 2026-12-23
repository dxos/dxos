//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { Database, DXN, Filter, Obj } from '@dxos/echo';
import { Organization, Person } from '@dxos/types';

import {
  type Alias,
  type Candidate,
  listCandidates,
  organizationAliases,
  personAliases,
  sessionAliases,
  titleAliases,
} from './names.ts';

// The foreign key plugin-meeting puts on the agent session it makes for a meeting.
const MEETING_SESSION_SOURCE = 'org.dxos.plugin.meeting.session';

// An agent session's type, by name: its schema is a plugin's, which this package cannot import.
const AGENT_SESSION = DXN.make('org.dxos.type.assistant.chat');

// The kinds of object a speaker says by title, by name as above; of two kinds that share a title the earlier is meant.
const TITLED_KINDS = ['document', 'project', 'drawing', 'sheet'];
const TITLED = TITLED_KINDS.map((kind) => DXN.make(`org.dxos.type.${kind}`));

// The agents a speaker may call by name, by type name as above.
const AGENT = DXN.make('org.dxos.type.agent');

/** The objects of a space that a transcript may name, and the ways it may name them. */
export type Workspace = {
  readonly people: readonly Person.Person[];
  readonly organizations: readonly Organization.Organization[];
  /** Every way to name a person, an organization or the meeting's agent. */
  readonly aliases: readonly Alias<Obj.Unknown>[];
  /** The titles of the other objects, in tiers tried in order. */
  readonly titles: readonly (readonly Alias<Obj.Unknown>[])[];
  /** What a model may link to. */
  readonly candidates: readonly Candidate<Obj.Unknown>[];
};

const labelled = (kind: string, objects: readonly Obj.Unknown[]): Candidate<Obj.Unknown>[] =>
  objects.flatMap((object) => {
    const name = Obj.getLabel(object);
    return name ? [{ kind, name, also: [], entity: object }] : [];
  });

/** Every name a person goes by, the full one first, since the label is only the preferred one. */
const namesOf = ({ fullName, preferredName, nickname }: Person.Person): string[] => [
  ...new Set([fullName, preferredName, nickname].filter((name): name is string => !!name)),
];

/** Reads what the space holds that a transcript may name. */
export const load = Effect.fnUntraced(function* () {
  // Only a meeting's own agent session: any other chat is named after its first prompt, not after an agent.
  const sessions = (yield* Database.query(Filter.type(AGENT_SESSION)).run).filter((session) =>
    Obj.getMeta(session).keys.some(({ source }) => source === MEETING_SESSION_SOURCE),
  );
  const people = yield* Database.query(Filter.type(Person.Person)).run;
  const organizations = yield* Database.query(Filter.type(Organization.Organization)).run;
  const agents = yield* Database.query(Filter.type(AGENT)).run;
  const titled = yield* Effect.forEach(TITLED, (type) => Database.query(Filter.type(type)).run);

  // Whole titles a kind at a time, in the order of `TITLED`, so the document on a subject outranks a drawing of the
  // same name; then the words a title capitalizes.
  const kinds = titled.map((objects) =>
    objects.flatMap((object) => {
      const title = Obj.getLabel(object);
      return title ? [titleAliases<Obj.Unknown>(object, title)] : [];
    }),
  );

  // The agent's session in this meeting, while only one meeting has one; else the agent itself.
  const speaking = sessions.length === 1 ? sessions : [];
  const workspace: Workspace = {
    people,
    organizations,
    aliases: [
      ...people.flatMap((person) => namesOf(person).flatMap((name) => personAliases<Obj.Unknown>(person, name))),
      ...organizations.flatMap((organization) => {
        const name = Obj.getLabel(organization);
        return name ? organizationAliases<Obj.Unknown>(organization, name) : [];
      }),
      ...sessions.flatMap((session) => {
        const name = Obj.getLabel(session);
        return name ? sessionAliases<Obj.Unknown>(session, name) : [];
      }),
    ],
    titles: [
      ...kinds.map((kind) => kind.flatMap(([whole]) => whole)),
      ...kinds.map((kind) => kind.flatMap(([, words]) => words)),
    ],
    candidates: listCandidates<Obj.Unknown>([
      people.flatMap((person) => {
        const [name, ...also] = namesOf(person);
        return name ? [{ kind: 'person', name, also, entity: person }] : [];
      }),
      labelled('organization', organizations),
      speaking.flatMap((session) =>
        sessionAliases<Obj.Unknown>(session, Obj.getLabel(session) ?? '').map(({ alias, entity }) => ({
          kind: 'agent',
          name: alias,
          also: [],
          entity,
        })),
      ),
      labelled('agent', agents),
      ...titled.map((objects, index) => labelled(TITLED_KINDS[index], objects)),
    ]),
  };
  return workspace;
});

/** One candidate as a model reads it: `c1 person "Omar Haddad" also "Omar"`. */
export const describeCandidate = ({ kind, name, also }: Candidate<Obj.Unknown>, id: string): string =>
  [
    id,
    kind,
    JSON.stringify(name),
    ...(also.length > 0 ? [`also ${also.map((alias) => JSON.stringify(alias)).join(', ')}`] : []),
  ].join(' ');
