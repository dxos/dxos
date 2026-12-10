//
// Copyright 2026 DXOS.org
//

import { type PeerId } from '@automerge/automerge-repo';
import {
  type SubductionConnect,
  type SubductionNetworkAdapterInterface,
  type Transport,
} from '@automerge/automerge-repo-subduction';

import { Context } from '@dxos/context';
import { log } from '@dxos/log';

import { type EchoNetworkAdapter } from './echo-network-adapter.ts';

/** The 4-byte schema tag that starts every Subduction handshake frame. */
const HANDSHAKE_FRAME_PREFIX = [0x53, 0x55, 0x48, 0x00];

const isHandshakeFrame = (data: Uint8Array): boolean =>
  data.length >= HANDSHAKE_FRAME_PREFIX.length && HANDSHAKE_FRAME_PREFIX.every((byte, index) => data[index] === byte);

/** A replicator peer and the Subduction identity its handshake authenticated. */
export type SubductionPeerBinding = { subductionPeerId: string; peerId: PeerId };

export type EchoSubductionNetworkProps = {
  adapter: EchoNetworkAdapter;
  /** Service name both ends authenticate against. */
  serviceName: string;
  /** Removes the engine's connection to a lost peer, settling the requests in flight on it. */
  disconnectPeer: (subductionPeerId: string) => Promise<unknown>;
  onPeerBound?: (binding: SubductionPeerBinding) => void;
  onPeerUnbound?: (binding: SubductionPeerBinding) => void;
};

type Attempt = {
  /** The replicator connection closed (or reset) while this attempt was current. */
  lost: boolean;
  transport: EchoPeerTransport;
  subductionPeerId?: string;
  handshake?: Promise<void>;
  disconnecting?: Promise<void>;
};

/**
 * Supplies the Subduction backend one transport per {@link EchoNetworkAdapter} peer. Every host dials (`connect`):
 * edge accepts, and two hosts that both dial still pair, because Subduction's discovery handshake is symmetric.
 *
 * A peer that reconnects authenticates as the same Subduction peer, so its new handshake waits for the engine to drop
 * the lost connection; otherwise the engine would keep the zombie and replace it silently, orphaning its sync rounds.
 */
export class EchoSubductionNetwork implements SubductionNetworkAdapterInterface {
  readonly #props: EchoSubductionNetworkProps;
  readonly #attempts = new Map<PeerId, Attempt>();
  #ctx: Context | undefined;
  #connect: SubductionConnect | undefined;

  constructor(props: EchoSubductionNetworkProps) {
    this.#props = props;
  }

