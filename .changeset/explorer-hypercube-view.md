---
'@dxos/plugin-explorer': minor
'@dxos/react-ui-explorer': minor
'@dxos/react-ui': patch
---

New package `@dxos/react-ui-explorer` provides `ObjectNavigator`, which navigates an object graph as columns of linked cards around the focused objects. The explorer article uses it as a new Navigator view. The query field now searches as you type: objects that do not match are greyed out in every view instead of disappearing, and a list of matches opens the one you pick in the ObjectNavigator view.

Typography placed directly in a `Field`, outside its header, now keeps the body text colour instead of the subdued label colour, so read-only values in static form rows (and cards built from `Field`) read as values rather than as a second label. A direct `Label` keeps the subdued colour.
