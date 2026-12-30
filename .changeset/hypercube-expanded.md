---
'@dxos/react-ui-explorer': minor
'@dxos/plugin-devtools': minor
'@dxos/react-ui-trace': patch
---

`ObjectNavigator.Root` takes `expanded`, which opens every column of neighbors around the focus instead of one on each side, so a whole connected graph shows on one page; `expandedColumns` builds the same columns outside React.

The devtools services article gains an Explore view built on the ObjectNavigator: pick a service to see what it requires and what requires it, one card each, or show the whole graph starting from the services nothing else requires. In the existing graph view each service card now fills its box, so the arrows meet the card edges.

`ServiceCard` accepts `classNames`.