  async start(connect: SubductionConnect): Promise<void> {
    this.#connect = connect;
    this.#ctx = new Context();
    const { adapter } = this.#props;
    adapter.peerCandidate.on(this.#ctx, (peerId) => this.#onPeerCandidate(peerId));
    adapter.peerDisconnected.on(this.#ctx, (peerId) => this.#onPeerDisconnected(peerId));
    for (const peerId of adapter.connectedPeers) {
      this.#onPeerCandidate(peerId);
    }
    // Peers arrive over replicators long after start; a document waits for them as `unavailable`, not on this.
  }

  async stop(): Promise<void> {
    await this.#ctx?.dispose();
    this.#ctx = undefined;
    this.#connect = undefined;
    // The backend closes the engine with its adapters, so nothing is told about these connections ending.
    for (const attempt of this.#attempts.values()) {
      void attempt.transport.disconnect();
    }
    await Promise.allSettled(Array.from(this.#attempts.values(), (attempt) => attempt.handshake));
    this.#attempts.clear();
  }

  #onPeerCandidate(peerId: PeerId): void {
    const connect = this.#connect;
    if (!connect) {
      return;
    }
    const previous = this.#attempts.get(peerId);
    if (previous && !previous.lost) {
      // A candidate without a disconnect between: the old transport cannot be current any more.
      this.#onPeerDisconnected(peerId);
    }
    const attempt: Attempt = {
      lost: false,
      transport: new EchoPeerTransport(this.#props.adapter, peerId),
    };
    this.#attempts.set(peerId, attempt);
    const after = previous ? previous.handshake?.then(() => previous.disconnecting) : undefined;
    attempt.handshake = this.#handshake(connect, peerId, attempt, after);
  }

  async #handshake(connect: SubductionConnect, peerId: PeerId, attempt: Attempt, after?: Promise<void>): Promise<void> {
    let subductionPeerId: string;
    try {
      await after;
      if (attempt.lost) {
        return;
      }
      subductionPeerId = await connect(attempt.transport, { serviceName: this.#props.serviceName });
      attempt.subductionPeerId = subductionPeerId;
    } catch (err) {
      log('subduction handshake failed', { peerId, err });
      attempt.transport.close();
      this.#release(peerId, attempt);
      return;
    }
    if (attempt.lost) {
      // The peer left while the handshake was in flight.
      this.#disconnect(peerId, attempt);
      return;
    }
    try {
      this.#props.onPeerBound?.({ subductionPeerId, peerId });
    } catch (err) {
      log.catch(err);
    }
  }

  #onPeerDisconnected(peerId: PeerId): void {
    const attempt = this.#attempts.get(peerId);
    if (!attempt || attempt.lost) {
      return;
    }
    attempt.lost = true;
    attempt.transport.close();
    if (attempt.subductionPeerId !== undefined) {
      this.#disconnect(peerId, attempt);
    }
  }

  #disconnect(peerId: PeerId, attempt: Attempt): void {
    const subductionPeerId = attempt.subductionPeerId;
    if (subductionPeerId === undefined) {
      return;
    }
    try {
      this.#props.onPeerUnbound?.({ subductionPeerId, peerId });
    } catch (err) {
      log.catch(err);
    }
    attempt.disconnecting = this.#props
      .disconnectPeer(subductionPeerId)
      .then(
        () => undefined,
        (err) => log('disconnectFromPeer failed', { peerId, err }),
      )
      .finally(() => this.#release(peerId, attempt));
  }

  #release(peerId: PeerId, attempt: Attempt): void {
    if (this.#attempts.get(peerId) === attempt) {
      this.#attempts.delete(peerId);
    }
  }
}

/**
 * One Subduction connection's byte stream over a replicator connection. Frames before the remote's first handshake
 * frame are dropped: a handshake re-run over a connection that stays open (a transport reset) can still receive the
 * previous connection's frames, and one of them read as a handshake frame would fail the handshake for good.
 */
export class EchoPeerTransport implements Transport {
  readonly #adapter: EchoNetworkAdapter;
  readonly #peerId: PeerId;
  readonly #ctx = new Context();
  readonly #queue: Uint8Array[] = [];
  readonly #waiters: Array<{ resolve: (data: Uint8Array) => void; reject: (err: Error) => void }> = [];
  #onDisconnect: (() => void) | undefined;
  #handshakeStarted = false;
  #closed = false;

  constructor(adapter: EchoNetworkAdapter, peerId: PeerId) {
    this.#adapter = adapter;
    this.#peerId = peerId;
    adapter.subductionFrame.on(this.#ctx, ({ peerId: sender, data }) => {
      if (sender === peerId) {
        this.#receive(data);
      }
    });
  }

  async sendBytes(bytes: Uint8Array): Promise<void> {
    if (this.#closed) {
      throw new Error('Connection is disconnected');
    }
    this.#adapter.sendSubductionFrame(this.#peerId, bytes);
  }

  recvBytes(): Promise<Uint8Array> {
    if (this.#closed) {
      return Promise.reject(new Error('Connection is disconnected'));
    }
    const queued = this.#queue.shift();
    if (queued) {
      return Promise.resolve(queued);
    }
    return new Promise((resolve, reject) => this.#waiters.push({ resolve, reject }));
  }

  /** Called by the engine when it drops the connection; the replicator connection stays open. */
  async disconnect(): Promise<void> {
    this.#teardown();
  }

  onDisconnect(callback: () => void): void {
    this.#onDisconnect = callback;
  }

  /** The replicator connection is gone: tell the engine, so it removes the connection instead of keeping a zombie. */
  close(): void {
    if (this.#closed) {
      return;
    }
    this.#teardown();
    this.#onDisconnect?.();
  }

  #receive(data: Uint8Array): void {
    if (this.#closed) {
      return;
    }
    if (!this.#handshakeStarted) {
      if (!isHandshakeFrame(data)) {
        log('dropping a frame that arrived before the handshake', { peerId: this.#peerId });
        return;
      }
      this.#handshakeStarted = true;
    }
    const waiter = this.#waiters.shift();
    if (waiter) {
      waiter.resolve(data);
    } else {
      this.#queue.push(data);
    }
  }

  #teardown(): void {
    if (this.#closed) {
      return;
    }
    this.#closed = true;
    void this.#ctx.dispose();
    this.#queue.length = 0;
    const error = new Error('Connection is disconnected');
    for (const waiter of this.#waiters.splice(0)) {
      waiter.reject(error);
    }
  }
}
