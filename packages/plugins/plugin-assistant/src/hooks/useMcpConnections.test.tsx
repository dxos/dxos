//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { describe, it } from '@effect/vitest';
import { renderHook, waitFor } from '@testing-library/react';
import * as Effect from 'effect/Effect';

import { AiContext } from '@dxos/assistant';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Connection } from '@dxos/link';

import { useBindingsKnown, useConnectionStates } from './useMcpConnections.ts';

describe('useBindingsKnown', () => {
  it.live('is true only once the saved connection choices are read', ({ expect }) =>
    Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const connection = yield* Database.add(Obj.make(Connection.Connection, { name: 'Test' }));
      const writer = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => writer.open());
      yield* Effect.promise(() => writer.setConnection(Ref.make(connection), false));
      yield* Effect.promise(() => writer.close());

      const binder = new AiContext.Binder({ feed, runtime });
      const { result, unmount } = renderHook(() => ({
        known: useBindingsKnown(binder),
        on: AiContext.isConnectionOn(useConnectionStates(binder), connection),
      }));
      expect(result.current).toEqual({ known: false, on: true });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => waitFor(() => expect(result.current).toEqual({ known: true, on: false })));
      unmount();
      yield* Effect.promise(() => binder.close());
    }).pipe(Effect.provide(TestDatabaseLayer({ types: [Feed.Feed, Connection.Connection] }))),
  );
});
