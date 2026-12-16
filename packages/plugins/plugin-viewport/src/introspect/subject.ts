//
// Copyright 2026 DXOS.org
//

import { Obj } from '@dxos/echo';

import type * as ViewportService from '../types/ViewportService.ts';

/** ECHO objects summarize to identity — a result must be O(nodes), never O(space). */
export const summarizeSubject = (data: unknown): ViewportService.Subject | undefined => {
  if (data == null || typeof data !== 'object') {
    return undefined;
  }
  if (Obj.isObject(data)) {
    return {
      dxn: String(Obj.getURI(data)),
      typename: Obj.getTypename(data),
      name: Obj.getLabel(data),
    };
  }
  if ('id' in data && typeof data.id === 'string') {
    return { id: data.id };
  }
  return undefined;
};
