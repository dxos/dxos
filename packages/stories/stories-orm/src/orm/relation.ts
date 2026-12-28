//
// Copyright 2026 DXOS.org
//

import { Obj, Relation } from '@dxos/echo';

/** Whether a relation ends on `object`, replicated or mapped, by the address the relation holds. */
export const isRelationTo = (relation: Relation.Unknown, object: Obj.Unknown): boolean =>
  // A relation names a replicated object with no space, which `Obj.getURI` adds by default.
  Relation.getTargetURI(relation) === Obj.getURI(object, { prefer: 'relative' });
