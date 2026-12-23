---
'@dxos/plugin-thread': minor
'@dxos/react-ui-thread': minor
'@dxos/ui-editor': minor
'@dxos/react-ui-mosaic': minor
'@dxos/react-ui-pickers': minor
'@dxos/plugin-deck': minor
'@dxos/plugin-assistant': minor
'@dxos/react-ui-editor': minor
---

Chat messages grow up from the composer, which is a field with an emoji button and keeps focus after a message is sent. In it, `@` mentions a person and alerts them through their inbox, `+` links an object, `/` runs a command such as `/call`, and `:` completes an emoji. The assistant's prompt links objects with `+` too, instead of `@`. A message's time is relative and right-aligned. `Mosaic.VirtualStack` takes `anchor='end'`, and plugin-deck exports its `Companion` panel.
