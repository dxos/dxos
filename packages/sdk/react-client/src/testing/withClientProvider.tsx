//
// Copyright 2024 DXOS.org
//

import { type Decorator, type StoryContext } from '@storybook/react-vite';
import React, { type ComponentType, type PropsWithChildren, useCallback, useMemo, useRef, useState } from 'react';

import { Trigger } from '@dxos/async';
import { type Client } from '@dxos/client';
import { type Space } from '@dxos/client/echo';
import { TestBuilder, performInvitation } from '@dxos/client/testing';
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import * as Status from '@dxos/react-ui/Status';
import { type MaybePromise } from '@dxos/util';

import { ClientProvider, type ClientProviderProps } from '../client/index.ts';
import { ClientStory } from './context.tsx';

type InitializeProps = {
  createIdentity?: boolean;
  createSpace?: boolean;
  /** Runs before the identity is created, so it can create a named one; `index` is the client's place in the story. */
  onInitialized?: (client: Client, index: number) => MaybePromise<void>;
  onCreateIdentity?: (props: { client: Client }, context: StoryContext | any) => MaybePromise<void>;
  // NOTE: context must be untyped until ClientRepeater is removed.
  onCreateSpace?: (props: { client: Client; space: Space }, context: StoryContext | any) => MaybePromise<void>;
};

/**
 * Initialize client, identity and first space.
 */
const initializeClient = async (
  client: Client,
  { createIdentity, createSpace, onCreateIdentity, onCreateSpace, onInitialized }: InitializeProps,
  context: StoryContext,
  index = 0,
): Promise<ClientStory> => {
  await onInitialized?.(client, index);

  if (createIdentity || createSpace) {
    if (!client.halo.identity.get()) {
      await client.halo.createIdentity();
      await onCreateIdentity?.({ client }, context);
    }
  }

  let space: Space | undefined;
  if (createSpace) {
    space = await client.spaces.create({ name: 'Test Space' });
    await space.waitUntilReady(); // Is this required?
    await onCreateSpace?.({ client, space }, context);
  }

  return { space, spaceId: space?.id };
};

export type WithClientProviderProps = InitializeProps & Omit<ClientProviderProps, 'onInitialized'>;

/**
 * Decorator that provides the client context.
 */
export const withClientProvider = ({
  createIdentity,
  createSpace,
  onCreateSpace,
  onCreateIdentity,
  onInitialized,
  ...props
}: WithClientProviderProps = {}): Decorator => {
  return (Story, context) => {
    const [data, setData] = useState<ClientStory>({});
    const handleInitialized = async (client: Client) => {
      const data = await initializeClient(
        client,
        {
          createIdentity,
          createSpace,
          onCreateSpace,
          onCreateIdentity,
          onInitialized,
        },
        context,
      );

      setData(data);
    };

    return (
      <Status.ErrorBoundary name='client-provider'>
        <ClientProvider onInitialized={handleInitialized} {...props}>
          <ClientStory.Provider value={data}>
            <Story />
          </ClientStory.Provider>
        </ClientProvider>
      </Status.ErrorBoundary>
    );
  };
};

type LocalServicesOptions = NonNullable<Parameters<TestBuilder['createLocalClientServices']>[0]>;

// TODO(burdon): Implement context per client for context.
// TODO(burdon): Callback once all invitations have completed.
// TODO(burdon): Delay/jitter for creation of other clients.
export type WithMultiClientProviderProps = InitializeProps &
  Omit<ClientProviderProps, 'onInitialized'> & {
    numClients?: number;
    /** One relay (e.g. `MemoryEdgeInbox`) shared by every client, so they can message each other without EDGE. */
    inboxRelay?: LocalServicesOptions['inboxRelay'];
    /**
     * One relay (e.g. `MemoryEdgeFeeds`) shared by every client, so feed contents (thread messages, facts) reach the
     * others without EDGE; the space's documents replicate either way.
     */
    feedRelay?: LocalServicesOptions['feedRelay'];
    /**
     * Wraps each client's story inside its `ClientProvider`, so the client can host what the story
     * needs per client — e.g. a plugin manager adopting it (see plugin-client's `ClientPluginManager`).
     */
    wrapper?: ComponentType<PropsWithChildren<{ index: number }>>;
  };

/**
 * Decorator that creates a scaffold for multiple clients.
 * Orchestrates invitations between a randomly selected host and the remaining clients.
 */
export const withMultiClientProvider = ({
  numClients = 2,
  createIdentity,
  createSpace,
  onCreateSpace,
  onCreateIdentity,
  onInitialized,
  inboxRelay,
  feedRelay,
  wrapper: Wrapper,
  ...props
}: WithMultiClientProviderProps): Decorator => {
  return (Story, context) => {
    const spaceReady = useRef(new Trigger<Space | undefined>());
    const [spaceId, setSpaceId] = useState<SpaceId>();

    const clients = useMemo(() => {
      const buidler = new TestBuilder();
      return Array.from({ length: numClients }).map(() => {
        return {
          services: buidler.createLocalClientServices({ inboxRelay, feedRelay }),
        };
      });
    }, [numClients]);

    // Handle invitations.
    // NOTE: The zeroth client isn't necessarily the first to be initialized.
    const handleInitialized = useCallback(async (client: Client, index: number) => {
      if (index === 0) {
        // Initialize host.
        const { space } = await initializeClient(
          client,
          {
            createIdentity,
            createSpace,
            onCreateSpace,
            onCreateIdentity,
            onInitialized,
          },
          context,
          index,
        );

        log.info('inviting', { index, spaceId: space?.id });
        setSpaceId(space?.id);
        spaceReady.current.wake(space);
      } else {
        // Initialize guest.
        await initializeClient(client, { createIdentity, onInitialized }, context, index);

        log.info('waiting', { index });
        const space = await spaceReady.current.wait();
        if (space) {
          log.info('joining', { index, spaceId: space.id });
          await Promise.all(
            performInvitation({
              host: space,
              guest: client.spaces,
            }),
          );
        }
      }
    }, []);

    return (
      <div className='dx-cover grid grid-flow-col auto-cols-fr gap-4 overflow-hidden'>
        {clients.map((client, index) => (
          <ClientProvider
            key={index}
            services={client.services}
            onInitialized={(client) => handleInitialized(client, index)}
            {...props}
          >
            <ClientStory.Provider value={{ index, spaceId }}>
              <Status.ErrorBoundary name='client-provider'>
                {Wrapper ? (
                  <Wrapper index={index}>
                    <Story />
                  </Wrapper>
                ) : (
                  <Story />
                )}
              </Status.ErrorBoundary>
            </ClientStory.Provider>
          </ClientProvider>
        ))}
      </div>
    );
  };
};
