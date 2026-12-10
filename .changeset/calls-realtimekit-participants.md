---
'@dxos/client': minor
'@dxos/plugin-calls': minor
---

Calls no longer use the swarm: the call grid, names, raised hands, speaking, shared activities and the lobby count come from RealtimeKit and calls-service, and the meeting's agent shows as Kai with the DXOS logo. `CallSwarmSynchronizer` is removed; `CallManager` takes `findRoomMeeting` and `countRoomParticipants` instead of a network service, `MediaService` adds `remoteParticipants`, `presence`, `activities`, `activeSpeaker`, `setPresence` and `setActivity`, and `CallsServiceClient` adds `countCallRoomParticipants`.
