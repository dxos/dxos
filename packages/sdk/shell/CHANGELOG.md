# @dxos/shell

## 0.18.0

### Patch Changes

- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [1ae3f18]
- Updated dependencies [b382ee0]
- Updated dependencies [02584ce]
- Updated dependencies [49790f7]
- Updated dependencies [65b8f0d]
  - @dxos/protocols@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/async@0.18.0
  - @dxos/client-protocol@0.18.0
  - @dxos/react-client@0.18.0
  - @dxos/rpc@0.18.0
  - @dxos/react-ui-pickers@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/rpc-tunnel@0.18.0
  - @dxos/display-name@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0
  - @dxos/react-focus@0.18.0

## 0.17.0

### Patch Changes

- b8e76f9: Peers' avatars now act on what they view. Clicking an avatar opens the object's viewers with that row highlighted, each with Go to (open the object where the peer has it open in the tree, such as under a collection) or Jump (reveal the peer's selection or viewport, once the object is open). A peer with the object open in several tabs or on several devices is one row whose Jump goes to the session that moved last; a toggle in the list's toolbar lists their sessions under it, each named by its device ("Chrome on macOS"), with a dot for whether it moved in the last minute. A "See everyone in this space" button opens a Members companion listing every online peer by the object they view. Revealing an anchor moved from `CommentConfig.scrollToAnchor` to a per-type `AppCapabilities.Locator`, and `LayoutOperation.ScrollIntoView` drops `cursor`. New devices no longer get a placeholder label, and `getDeviceLabel` (from `@dxos/client/halo`) treats the old placeholders as no label, so devices are named from their platform and OS. A graph node that leaves and comes back, such as a peer who visits Settings, is expanded again, so its row keeps Go to and Jump. Jump goes to a peer's caret only once they have placed one, otherwise to the top of their viewport, and the avatars open the viewers list from the keyboard too.
- Updated dependencies [a458aef]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [3aef671]
- Updated dependencies [b15e5c3]
- Updated dependencies [ece15ab]
- Updated dependencies [0d3e4cf]
- Updated dependencies [0166448]
- Updated dependencies [c9c3867]
- Updated dependencies [3d06043]
- Updated dependencies [b8e76f9]
- Updated dependencies [768db81]
- Updated dependencies [c1c6cf4]
- Updated dependencies [6f27147]
- Updated dependencies [e67aa80]
- Updated dependencies [e50d1e5]
  - @dxos/protocols@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/react-ui-pickers@0.17.0
  - @dxos/client-protocol@0.17.0
  - @dxos/react-ui-list@0.17.0
  - @dxos/util@0.17.0
  - @dxos/react-client@0.17.0
  - @dxos/async@0.17.0
  - @dxos/rpc@0.17.0
  - @dxos/display-name@0.17.0
  - @dxos/log@0.17.0
  - @dxos/react-focus@0.17.0
  - @dxos/react-hooks@0.17.0
  - @dxos/rpc-tunnel@0.17.0
  - @dxos/invariant@0.17.0

## 0.16.0

### Patch Changes

- @dxos/react-client@0.16.0
  - @dxos/react-ui-list@0.16.0
  - @dxos/react-ui-pickers@0.16.0
  - @dxos/client-protocol@0.16.0
  - @dxos/async@0.16.0
  - @dxos/display-name@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/rpc@0.16.0
  - @dxos/rpc-tunnel@0.16.0
  - @dxos/protocols@0.16.0
  - @dxos/react-focus@0.16.0
  - @dxos/react-hooks@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [0420f87]
- Updated dependencies [1e9c017]
- Updated dependencies [ef9aea9]
- Updated dependencies [37edd53]
  - @dxos/protocols@0.15.0
  - @dxos/async@0.15.0
  - @dxos/client-protocol@0.15.0
  - @dxos/react-client@0.15.0
  - @dxos/react-ui-list@0.15.0
  - @dxos/react-ui-pickers@0.15.0
  - @dxos/rpc@0.15.0
  - @dxos/react-hooks@0.15.0
  - @dxos/rpc-tunnel@0.15.0
  - @dxos/util@0.15.0
  - @dxos/display-name@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/react-focus@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [347546a]
  - @dxos/react-ui-list@0.14.0
  - @dxos/react-client@0.14.0
  - @dxos/react-ui-pickers@0.14.0
  - @dxos/client-protocol@0.14.0
  - @dxos/rpc@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/rpc-tunnel@0.14.0
  - @dxos/async@0.14.0
  - @dxos/display-name@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/react-focus@0.14.0
  - @dxos/react-hooks@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [cb1e218]
- Updated dependencies [e99ee70]
- Updated dependencies [1894fc1]
  - @dxos/util@0.13.0
  - @dxos/react-client@0.13.0
  - @dxos/react-ui-list@0.13.0
  - @dxos/react-ui-pickers@0.13.0
  - @dxos/client-protocol@0.13.0
  - @dxos/async@0.13.0
  - @dxos/log@0.13.0
  - @dxos/rpc@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/react-focus@0.13.0
  - @dxos/react-hooks@0.13.0
  - @dxos/rpc-tunnel@0.13.0
  - @dxos/display-name@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0

## 0.12.0

### Minor Changes

- d2f3d87: Logging out, recovering an identity and joining another identity as a new device now delete the current identity with `client.halo.deleteIdentity()` and continue in the same page, instead of resetting the client storage and reloading. After an in-place deletion, a joined or recovered identity now receives its spaces, including spaces that come back under the ids they had before. Breaking: the `onReset` option of `ClientPlugin` is removed; contribute `ClientCapabilities.OnIdentityDeleted` to react when an identity is deleted in place.

### Patch Changes

- Updated dependencies [6388838]
- Updated dependencies [e954c0f]
- Updated dependencies [9ef5485]
- Updated dependencies [22bea85]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [5df602e]
- Updated dependencies [b4ceea2]
- Updated dependencies [bdb02cd]
- Updated dependencies [48eb05d]
- Updated dependencies [73daef4]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [577b434]
- Updated dependencies [7d04444]
- Updated dependencies [194b1d3]
- Updated dependencies [864cd0d]
- Updated dependencies [b63506b]
- Updated dependencies [23d2d8c]
- Updated dependencies [e56276b]
- Updated dependencies [8cb5553]
- Updated dependencies [967b130]
- Updated dependencies [3ea0b0f]
- Updated dependencies [ce194c0]
- Updated dependencies [4aa6a33]
- Updated dependencies [9d2466a]
- Updated dependencies [29543ca]
- Updated dependencies [c0e5651]
- Updated dependencies [efdcf61]
- Updated dependencies [07531e0]
- Updated dependencies [a04ab6e]
- Updated dependencies [4689d66]
- Updated dependencies [e207c68]
- Updated dependencies [d005fd9]
- Updated dependencies [4663f24]
- Updated dependencies [2896a58]
- Updated dependencies [9e91762]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [f8bfba0]
- Updated dependencies [e3d7a8c]
- Updated dependencies [0c92b44]
- Updated dependencies [5dedae9]
- Updated dependencies [32584c9]
- Updated dependencies [631df48]
- Updated dependencies [e8088ea]
- Updated dependencies [928e0b2]
- Updated dependencies [1a3de22]
- Updated dependencies [85e6347]
- Updated dependencies [f112c37]
- Updated dependencies [520c34f]
- Updated dependencies [4ae2005]
- Updated dependencies [605455c]
- Updated dependencies [ff93962]
- Updated dependencies [9d8fcbd]
- Updated dependencies [77d0026]
  - @dxos/protocols@0.12.0
  - @dxos/client-protocol@0.12.0
  - @dxos/rpc@0.12.0
  - @dxos/react-ui-list@0.12.0
  - @dxos/react-focus@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/react-hooks@0.12.0
  - @dxos/react-client@0.12.0
  - @dxos/react-ui-pickers@0.12.0
  - @dxos/rpc-tunnel@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/display-name@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/client-protocol@0.11.1
- @dxos/display-name@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/protocols@0.11.1
- @dxos/react-ui-list@0.11.1
- @dxos/react-ui-pickers@0.11.1
- @dxos/rpc@0.11.1
- @dxos/rpc-tunnel@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- 14848a1: Fix shell bundle build failing with ENOENT on a clean checkout.
- Updated dependencies [aea1e6e]
- Updated dependencies [9da013f]
- Updated dependencies [3f1fc67]
- Updated dependencies [6df314a]
- Updated dependencies [962c8cd]
- Updated dependencies [6a03a30]
- Updated dependencies [277e365]
- Updated dependencies [2a68c3b]
- Updated dependencies [f6a01e3]
- Updated dependencies [c727a43]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [f15c632]
- Updated dependencies [c9da903]
- Updated dependencies [c727a43]
- Updated dependencies [08a3eea]
  - @dxos/async@0.11.0
  - @dxos/react-ui-list@0.11.0
  - @dxos/util@0.11.0
  - @dxos/client-protocol@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/log@0.11.0
  - @dxos/react-client@0.11.0
  - @dxos/rpc@0.11.0
  - @dxos/react-ui-pickers@0.11.0
  - @dxos/display-name@0.11.0
  - @dxos/rpc-tunnel@0.11.0
  - @dxos/invariant@0.11.0
