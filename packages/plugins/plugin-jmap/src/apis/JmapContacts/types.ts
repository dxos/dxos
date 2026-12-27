//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

//
// JMAP Contacts (RFC 9610) over JSContact cards (RFC 9553). Decoding is lenient — every property is
// optional and nullable — because servers still ship pre-RFC JSContact drafts (e.g. `fullName` as a
// string, name components keyed by `type` rather than `kind`).
//

/** Free-form contexts/features maps (`{ work: true }`). */
const Flags = Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.Boolean)));

/** An address book (RFC 9610 §2). */
export const AddressBook = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.NullOr(Schema.String)),
  description: Schema.optional(Schema.NullOr(Schema.String)),
  isDefault: Schema.optional(Schema.NullOr(Schema.Boolean)),
});
export type AddressBook = Schema.Schema.Type<typeof AddressBook>;

export const NameComponent = Schema.Struct({
  kind: Schema.optional(Schema.NullOr(Schema.String)),
  type: Schema.optional(Schema.NullOr(Schema.String)),
  value: Schema.String,
});
export type NameComponent = Schema.Schema.Type<typeof NameComponent>;

export const Name = Schema.Struct({
  components: Schema.optional(Schema.NullOr(Schema.Array(NameComponent))),
  full: Schema.optional(Schema.NullOr(Schema.String)),
});
export type Name = Schema.Schema.Type<typeof Name>;

export const EmailAddress = Schema.Struct({
  address: Schema.String,
  contexts: Flags,
  label: Schema.optional(Schema.NullOr(Schema.String)),
  pref: Schema.optional(Schema.NullOr(Schema.Number)),
});
export type EmailAddress = Schema.Schema.Type<typeof EmailAddress>;

export const Phone = Schema.Struct({
  number: Schema.String,
  features: Flags,
  contexts: Flags,
  label: Schema.optional(Schema.NullOr(Schema.String)),
  pref: Schema.optional(Schema.NullOr(Schema.Number)),
});
export type Phone = Schema.Schema.Type<typeof Phone>;

export const Organization = Schema.Struct({
  name: Schema.optional(Schema.NullOr(Schema.String)),
  units: Schema.optional(Schema.NullOr(Schema.Array(Schema.Struct({ name: Schema.String })))),
});
export type Organization = Schema.Schema.Type<typeof Organization>;

export const Title = Schema.Struct({
  name: Schema.String,
  kind: Schema.optional(Schema.NullOr(Schema.String)),
  organizationId: Schema.optional(Schema.NullOr(Schema.String)),
});
export type Title = Schema.Schema.Type<typeof Title>;

export const AddressComponent = Schema.Struct({
  kind: Schema.optional(Schema.NullOr(Schema.String)),
  value: Schema.String,
});
export type AddressComponent = Schema.Schema.Type<typeof AddressComponent>;

export const Address = Schema.Struct({
  components: Schema.optional(Schema.NullOr(Schema.Array(AddressComponent))),
  full: Schema.optional(Schema.NullOr(Schema.String)),
  countryCode: Schema.optional(Schema.NullOr(Schema.String)),
  contexts: Flags,
  label: Schema.optional(Schema.NullOr(Schema.String)),
  pref: Schema.optional(Schema.NullOr(Schema.Number)),
  // Pre-RFC drafts carried the parts as flat properties.
  street: Schema.optional(Schema.NullOr(Schema.String)),
  locality: Schema.optional(Schema.NullOr(Schema.String)),
  region: Schema.optional(Schema.NullOr(Schema.String)),
  postcode: Schema.optional(Schema.NullOr(Schema.String)),
  country: Schema.optional(Schema.NullOr(Schema.String)),
});
export type Address = Schema.Schema.Type<typeof Address>;

export const Link = Schema.Struct({
  uri: Schema.String,
  kind: Schema.optional(Schema.NullOr(Schema.String)),
  contexts: Flags,
  label: Schema.optional(Schema.NullOr(Schema.String)),
});
export type Link = Schema.Schema.Type<typeof Link>;

export const Note = Schema.Struct({ note: Schema.String });
export type Note = Schema.Schema.Type<typeof Note>;

/** A `PartialDate` (`year`/`month`/`day`) or a `Timestamp` (`utc`); both shapes decode here. */
export const AnniversaryDate = Schema.Struct({
  year: Schema.optional(Schema.NullOr(Schema.Number)),
  month: Schema.optional(Schema.NullOr(Schema.Number)),
  day: Schema.optional(Schema.NullOr(Schema.Number)),
  utc: Schema.optional(Schema.NullOr(Schema.String)),
});
export type AnniversaryDate = Schema.Schema.Type<typeof AnniversaryDate>;

export const Anniversary = Schema.Struct({
  kind: Schema.String,
  date: AnniversaryDate,
});
export type Anniversary = Schema.Schema.Type<typeof Anniversary>;

export const Media = Schema.Struct({
  kind: Schema.String,
  uri: Schema.String,
  pref: Schema.optional(Schema.NullOr(Schema.Number)),
});
export type Media = Schema.Schema.Type<typeof Media>;

/** A contact card (RFC 9610 §3, JSContact `Card`). Only the properties the mapper reads are declared. */
export const ContactCard = Schema.Struct({
  id: Schema.String,
  uid: Schema.optional(Schema.NullOr(Schema.String)),
  kind: Schema.optional(Schema.NullOr(Schema.String)),
  addressBookIds: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.Boolean))),
  name: Schema.optional(Schema.NullOr(Name)),
  /** Pre-RFC drafts: the display name as a plain string. */
  fullName: Schema.optional(Schema.NullOr(Schema.String)),
  nicknames: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.Struct({ name: Schema.String })))),
  emails: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, EmailAddress))),
  phones: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Phone))),
  organizations: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Organization))),
  titles: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Title))),
  addresses: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Address))),
  links: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Link))),
  notes: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Note))),
  anniversaries: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Anniversary))),
  media: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Media))),
  updated: Schema.optional(Schema.NullOr(Schema.String)),
});
export type ContactCard = Schema.Schema.Type<typeof ContactCard>;

//
// Method-result schemas.
//

export const AddressBookGetResult = Schema.Struct({
  accountId: Schema.optional(Schema.String),
  state: Schema.optional(Schema.String),
  list: Schema.Array(AddressBook),
  notFound: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
});
export type AddressBookGetResult = Schema.Schema.Type<typeof AddressBookGetResult>;

export const ContactCardGetResult = Schema.Struct({
  accountId: Schema.optional(Schema.String),
  state: Schema.optional(Schema.String),
  list: Schema.Array(ContactCard),
  notFound: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
});
export type ContactCardGetResult = Schema.Schema.Type<typeof ContactCardGetResult>;
