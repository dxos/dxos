---
title: Storybook
description: Where to try a plugin's surfaces live, in DXOS's Storybook.
---

The [DXOS Storybook](https://storybook.dxos.network/) runs each Composer plugin's components and containers on their
own, outside the app, with sample data. Use it to see what a surface renders before you build one like it, or to
check how a plugin's container behaves with different data.

Many of these stories are built with PLEX. A story starts a plugin manager with `withPluginManager` from
`@dxos/app-framework/testing`, loads the plugins it needs, and renders their surfaces, as Composer would. The stories
that cross plugins, under `stories`, work this way: `stories/stories-inbox`, for example, runs the inbox with the
plugins it works beside. Their source, in [`packages/stories`](https://github.com/dxos/dxos/tree/main/packages/stories), is a working example of plugins put together.

The single-plugin stories are under `plugins`, one folder per plugin. For example,
[the Kanban container](https://storybook.dxos.network/?path=/story/plugins-plugin-kanban-containers-kanban--default)
shows a board over sample objects. The components that plugins build on are under `ui`, which the
[TILE Storybook page](/docs/tile/resources/storybook/) describes.
