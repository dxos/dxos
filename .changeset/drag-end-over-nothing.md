---
'@dxos/react-ui-dnd': patch
---

A tile dropped where nothing accepts it returns to its list at once. Its drag now ends when the pointer is released, where it used to last up to a second or until the pointer moved on.
