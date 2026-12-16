---
'@dxos/client': minor
'@dxos/plugin-calls': minor
---

Calls no longer use the swarm: the call grid, names, raised hands, speaking, shared activities and the lobby count come from RealtimeKit and calls-service, and the meeting's agent shows as Kai with the DXOS logo. `CallSwarmSynchronizer` is removed; `CallManager` takes `findRoomMeeting` and `countMeetingParticipants` instead of a network service, `MediaService` adds `remoteParticipants`, `presence`, `activities`, `activeSpeaker`, `setPresence` and `setActivity`, `CallsServiceClient` adds `countMeetingParticipants`, the call's `UserState`, `ActivityPayload`, `Presence` and plugin-meeting's activity payloads are Effect schemas, `activityAtom` returns the payload itself, `UserState` has a required `id` and no `joined`, `selfAtom` is undefined outside a call, `speakingAtom` and `tracksAtom` are removed, `isAgentParticipant` and `AGENT_ID_PREFIX` live in `CallsService`, and `@dxos/protocols` drops `dxos/edge/calls.proto`, which only the call swarm used.

Breaking for mixed versions: a client without this change builds its call grid and the audio it plays from swarm presence, so it neither shows nor plays a client with it, even in the same meeting; update every Composer build that talks to one EDGE together.
