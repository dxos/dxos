//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { useEffect, useMemo, useRef } from 'react';

import { Blob, Database, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type HtmlSrcResolver } from '@dxos/react-ui-html';
import { type Message } from '@dxos/types';

/**
 * Resolves `<img src="cid:...">` references (inline attachments, per RFC 2392) against a message's
 * attachments, mirroring the `Database.load` → `Blob.url()`/`Blob.read()`+`createObjectURL()` fallback
 * used by `useImageUrl`/`plugin-file`'s image decorations.
 *
 * Lives here rather than in the renderer so the shared UI package stays free of ECHO: the resolver is
 * built where the database already is, and `Html` only sees `(src) => Promise<string | undefined>`.
 *
 * `Html` never revokes what a resolver returns, so this hook owns what it mints: one URL per attachment, reused
 * when `Html` remounts and revoked on unmount. The backend's own URL is shared with every other caller and is
 * never revoked.
 */
export const useCidResolver = (
  attachments: readonly Message.Attachment[] | undefined,
  db: Database.Database | undefined,
): HtmlSrcResolver | undefined => {
  // ECHO's reactive proxy can return a fresh array reference on every access, so a stable primitive key
  // stands in for `attachments` — keying on the array itself would rebuild the resolver (and re-resolve
  // every image) on unrelated renders.
  const attachmentsKey =
    attachments?.map((attachment) => `${attachment.contentId ?? ''}:${attachment.ref.uri}`).join(',') ?? '';

  // Lookups by attachment URI, kept for the hook's lifetime.
  const lookupsRef = useRef(new Map<string, Promise<string | undefined>>());
  const mintedRef = useRef(new Set<string>());
  // A lookup can settle after unmount, past the cleanup that revokes; it must not mint then.
  const disposedRef = useRef(false);
  useEffect(() => {
    // Reset on mount: StrictMode runs the cleanup and mounts again.
    disposedRef.current = false;
    const lookups = lookupsRef.current;
    const minted = mintedRef.current;
    return () => {
      disposedRef.current = true;
      for (const url of minted) {
        URL.revokeObjectURL(url);
      }
      minted.clear();
      lookups.clear();
    };
  }, []);

  return useMemo<HtmlSrcResolver | undefined>(() => {
    if (!db || !attachmentsKey) {
      return undefined;
    }

    const byContentId = new Map(
      (attachments ?? [])
        .filter((attachment): attachment is Message.Attachment & { contentId: string } => !!attachment.contentId)
        .map((attachment) => [attachment.contentId, attachment]),
    );

    return async (src) => {
      if (!src.startsWith('cid:')) {
        return undefined;
      }
      const attachment = byContentId.get(src.slice('cid:'.length).replace(/^<|>$/g, ''));
      if (!attachment) {
        return undefined;
      }

      const key = attachment.ref.uri.toString();
      const existing = lookupsRef.current.get(key);
      if (existing) {
        return existing;
      }

      const lookup = EffectEx.runPromise(
        Effect.gen(function* () {
          const blob = yield* Database.load(attachment.ref);
          if (!Obj.instanceOf(Blob.Blob, blob)) {
            return undefined;
          }
          const urlOption = yield* Blob.url(blob);
          if (Option.isSome(urlOption)) {
            return urlOption.value;
          }
          const bytes = yield* Blob.read(blob);
          if (disposedRef.current) {
            return undefined;
          }
          // `Uint8Array` is generic over `ArrayBufferLike` (incl. `SharedArrayBuffer`) while DOM's
          // `BlobPart` only covers `ArrayBuffer`-backed views — a gap between the DOM lib types and
          // the TS standard lib, not fixable by typing `bytes` differently.
          const url = URL.createObjectURL(new globalThis.Blob([bytes as BlobPart], { type: blob.type }));
          mintedRef.current.add(url);
          return url;
        }).pipe(
          Effect.provide(Database.layer(db)),
          Effect.catch(() => Effect.succeed(undefined)),
        ),
      ).then((url) => {
        if (!url) {
          // Not kept: the blob may load later.
          lookupsRef.current.delete(key);
        }
        return url;
      });
      lookupsRef.current.set(key, lookup);
      return lookup;
    };
    // `attachmentsKey` stands in for `attachments` (see above).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, attachmentsKey]);
};
