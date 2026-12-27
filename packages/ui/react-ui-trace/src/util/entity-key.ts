//
// Copyright 2026 DXOS.org
//

import { EID } from '@dxos/keys';

/** Entity id of an ECHO URI, so the space-relative and absolute forms of one reference compare equal. */
export const entityKey = (uri: string): string => {
  const eid = EID.tryParse(uri);
  return (eid && EID.getEntityId(eid)) ?? uri;
};
