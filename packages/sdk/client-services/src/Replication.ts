//
// Copyright 2024 DXOS.org
//

import { decode as decodeCbor, encode as encodeCbor } from 'cbor-x';

import { Event, Mutex, scheduleMicroTask, scheduleTask } from '@dxos/async';
import { Context, Resource } from '@dxos/context';
import { type EdgeConnection } from '@dxos/edge-client';
import { EdgeConnectionClosedError, EdgeIdentityChangedError } from '@dxos/edge-client';
import { type HypercoreWrapper } from '@dxos/feed-store';
import { invariant } from '@dxos/invariant';
import { PublicKey, type SpaceId } from '@dxos/keys';
import { log, logInfo } from '@dxos/log';
import { EdgeService } from '@dxos/protocols';
import { buf } from '@dxos/protocols/buf';
import { EdgeStatus_ConnectionState } from '@dxos/protocols/buf/dxos/client/services_pb';
import {
  type Message as RouterMessage,
  MessageSchema as RouterMessageSchema,
} from '@dxos/protocols/buf/dxos/edge/messenger_pb';
import type { FeedBlock, ProtocolMessage } from '@dxos/protocols/feed-replication';
import { ComplexMap, ComplexSet, arrayToBuffer, bufferToArray, defaultMap, rangeFromTo } from '@dxos/util';

/** First wait for a `metadata` reply before asking again; doubles up to {@link METADATA_RETRY_MAX_MS}. */
const METADATA_RETRY_INITIAL_MS = 5_000;
const METADATA_RETRY_MAX_MS = 60_000;

export type EdgeFeedReplicatorProps = {
  messenger: EdgeConnection;
  spaceId: SpaceId;
  /** Overrides {@link METADATA_RETRY_INITIAL_MS}. */
  metadataRetryMs?: number;
};

export class EdgeFeedReplicator extends Resource {
  private readonly _messenger: EdgeConnection;

  @logInfo
  private readonly _spaceId: SpaceId;

  private readonly _feeds = new ComplexMap<PublicKey, HypercoreWrapper<any>>(PublicKey.hash);

  private _connectionCtx?: Context = undefined;
  private _connected = false;
  /**
   * Feed length at service.
   */
  private _remoteLength = new ComplexMap<PublicKey, number>(PublicKey.hash);

  /**
   * Protects against concurrent pushes so that remote length is updated consistently.
   */
  private _pushMutex = new ComplexMap<PublicKey, Mutex>(PublicKey.hash);

  /** Every block below this is held or already requested on this connection. */
  private _requestedUpTo = new ComplexMap<PublicKey, number>(PublicKey.hash);

  /**
   * Feeds asked for metadata on this connection that EDGE has not answered.
   *
   * EDGE drops replication frames from a socket that connected before its identity had an account,
   * without a reply, and rebinds the socket only when a later such frame finds the account. A
   * request sent once would leave the space without its feeds for the life of the connection.
   */
  private _awaitingMetadata = new ComplexSet<PublicKey>(PublicKey.hash);

  /** Whether this connection has a probe pending for {@link _awaitingMetadata}. */
  private _metadataProbePending = false;

  private readonly _metadataRetryMs: number;

  constructor({ messenger, spaceId, metadataRetryMs = METADATA_RETRY_INITIAL_MS }: EdgeFeedReplicatorProps) {
    super();
    this._messenger = messenger;
    this._spaceId = spaceId;
    this._metadataRetryMs = metadataRetryMs;
  }

  protected override async _open(): Promise<void> {
    log('open');
    // TODO: handle reconnects
    this._ctx.onDispose(
      this._messenger.onMessage((message: RouterMessage) => {
        if (!message.serviceId) {
          return;
        }
        const [service, ...rest] = message.serviceId.split(':');
        if (service !== EdgeService.FEED_REPLICATOR) {
          return;
        }

        const [spaceId] = rest;
        if (spaceId !== this._spaceId) {
          // Every space's replicator sees every peer's feed messages on the shared edge
          // connection, so each message is dropped by all but one replicator — O(spaces^2) lines
          // per sync round at anything above verbose.
          log.verbose('spaceID mismatch', { spaceId, _spaceId: this._spaceId });
          return;
        }

        const payload = decodeCbor(message.payload!.value) as ProtocolMessage;
        log('receive', { from: message.source, feedKey: payload.feedKey, type: payload.type });
        this._onMessage(payload);
      }),
    );

    this._ctx.onDispose(
      this._messenger.onReconnected(() => {
        scheduleMicroTask(this._ctx, () => this._handleReconnect());
      }),
    );
  }

  private async _handleReconnect(): Promise<void> {
    await this._resetConnection();
    if (this._messenger.status.state === EdgeStatus_ConnectionState.CONNECTED) {
      this._startReplication();
    }
  }

  protected override async _close(): Promise<void> {
    log('close');
    await this._resetConnection();
  }

