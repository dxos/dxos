//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Ref, Type } from '@dxos/echo';
import { Organization, Person } from '@dxos/types';

// The types the company ontology declares beside those of @dxos/types. The label, icon and user-type annotations
// are the story's: the explorer lists a type and titles its cards by them.

/** A team of the company (directory), or of its issue tracker (linear). */
export class Team extends Type.makeObject<Team>(DXN.make('io.alienlabs.type.team', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    description: Schema.String.pipe(Schema.optional),
    /** The tracker's short key, such as `ENG`. */
    key: Schema.String.pipe(Schema.optional),
    private: Schema.Boolean.pipe(Schema.optional),
  }).pipe(
    Schema.annotate({ title: 'Team' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--users-three--regular', hue: 'sky' }),
    Annotation.UserType.set(),
  ),
) {}

/** One account a person has in a system other than the directory. */
export class Identity extends Type.makeObject<Identity>(DXN.make('io.alienlabs.type.identity', '0.1.0'))(
  Schema.Struct({
    system: Schema.String,
    handle: Schema.String,
    person: Ref.Ref(Person.Person),
  }).pipe(
    Schema.annotate({ title: 'Identity' }),
    Annotation.LabelAnnotation.set(['handle']),
    Annotation.IconAnnotation.set({ icon: 'ph--identification-badge--regular', hue: 'sky' }),
    Annotation.UserType.set(),
  ),
) {}

/** What a person is paid. */
export class Compensation extends Type.makeObject<Compensation>(DXN.make('io.alienlabs.type.compensation', '0.1.0'))(
  Schema.Struct({
    band: Schema.String,
    baseSalary: Schema.Number,
    currency: Schema.String,
    equity: Schema.Number,
    person: Ref.Ref(Person.Person),
  }).pipe(
    Schema.annotate({ title: 'Compensation' }),
    Annotation.LabelAnnotation.set(['band']),
    Annotation.IconAnnotation.set({ icon: 'ph--money--regular', hue: 'amber' }),
    Annotation.UserType.set(),
  ),
) {}

/** A body of tracked work, which may be for one customer. */
export class Project extends Type.makeObject<Project>(DXN.make('io.alienlabs.type.project', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    state: Schema.String,
    targetDate: Schema.String.pipe(Schema.optional),
    /** The domain of the customer the project is for. */
    customerDomain: Schema.String.pipe(Schema.optional),
    team: Ref.Ref(Team),
    lead: Ref.Ref(Person.Person),
  }).pipe(
    Schema.annotate({ title: 'Project' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--kanban--regular', hue: 'indigo' }),
    Annotation.UserType.set(),
  ),
) {}

/** A sales pipeline. */
export class Pipeline extends Type.makeObject<Pipeline>(DXN.make('io.alienlabs.type.pipeline', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    slug: Schema.String,
  }).pipe(
    Schema.annotate({ title: 'Pipeline' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--funnel--regular', hue: 'purple' }),
    Annotation.UserType.set(),
  ),
) {}

/** A person at a customer. */
export class Contact extends Type.makeObject<Contact>(DXN.make('io.alienlabs.type.contact', '0.1.0'))(
  Schema.Struct({
    fullName: Schema.String,
    email: Schema.String,
    jobTitle: Schema.String,
    organization: Ref.Ref(Organization.Organization),
  }).pipe(
    Schema.annotate({ title: 'Contact' }),
    Annotation.LabelAnnotation.set(['fullName']),
    Annotation.IconAnnotation.set({ icon: 'ph--address-book--regular', hue: 'purple' }),
    Annotation.UserType.set(),
  ),
) {}

/** A sale in progress; `amount` is annual contract value in whole US dollars. */
export class Deal extends Type.makeObject<Deal>(DXN.make('io.alienlabs.type.deal', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    stage: Schema.String,
    amount: Schema.Number,
    closeDate: Schema.String,
    organization: Ref.Ref(Organization.Organization),
    pipeline: Ref.Ref(Pipeline),
    owner: Ref.Ref(Person.Person),
  }).pipe(
    Schema.annotate({ title: 'Deal' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--handshake--regular', hue: 'purple' }),
    Annotation.UserType.set(),
  ),
) {}

/** A note a seller wrote on a deal. */
export class Note extends Type.makeObject<Note>(DXN.make('io.alienlabs.type.note', '0.1.0'))(
  Schema.Struct({
    body: Schema.String,
    createdAt: Schema.String,
    deal: Ref.Ref(Deal),
    pipeline: Ref.Ref(Pipeline),
    author: Ref.Ref(Person.Person),
  }).pipe(
    Schema.annotate({ title: 'Note' }),
    Annotation.LabelAnnotation.set(['body']),
    Annotation.IconAnnotation.set({ icon: 'ph--note-pencil--regular', hue: 'purple' }),
    Annotation.UserType.set(),
  ),
) {}
