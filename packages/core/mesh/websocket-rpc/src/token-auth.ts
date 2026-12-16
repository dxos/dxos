//
// Copyright 2024 DXOS.org
//

// Implement WS header-based auth similar to https://github.com/kubernetes/kubernetes/commit/714f97d7baf4975ad3aa47735a868a81a984d1f0
// https://stackoverflow.com/questions/4361173/http-headers-in-websockets-client-api/77060459#77060459

import WebSocket from 'isomorphic-ws';

import { log } from '@dxos/log';

export class WebSocketWithTokenAuth extends WebSocket {
  constructor(url: string, token: string) {
    const encodedToken = Buffer.from(token).toString('base64').replace(/=*$/, '');

    const wsProtocols = [`base64url.bearer.authorization.dxos.org.${encodedToken}`];
    super(url, wsProtocols);
    log('encodedToken', {
      encodedToken,
    });
  }
}