  private _startReplication(): void {
    this._connected = true;
    const connectionCtx = this._createConnectionContext();
    this._connectionCtx = connectionCtx;
    log('connection context created');
    scheduleMicroTask(connectionCtx, async () => {
      for (const feed of this._feeds.values()) {
        await this._replicateFeed(connectionCtx, feed);
      }
    });
  }

  private async _resetConnection(): Promise<void> {
    log('resetConnection');
    this._connected = false;
    await this._connectionCtx?.dispose();
    this._connectionCtx = undefined;
    this._remoteLength.clear();
    this._requestedUpTo.clear();
    this._awaitingMetadata.clear();
    this._metadataProbePending = false;
  }

  async addHypercore(feed: HypercoreWrapper<any>): Promise<void> {
    log('addHypercore', { key: feed.key, connected: this._connected, hasConnectionCtx: !!this._connectionCtx });
    this._feeds.set(feed.key, feed);

    if (this._connected && this._connectionCtx) {
      await this._replicateFeed(this._connectionCtx, feed);
    }
  }

  private _getPushMutex(key: PublicKey): Mutex {
    return defaultMap(this._pushMutex, key, () => new Mutex());
  }

  private async _replicateFeed(ctx: Context, feed: HypercoreWrapper<any>): Promise<void> {
    log('replicateFeed', { key: feed.key });
    this._awaitingMetadata.add(feed.key);
    await this._sendMessage(ctx, {
      type: 'get-metadata',
      feedKey: feed.key.toHex(),
    });
    if (!this._metadataProbePending) {
      this._metadataProbePending = true;
      this._probeUnansweredMetadata(ctx, this._metadataRetryMs);
    }

    Event.wrap(feed.core as any, 'append').on(ctx, async () => {
      await this._pushBlocksIfNeeded(feed);
    });
  }

  /**
   * Re-asks for one unanswered feed per tick, backing off: one frame is enough to have EDGE re-check
   * the account, and the reconnect that follows re-requests every feed, so an identity that never gets
   * an account costs one frame a minute rather than one per feed. Scheduled on the connection context,
   * so a reconnect cancels it.
   */
  private _probeUnansweredMetadata(ctx: Context, delay: number): void {
    scheduleTask(
      ctx,
      async () => {
        const [feedKey] = this._awaitingMetadata;
        if (!feedKey) {
          this._metadataProbePending = false;
          return;
        }
        log.info('no metadata reply from EDGE; asking again', {
          feedKey,
          unanswered: this._awaitingMetadata.size,
          waitedMs: delay,
        });
        await this._sendMessage(ctx, { type: 'get-metadata', feedKey: feedKey.toHex() });
        this._probeUnansweredMetadata(ctx, Math.min(delay * 2, METADATA_RETRY_MAX_MS));
      },
      delay,
    );
  }

  private async _sendMessage(ctx: Context, message: ProtocolMessage): Promise<void> {
    if (!this._connectionCtx) {
      log('message dropped because connection was disposed');
      return;
    }

    if (message.type === 'data') {
      log('sending blocks', {
        feedKey: message.feedKey,
        blocks: message.blocks.map((b) => b.index),
      });
    }

    invariant(message.feedKey);
    const payloadValue = bufferToArray(encodeCbor(message));

    log('send', { type: message.type });
    await this._messenger.send(
      ctx,
      buf.create(RouterMessageSchema, {
        source: {
          identityDid: this._messenger.identityDid,
          peerKey: this._messenger.peerKey,
        },
        serviceId: `${EdgeService.FEED_REPLICATOR}:${this._spaceId}`,
        payload: { value: payloadValue },
      }),
    );
  }

  private _onMessage(message: ProtocolMessage): void {
    if (!this._connectionCtx) {
      log.warn('received message after connection context was disposed');
      return;
    }
    scheduleMicroTask(this._connectionCtx, async () => {
      switch (message.type) {
        case 'metadata': {
          const feedKey = PublicKey.fromHex(message.feedKey);
          const feed = this._feeds.get(feedKey);
          if (!feed) {
            log.warn('Feed not found', { feedKey });
            return;
          }

          this._awaitingMetadata.delete(feedKey);
          using _guard = await this._getPushMutex(feed.key).acquire();

          // A reply computed before EDGE's latest push reports less than EDGE holds.
          const remoteLength = Math.max(this._remoteLength.get(feedKey) ?? 0, message.length);
          this._remoteLength.set(feedKey, remoteLength);

          // A sparse push moves `feed.length` past a gap, so compare block by block.
          const requestedUpTo = this._requestedUpTo.get(feedKey) ?? 0;
          const firstMissing = findFirstMissing(feed, requestedUpTo, message.length);
          this._requestedUpTo.set(feedKey, Math.max(requestedUpTo, firstMissing));
          const logMeta = { localLength: feed.length, remoteLength, firstMissing, feedKey };
          if (firstMissing < message.length) {
            log('requesting missing blocks', logMeta);
            this._requestedUpTo.set(feedKey, message.length);
            await this._sendMessage(this._connectionCtx!, {
              type: 'request',
              feedKey: feedKey.toHex(),
              range: { from: firstMissing, to: message.length },
            });
          } else if (remoteLength < feed.length && feed.has(remoteLength, feed.length)) {
            log('pushing blocks to remote', logMeta);

            await this._pushBlocks(this._connectionCtx!, feed, remoteLength, feed.length);
          }

          break;
        }

        case 'data': {
          log('received data', { feed: message.feedKey, blocks: message.blocks.map((b) => b.index) });

          const feedKey = PublicKey.fromHex(message.feedKey);
          const feed = this._feeds.get(feedKey);
          if (!feed) {
            log.warn('Feed not found', { feedKey });
            return;
          }

          const blocksEnd = message.blocks.reduce((end, block) => Math.max(end, block.index + 1), 0);
          // Raised before integrating, whose `append` would otherwise push these blocks back.
          this._remoteLength.set(feedKey, Math.max(this._remoteLength.get(feedKey) ?? 0, blocksEnd));
          await this._integrateBlocks(feed, message.blocks);
          await this._requestGapBelow(feed, blocksEnd);
          break;
        }

        default: {
          log.warn('Unknown message', { ...message });
        }
      }
    });
  }

