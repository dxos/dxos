//
// Copyright 2026 DXOS.org
//

import { Event } from '@dxos/async';
import { log } from '@dxos/log';

import { workerErrorFromEvent } from '../internal/worker-errors.ts';
import * as WorkerProtocol from '../WorkerProtocol.ts';

// The DOM `SharedWorker` global, referenced through `globalThis` because the exported class below
// shadows the bare `SharedWorker` name within this module.
type SharedWorkerGlobal = InstanceType<typeof globalThis.SharedWorker>;

/** The parts of a `SharedWorker` the link uses. */
type SharedWorkerConnection = Pick<SharedWorkerGlobal, 'port' | 'onerror'>;

const DEFAULT_PROBE_INTERVAL = 2_000;

/** Unanswered probes before the port is taken for dead. */
const PROBE_LIMIT = 3;

export type SharedWorkerOptions = {
  /** Called again to reopen the link when its port dies. */
  createWorker: () => SharedWorkerConnection;
  /** Milliseconds between checks that the port still carries messages. */
  probeInterval?: number;
};

/**
 * Coordinates tabs through a `SharedWorker`, reopening the link when its port dies: WebKit closes every
 * port when its network process ends, reporting nothing, and a leader could then never hand out a port.
 */
export class SharedWorker implements WorkerProtocol.WorkerCoordinator {
  readonly onMessage = new Event<WorkerProtocol.CoordinatorMessage>();
  readonly onError = new Event<Error>();

  readonly #createWorker: () => SharedWorkerConnection;
  readonly #probeTimer: ReturnType<typeof setInterval>;
  // SharedWorker lifecycle is managed by the browser, we don't need to terminate it.
  #worker: SharedWorkerConnection;
  // Until the first message a silent port proves nothing: the script may still be loading.
  #answered = false;
  #missed = 0;

  constructor({ createWorker, probeInterval = DEFAULT_PROBE_INTERVAL }: SharedWorkerOptions) {
    this.#createWorker = createWorker;
    this.#worker = this.#connect();
    this.#probeTimer = setInterval(() => this.#probe(), probeInterval);
    this.sendMessage({ type: 'ping' });
  }

  sendMessage(message: WorkerProtocol.CoordinatorMessage): void {
    switch (message.type) {
      case 'provide-port':
        this.#worker.port.postMessage(message, {
          transfer: [message.clientToWorker, message.workerToClient],
        });
        break;
      default:
        this.#worker.port.postMessage(message);
        break;
    }
  }

  close(): void {
    clearInterval(this.#probeTimer);
    this.#worker.port.close();
  }

  #connect(): SharedWorkerConnection {
    const worker = this.#createWorker();
    // Unlike a dedicated worker's, a SharedWorker's `error` event only reports the script failing to
    // load or start — after that nothing will ever arrive on the port.
    worker.onerror = (event: ErrorEvent) => {
      const error = workerErrorFromEvent(event, 'coordinator');
      log.error('coordinator worker error', { error });
      // A link that once worked is retried by the probe, so its failure is not final.
      if (!this.#answered) {
        this.onError.emit(error);
      }
    };
    worker.port.onmessage = (event: MessageEvent<WorkerProtocol.CoordinatorMessage>) => {
      this.#answered = true;
      this.#missed = 0;
      if (event.data.type !== 'pong') {
        this.onMessage.emit(event.data);
      }
    };
    worker.port.onmessageerror = (event: MessageEvent) => {
      log.error('coordinator worker port message error', { error: event.data });
    };
    worker.port.start();
    return worker;
  }

  #probe(): void {
    if (this.#answered && ++this.#missed > PROBE_LIMIT) {
      log.warn('coordinator port is dead, reopening the link');
      this.#missed = 0;
      this.#worker.port.close();
      this.#worker = this.#connect();
    }
    this.sendMessage({ type: 'ping' });
  }
}
