//
// Copyright 2026 DXOS.org
//

import { type TagHue } from '@dxos/react-ui/Tag';

export type CardKind = 'company' | 'person' | 'task' | 'file';

export type CardData = {
  id: string;
  kind: CardKind;
  title: string;
  description: string;
};

type Kind = { label: string; icon: string; hue: TagHue };

export const KINDS: Record<CardKind, Kind> = {
  company: { label: 'Company', icon: 'ph--buildings--regular', hue: 'blue' },
  person: { label: 'Person', icon: 'ph--user--regular', hue: 'green' },
  task: { label: 'Task', icon: 'ph--check-circle--regular', hue: 'amber' },
  file: { label: 'File', icon: 'ph--file--regular', hue: 'purple' },
};

/** Every kind, in the order that each container lists them. */
export const ALL_KINDS: readonly CardKind[] = ['company', 'person', 'task', 'file'];

/** The three containers, each with its own form for a card: a chip in the text, a row, and a card. */
export type ColumnKind = 'editor' | 'list' | 'board';

/** The kinds of card that each container accepts. */
export type Rules = Record<ColumnKind, readonly CardKind[]>;

export const ACCEPT_ALL: Rules = { editor: ALL_KINDS, list: ALL_KINDS, board: ALL_KINDS };

/** A company goes anywhere, a person and a task to two of the containers, and a file only stays in the list. */
export const ACCEPT_SOME: Rules = {
  editor: ['company', 'person', 'task'],
  list: ['company', 'person', 'file'],
  board: ['company', 'task'],
};

const CARDS: readonly CardData[] = [
  { id: 'riverbend', kind: 'company', title: 'Riverbend Foods', description: 'Regional grocer with 40 stores.' },
  { id: 'ada', kind: 'person', title: 'Ada Moreno', description: 'Head of operations at Riverbend Foods.' },
  { id: 'pricing', kind: 'task', title: 'Draft the pricing', description: 'Two tiers, with a volume discount.' },
  { id: 'northwind', kind: 'company', title: 'Northwind Energy', description: 'Wind farms across the north coast.' },
  { id: 'tomas', kind: 'person', title: 'Tomas Lind', description: 'Buys software for Northwind Energy.' },
  { id: 'contract', kind: 'file', title: 'Contract.pdf', description: 'Signed copy, 12 pages.' },
  { id: 'demo', kind: 'task', title: 'Prepare the demo', description: 'Use the data from the pilot.' },
  { id: 'harbor', kind: 'company', title: 'Harbor Logistics', description: 'Freight for three ports.' },
  { id: 'review', kind: 'task', title: 'Review the contract', description: 'Check the renewal terms.' },
];

const byId = new Map(CARDS.map((card) => [card.id, card]));

export const getCard = (id: string): CardData | undefined => byId.get(id);

export const getCards = (ids: readonly string[]): CardData[] => ids.flatMap((id) => getCard(id) ?? []);

export const getId = ({ id }: CardData) => id;

/** A drag's data is untyped, and a card is only what this fixture holds. */
export const isCard = (value: unknown): value is CardData => CARDS.some((card) => card === value);
