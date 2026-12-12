//
// Copyright 2026 DXOS.org
//

import { Jmap, type JmapContacts } from '#apis';
import { type ContactsDataset } from '#services';

export const TEST_ADDRESS_BOOK_ID = 'ab-1';

/** A session granting mail and contacts, as a Fastmail token with the contacts scope does. */
export const contactsSession = ({ contacts = true }: { contacts?: boolean } = {}): Jmap.Session => ({
  apiUrl: 'https://jmap.test/api/',
  downloadUrl: 'https://jmap.test/download/{accountId}/{blobId}/{name}?type={type}',
  username: 'test@jmap.test',
  primaryAccounts: {
    'urn:ietf:params:jmap:mail': 'test-account',
    ...(contacts ? { [Jmap.CONTACTS_CAPABILITY]: 'test-account' } : {}),
  },
  capabilities: {
    'urn:ietf:params:jmap:core': {},
    'urn:ietf:params:jmap:mail': {},
    ...(contacts ? { [Jmap.CONTACTS_CAPABILITY]: {} } : {}),
  },
});

/** A JSContact card in {@link TEST_ADDRESS_BOOK_ID}. Deterministic for a given index. */
export const makeContactCard = (
  index: number,
  overrides: Partial<JmapContacts.ContactCard> = {},
): JmapContacts.ContactCard => ({
  id: `card-${index}`,
  uid: `urn:uuid:card-${index}`,
  kind: 'individual',
  addressBookIds: { [TEST_ADDRESS_BOOK_ID]: true },
  name: {
    components: [
      { kind: 'given', value: 'Contact' },
      { kind: 'surname', value: String(index) },
    ],
  },
  emails: { e1: { address: `contact${index}@example.com`, contexts: { work: true } } },
  ...overrides,
});

/** A {@link ContactsDataset} for `JmapContactsApi.mock`. */
export const generateContactsDataset = ({
  count = 3,
  state,
  contacts = true,
}: { count?: number; state?: string; contacts?: boolean } = {}): ContactsDataset => ({
  session: contactsSession({ contacts }),
  addressBooks: [{ id: TEST_ADDRESS_BOOK_ID, name: 'Personal' }],
  cards: Array.from({ length: count }, (_unused, index) => makeContactCard(index)),
  ...(state ? { state } : {}),
});
