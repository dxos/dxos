//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { describe, it } from '@effect/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import * as Effect from 'effect/Effect';
import React from 'react';
import { afterEach } from 'vitest';

import { AiContext } from '@dxos/assistant';
import { Event } from '@dxos/async';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer, closeFeedWrites } from '@dxos/echo-client/testing';
import { Connection } from '@dxos/link';
import * as Theme from '@dxos/react-ui/Theme';
import * as Toast from '@dxos/react-ui/Toast';

import { translations } from '#translations';

import { ChatErrorToast } from './ChatErrorToast.tsx';
import { type ChatEvent } from './events.ts';

describe('ChatErrorToast', () => {
  afterEach(cleanup);

  it.live('tells of a connector change that was not saved, and of an error of a control', ({ expect }) =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const connection = yield* Database.add(Obj.make(Connection.Connection, { name: 'Test' }));
      const context = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => context.open());
      const event = new Event<ChatEvent>();
      render(
        <Theme.TranslationsProvider resourceExtensions={translations}>
          <Toast.Provider>
            <ChatErrorToast event={event} context={context} />
            <Toast.Toaster />
          </Toast.Provider>
        </Theme.TranslationsProvider>,
      );
      expect(screen.queryByTestId('assistant.error-toast')).toBeNull();

      const connect = yield* closeFeedWrites(db);
      yield* Effect.promise(() =>
        act(async () => {
          await expect(context.setConnection(Ref.make(connection), false)).rejects.toThrow();
        }),
      );
      yield* Effect.promise(() => screen.findByText('Change not saved'));

      act(() => event.emit({ type: 'error', error: new Error('No such command.') }));
      yield* Effect.promise(() => screen.findByText('No such command.'));
      expect(screen.getByTestId('assistant.error-toast').textContent).toContain('AI service error');
      yield* connect;
      yield* Effect.promise(() => context.close());
    }).pipe(Effect.scoped, Effect.provide(TestDatabaseLayer({ types: [Feed.Feed, Connection.Connection] }))),
  );
});