  private async _pushBlocks(ctx: Context, feed: HypercoreWrapper<any>, from: number, to: number): Promise<void> {
    log('pushing blocks', { feed: feed.key.toHex(), from, to });

    const blocks: FeedBlock[] = await Promise.all(
      rangeFromTo(from, to).map(async (index) => {
        const data = await feed.get(index, { valueEncoding: 'binary' });
        invariant(data instanceof Uint8Array);
        const proof = await feed.proof(index);

        return {
          index,
          data,
          nodes: proof.nodes,
          signature: proof.signature,
        } satisfies FeedBlock;
      }),
    );

    await this._sendMessage(ctx, {
      type: 'data',
      feedKey: feed.key.toHex(),
      blocks,
    });
    // A push received during the send may have raised it past `to`.
    this._remoteLength.set(feed.key, Math.max(this._remoteLength.get(feed.key) ?? 0, to));
  }

  private async _integrateBlocks(feed: HypercoreWrapper<any>, blocks: FeedBlock[]): Promise<void> {
    log('integrating blocks', { feed: feed.key.toHex(), blocks: blocks.length });

    for (const block of blocks) {
      if (feed.has(block.index)) {
        continue;
      }
      const blockBuffer = bufferizeBlock(block);

      await feed.putBuffer(
        block.index,
        blockBuffer.data,
        { nodes: blockBuffer.nodes, signature: blockBuffer.signature },
        null,
      );
    }
  }

  /** Requests the blocks missing below `to`; a push carries only the newest blocks. */
  private async _requestGapBelow(feed: HypercoreWrapper<any>, to: number): Promise<void> {
    if (!this._connectionCtx) {
      return;
    }
    const requestedUpTo = this._requestedUpTo.get(feed.key) ?? 0;
    const from = findFirstMissing(feed, requestedUpTo, to);
    this._requestedUpTo.set(feed.key, Math.max(requestedUpTo, from));
    if (from < to) {
      log('requesting blocks missing below a pushed block', { feedKey: feed.key, from, to });
      this._requestedUpTo.set(feed.key, to);
      await this._sendMessage(this._connectionCtx, { type: 'request', feedKey: feed.key.toHex(), range: { from, to } });
    }
  }

  private async _pushBlocksIfNeeded(feed: HypercoreWrapper<any>): Promise<void> {
    using _ = await this._getPushMutex(feed.key).acquire();

    if (!this._remoteLength.has(feed.key)) {
      log('blocks not pushed because remote length is unknown');
      return;
    }

    const remoteLength = this._remoteLength.get(feed.key)!;
    // A sparse put also emits `append`, and `feed.get` on a hole never resolves.
    if (remoteLength < feed.length && feed.has(remoteLength, feed.length)) {
      await this._pushBlocks(this._connectionCtx!, feed, remoteLength, feed.length);
    }
  }

  private _createConnectionContext(): Context {
    const connectionCtx = new Context({
      parent: this._ctx,
      onError: async (err: any) => {
        if (connectionCtx !== this._connectionCtx) {
          return;
        }
        if (err instanceof EdgeIdentityChangedError || err instanceof EdgeConnectionClosedError) {
          log('resetting on reconnect');
          await this._resetConnection();
        } else {
          this._ctx.raise(err);
        }
      },
    });
    return connectionCtx;
  }
}

/** Index of the first block in `[from, to)` the feed does not hold, or `to` when it holds them all. */
const findFirstMissing = (feed: HypercoreWrapper<any>, from: number, to: number): number => {
  for (let index = from; index < to; index++) {
    if (!feed.has(index)) {
      return index;
    }
  }
  return to;
};

// hypercore requires buffers
const bufferizeBlock = (block: FeedBlock) => ({
  index: block.index,
  data: arrayToBuffer(block.data),
  nodes: block.nodes.map((node) => ({
    index: node.index,
    hash: arrayToBuffer(node.hash),
    size: node.size,
  })),
  signature: arrayToBuffer(block.signature),
});
