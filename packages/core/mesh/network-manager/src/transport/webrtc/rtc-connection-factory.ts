//
// Copyright 2024 DXOS.org
//

export type ConnectionInfo = {
  initiator: boolean;
};

export interface RtcConnectionFactory {
  initialize(): Promise<void>;
  onConnectionDestroyed(): Promise<void>;
  createConnection(config: RTCConfiguration): Promise<RTCPeerConnection>;
  initConnection(connection: RTCPeerConnection, info: ConnectionInfo): Promise<void>;
}

/** Both runtimes negotiate when the initiator creates its first data channel. */
export const getRtcConnectionFactory = (): RtcConnectionFactory => ({
  async initialize() {},
  async onConnectionDestroyed() {},
  async initConnection() {},
  async createConnection(config) {
    if (typeof globalThis.RTCPeerConnection !== 'undefined') {
      return new RTCPeerConnection(config);
    }

    const { RTCPeerConnection: NodePeerConnection } = await import('#webrtc-node');
    // The Node implementation exposes the data-channel subset of the browser API.
    const { iceServers, iceTransportPolicy, iceCandidatePoolSize, bundlePolicy, rtcpMuxPolicy } = config;
    return new NodePeerConnection({
      iceServers,
      iceTransportPolicy,
      iceCandidatePoolSize,
      bundlePolicy,
      rtcpMuxPolicy,
    }) as RTCPeerConnection;
  },
});
