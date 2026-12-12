//
// Copyright 2026 DXOS.org
//

import { Obj } from '@dxos/echo';
import { type Person } from '@dxos/types';

import { type JmapContacts } from '#apis';

import { JMAP_DOMAIN } from '../../constants.ts';

/** Person props for a card, keyed by the card id so later syncs find-or-update it. */
export type MappedPerson = Obj.MakeProps<typeof Person.Person> & {
  [Obj.Meta]: { keys: { source: string; id: string }[] };
};

/** Entries of a JSContact id-keyed map, most preferred first (`pref` 1 is highest; absent sorts last). */
const byPref = <T extends { pref?: number | null }>(map: Readonly<Record<string, T>> | null | undefined): T[] =>
  Object.values(map ?? {}).sort((left, right) => (left.pref ?? 101) - (right.pref ?? 101));

/** A label for a JSContact entry: its own label, else its first context or feature (`work`, `mobile`). */
const labelOf = (entry: {
  label?: string | null;
  contexts?: Readonly<Record<string, boolean>> | null;
  features?: Readonly<Record<string, boolean>> | null;
}): string | undefined =>
  entry.label ??
  Object.keys(entry.features ?? {}).find((key) => key !== 'voice') ??
  Object.keys(entry.contexts ?? {})[0];

/** The kind of a name component, across the RFC (`kind`) and draft (`type`) spellings. */
const componentKind = (component: JmapContacts.NameComponent): string | undefined =>
  component.kind ?? component.type ?? undefined;

const NAME_ORDER = ['title', 'given', 'given2', 'surname', 'surname2', 'generation', 'credential'];

const fullNameOf = (card: JmapContacts.ContactCard): string | undefined => {
  const full = card.name?.full ?? card.fullName;
  if (full && full.trim().length > 0) {
    return full.trim();
  }
  const components = (card.name?.components ?? []).filter((component) => componentKind(component) !== 'separator');
  const ordered = NAME_ORDER.flatMap((kind) =>
    components.filter((component) => componentKind(component) === kind).map((component) => component.value),
  );
  const joined = (ordered.length > 0 ? ordered : components.map((component) => component.value)).join(' ').trim();
  return joined.length > 0 ? joined : undefined;
};

const STREET_KINDS = new Set(['number', 'name', 'direction', 'block']);
const EXTENDED_KINDS = new Set(['apartment', 'room', 'floor', 'building']);

const addressOf = (address: JmapContacts.Address) => {
  const components = address.components ?? [];
  const pick = (kinds: Set<string>) =>
    components
      .filter((component) => component.kind && kinds.has(component.kind))
      .map((component) => component.value)
      .join(' ')
      .trim() || undefined;
  const one = (kind: string) => components.find((component) => component.kind === kind)?.value;
  const street = pick(STREET_KINDS) ?? address.street ?? undefined;
  const extended = pick(EXTENDED_KINDS);
  const locality = one('locality') ?? address.locality ?? undefined;
  const region = one('region') ?? address.region ?? undefined;
  const postalCode = one('postcode') ?? address.postcode ?? undefined;
  const country = one('country') ?? address.country ?? address.countryCode ?? undefined;
  return {
    ...(street ? { street } : {}),
    ...(extended ? { extended } : {}),
    ...(locality ? { locality } : {}),
    ...(region ? { region } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(country ? { country } : {}),
  };
};

const birthdayOf = (card: JmapContacts.ContactCard): string | undefined => {
  const birth = Object.values(card.anniversaries ?? {}).find((anniversary) => anniversary.kind === 'birth');
  if (!birth) {
    return undefined;
  }
  const { year, month, day, utc } = birth.date;
  if (utc) {
    return utc.slice(0, 10);
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  if (year && month && day) {
    return `${year}-${pad(month)}-${pad(day)}`;
  }
  return month && day ? `--${pad(month)}-${pad(day)}` : undefined;
};

/**
 * Maps a JSContact card to `Person` props — the same fields the Google contacts mapper fills — keyed
 * by the card id. Undefined for a card that is not a person (a group, an organization, a location).
 */
export const mapContactCard = (card: JmapContacts.ContactCard): MappedPerson | undefined => {
  if (card.kind && card.kind !== 'individual') {
    return undefined;
  }

  const fullName = fullNameOf(card);
  const nickname = Object.values(card.nicknames ?? {})[0]?.name;
  const emails = byPref(card.emails).map((email) => {
    const label = labelOf(email);
    return { ...(label ? { label } : {}), value: email.address };
  });
  const phoneNumbers = byPref(card.phones).map((phone) => {
    const label = labelOf(phone);
    return { ...(label ? { label } : {}), value: phone.number };
  });
  const addresses = byPref(card.addresses).flatMap((address) => {
    const value = addressOf(address);
    if (!value.street && !value.locality && !value.country) {
      return [];
    }
    const label = labelOf(address);
    return [{ ...(label ? { label } : {}), value }];
  });
  const urls = Object.values(card.links ?? {})
    .filter((link) => /^https?:/i.test(link.uri))
    .map((link) => {
      const label = labelOf(link) ?? link.kind ?? undefined;
      return { ...(label ? { label } : {}), value: link.uri };
    });
  const titles = Object.values(card.titles ?? {});
  const jobTitle = (titles.find((title) => !title.kind || title.kind === 'title') ?? titles[0])?.name;
  const department = Object.values(card.organizations ?? {})[0]?.units?.[0]?.name;
  const notes = Object.values(card.notes ?? {})[0]?.note;
  // Only linkable images: inline `data:` photos can be megabytes and would bloat the Person.
  const image = byPref(card.media).find((media) => media.kind === 'photo' && /^https?:/i.test(media.uri))?.uri;
  const birthday = birthdayOf(card);

  return {
    [Obj.Meta]: { keys: [{ source: JMAP_DOMAIN, id: card.id }] },
    ...(fullName ? { fullName } : {}),
    ...(nickname ? { nickname } : {}),
    ...(jobTitle ? { jobTitle } : {}),
    ...(department ? { department } : {}),
    ...(notes ? { notes } : {}),
    ...(image ? { image } : {}),
    ...(birthday ? { birthday } : {}),
    ...(emails.length > 0 ? { emails } : {}),
    ...(phoneNumbers.length > 0 ? { phoneNumbers } : {}),
    ...(addresses.length > 0 ? { addresses } : {}),
    ...(urls.length > 0 ? { urls } : {}),
  };
};
