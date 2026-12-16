//
// Copyright 2024 DXOS.org
//

import type * as Type from '@dxos/echo/Type';
import { EID, type SpaceId } from '@dxos/keys';
import { type EdgeFunctionEnv, type FeedProtocol } from '@dxos/protocols';
import { type FeedService, type QueryService } from '@dxos/protocols/rpc';

import { DataServiceImpl } from './data-service-impl.ts';
import { FeedServiceImpl } from './feed-service-impl.ts';
import { QueryServiceImpl } from './query-service-impl.ts';

/**
 * Constructs the ECHO/queue service handlers for the edge (Cloudflare) runtime. The handlers
 * implement the effect-rpc `Handlers` shape shared with the web backend, so consumers use the
 * same service surface regardless of runtime.
 */
export class ServiceContainer {
  /** Every data service this container has handed out, for {@link ServiceContainer.refreshWorkingSet}. */
  private readonly _dataServices: DataServiceImpl[] = [];

  constructor(
    private readonly _executionContext: EdgeFunctionEnv.TraceContext,
    private readonly _dataService: EdgeFunctionEnv.DataService,
    private readonly _queueService: EdgeFunctionEnv.QueueService,
    private readonly _functionsService: EdgeFunctionEnv.FunctionsAiService,
  ) {}

  async getSpaceMeta(spaceId: SpaceId): Promise<EdgeFunctionEnv.SpaceMeta | undefined> {
    using result = await this._dataService.getSpaceMeta(this._executionContext, spaceId);
    // Copy returned object to avoid hanging RPC stub
    // See https://developers.cloudflare.com/workers/runtime-apis/rpc/lifecycle/
    return result
      ? {
          spaceKey: result.spaceKey,
          rootDocumentId: result.rootDocumentId,
        }
      : undefined;
  }

  async createServices(): Promise<{
    /**
     * Bridge it with {@link DataServiceImpl.makeClient} where possible: {@link ServiceContainer.refreshWorkingSet} then
     * waits for the subscriber's callback itself.
     */
    dataService: DataServiceImpl;
    queryService: QueryService.Handlers;
    queueService: FeedService.Handlers;
    functionsAiService: EdgeFunctionEnv.FunctionsAiService;
  }> {
    const dataService = new DataServiceImpl(this._executionContext, this._dataService);
    this._dataServices.push(dataService);
    const queryService = new QueryServiceImpl(this._executionContext, this._dataService);
    const queueService = new FeedServiceImpl(this._executionContext, this._queueService);

    return {
      dataService,
      queryService,
      queueService,
      functionsAiService: this._functionsService,
    };
  }

  /**
   * Brings every document the invocation holds up to date with EDGE, for a caller that resumes after another
   * invocation wrote to the space (see {@link DataServiceImpl.refreshWorkingSet}).
   */
  async refreshWorkingSet(): Promise<void> {
    await Promise.all(this._dataServices.map((dataService) => dataService.refreshWorkingSet()));
  }

  async queryQueue(queue: EID.EID): Promise<FeedProtocol.QueryResult> {
    const spaceId = EID.getSpaceId(queue);
    const queueId = EID.getEntityId(queue);
    if (!spaceId || !queueId) {
      throw new Error('Invalid queue EID');
    }
    const result = await this._queueService.queryQueue(this._executionContext, {
      query: {
        spaceId,
        feedIds: [queueId],
      },
    });

    return {
      objects: structuredClone(result.objects),
      nextCursor: result.nextCursor ?? null,
      prevCursor: result.prevCursor ?? null,
    };
  }

  async insertIntoQueue(queue: EID.EID, objects: Type.AnyEntity[]): Promise<void> {
    const spaceId = EID.getSpaceId(queue);
    const queueId = EID.getEntityId(queue);
    if (!spaceId || !queueId) {
      throw new Error('Invalid queue EID');
    }
    // TODO(dmaretskyi): EID does not encode the subspaceTag — defaulting to 'data'.
    await this._queueService.insertIntoQueue(this._executionContext, {
      subspaceTag: 'data',
      spaceId,
      feedId: queueId,
      objects: objects.map((obj) => JSON.stringify(obj)),
    });
  }
}
