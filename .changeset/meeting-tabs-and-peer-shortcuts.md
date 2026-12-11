---
'@dxos/plugin-meeting': minor
'@dxos/plugin-space': minor
'@dxos/plugin-tldraw': minor
---

Plugins can add tabs to a meeting through `MeetingCapabilities.Tab`, and tldraw adds a Whiteboard tab to meetings whose drawing is saved to the space once the first shape is drawn. Hovering a remote participant's tile in a call shows Go to and Follow, backed by the new `SpaceOperation.NavigateToPeer` and `SpaceOperation.StartFollowingPeer` operations, and following someone into a meeting opens the tab they have open.
