//
// Copyright 2024 DXOS.org
//

import {
  type CollectionQueryMessage,
  type CollectionStateMessage,
  MESSAGE_TYPE_COLLECTION_QUERY,
  MESSAGE_TYPE_COLLECTION_STATE,
} from '@dxos/protocols';

export { type CollectionQueryMessage, type CollectionStateMessage };

export const isCollectionQueryMessage = (message: { type: string }): message is CollectionQueryMessage =>
  message.type === MESSAGE_TYPE_COLLECTION_QUERY;

export const isCollectionStateMessage = (message: { type: string }): message is CollectionStateMessage =>
  message.type === MESSAGE_TYPE_COLLECTION_STATE;
