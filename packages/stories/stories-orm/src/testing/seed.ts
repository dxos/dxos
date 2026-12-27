//
// Copyright 2026 DXOS.org
//

import { type Database, Filter, Obj, Order, Query, Ref } from '@dxos/echo';
import { EID } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

const ORGANIZATION_NAME = 'Aardvark Replicated Co';
const PERSON_NAME = 'Aaron Replicated';

/**
 * Adds an organization and a person the space replicates, so the lists show them beside mapped rows. Each is added
 * only if the space has none yet, as a story opens the same space again whenever its args change.
 */
export const seedSpace = async (db: Database.Database, signal?: AbortSignal): Promise<void> => {
  const [organization] = await db.query(Filter.type(Organization.Organization, { name: ORGANIZATION_NAME })).run();
  // Read right before each `add`: a seed that was given up must not add beside the one that took its place.
  if (signal?.aborted) {
    return;
  }
  if (!organization) {
    db.add(Obj.make(Organization.Organization, { name: ORGANIZATION_NAME, status: 'active' }));
  }

  const [person] = await db.query(Filter.type(Person.Person, { fullName: PERSON_NAME })).run();
  const organizations = await db
    .query(Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc')).limit(2))
    .run();
  if (signal?.aborted) {
    return;
  }
  const mapped = organizations.find((candidate) => Obj.getMeta(candidate).keys.length > 0);
  if (!person && mapped) {
    // The ref carries only the id: `Ref.make` would copy the row into the space.
    db.add(
      Obj.make(Person.Person, {
        fullName: PERSON_NAME,
        jobTitle: 'Lives in the space',
        organization: Ref.fromURI(EID.make({ spaceId: db.spaceId, entityId: mapped.id })),
      }),
    );
  }
  await db.flush({ indexes: true });
};
