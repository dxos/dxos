---
'@dxos/app-toolkit': patch
'@dxos/plugin-calls': patch
'@dxos/plugin-space': patch
'@dxos/plugin-tldraw': patch
---

Plugins can add tabs to another plugin's object article through `AppCapabilities.ObjectTab`, and tldraw adds a Whiteboard tab to meetings. Its drawing is saved to the space when the first shape is drawn. Hovering a remote participant's tile in a call shows Go to and Follow, backed by the new `SpaceOperation.NavigateToPeer` and `SpaceOperation.StartFollowingPeer` operations.
