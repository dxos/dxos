//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { describe, test } from 'vitest';

import { splitChanges } from './change-chunks.ts';

describe('splitChanges', () => {
  test('reads the hash and dependencies decodeChange reports', ({ expect }) => {
    let doc = A.from<{ text?: string; count?: number }>({});
    const left = A.change(A.clone(doc), (draft) => (draft.text = 'x'.repeat(1024)));
    const right = A.change(A.clone(doc), (draft) => (draft.count = 1));
    doc = A.merge(left, right);
    doc = A.change(doc, (draft) => (draft.count = 2));

    const bytes = A.saveSince(doc, []);
    const changes = splitChanges(bytes);
    expect(changes.length).toBe(A.getAllChanges(doc).length);
    expect(changes.some((change) => change.deps.length > 1)).toBe(true);
    for (const change of changes) {
      const { hash, deps } = A.decodeChange(change.bytes);
      expect(change.hash).toBe(hash);
      expect(change.deps).toEqual(deps);
    }
  });

  test('rejects a change whose checksum does not match', ({ expect }) => {
    const doc = A.change(A.from({}), (draft: { text?: string }) => (draft.text = 'hello'));
    const bytes = A.saveSince(doc, []).slice();
    bytes[bytes.length - 1] ^= 0xff;
    expect(() => splitChanges(bytes)).toThrow(/checksum/);
  });
});
