---
'@dxos/react-ui-dnd': minor
'@dxos/react-ui-mosaic': patch
---

An item dragged with Command (Control outside macOS) held out of a container with `allowLink` stays there, and the target refers to the same object; a `Mosaic.Stack` keeps showing it during the drag. A container with `allowRepeats`, such as a text, can refer to one item several times. This also works in Chrome on macOS, which refuses every drop while Command is held.
