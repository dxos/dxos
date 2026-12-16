# @dxos/plugin-builder

Builds and checks Composer plugin bundles for EDGE, in Node. The bundle carries the runtime from
`@dxos/plugin-host-cloudflare` in its `vendor/`.

- `buildBundle` builds a plugin package's one bundle with `composerPlugin`, with the host added to `vendor/`.
- `PluginBundle.check` and `PluginBundle.rewriteImports` are the static checks and the load-time rewrite of bare imports
  to `vendor/`.
- `loadBundle` loads a bundle through Worker Loader in a local workerd.
- `verifyBundle` runs all of it.

## Checking a plugin

A plugin package tagged `edge-release` in its `moon.yml` inherits `check-edge-release`:

```bash
moon run plugin-markdown:check-edge-release
```

It builds the package's bundle into `dist/plugin` (the same build `dx registry publish` uploads) and runs the bundle
check below on it. The plugin runs alone on EDGE, so no other plugin's bundle is built beside it.

## Shipping the bundle in the package

The same packages inherit `prepack-edge-release`, which runs `check-edge-release` and drops the bundle's source maps
(`moon run plugin-markdown:check-edge-release --force` brings them back). The pkg.pr.new and npm publish workflows run
it before packing, so each package's tarball carries `dist/plugin`, from which dxos/edge can seed its registry
(`node_modules/@dxos/<plugin>/dist/plugin`). A plugin whose check fails publishes without one. No `exports` entry names
it.

## Publishing a plugin to EDGE

The same packages inherit `publish-edge-release`, which runs `check-edge-release` and then uploads `dist/plugin` to the
EDGE registry at `DX_EDGE_BASE_URL` as a first-party plugin, authenticated with the EDGE admin key in `DX_HUB_API_KEY`:

```bash
DX_EDGE_BASE_URL=https://preview.dxos.network DX_HUB_API_KEY=... moon run plugin-markdown:publish-edge-release
moon run plugin-markdown:publish-edge-release -- --dry-run
```

It prints one line per plugin: `✓` published (or the same content was already there), `!` stale (the version already
holds other content on EDGE, and only a version bump publishes it; a warning, not a failure), or `✗` failed.

`--build <id>` (or `DX_PLUGIN_BUILD`) publishes the bundle as `<version>+<id>`, rewriting its manifest to match. The
nightly Deploy Apps run publishes every plugin that inherits it to preview with
`DX_PLUGIN_BUILD=main.<sha> moon exec --on-failure continue :publish-edge-release`, so each snapshot of `main` gets a
version of its own and becomes `latest`, where the bare release version would be `stale` after its first upload.
A plugin that fails its check has no `dist/plugin` and is not uploaded; the others are, and the job still fails.

Production gets them only when someone dispatches Deploy Apps from `main` with `app: edge-plugins`, which publishes the
plugins and deploys no app. It reads the production EDGE admin key from the `EDGE_PRODUCTION_ADMIN_KEY` secret:

```bash
gh workflow run deploy-apps.yml --ref main -f environment=production -f app=edge-plugins
```

## Checking a plugin bundle

`check-bundle` checks a built plugin bundle, laid out as the EDGE plugins spec describes (plugin files at the root,
shared packages in `vendor/`), before it is published:

```bash
check-bundle <bundle dir> [--no-load]
```

It fails when:

- the manifest or `vendor/manifest.json` is malformed;
- a module does not parse;
- an import or manifest URL names no file in the bundle;
- a bare import of the plugin is not vendored;
- a workerd module reaches a stylesheet or a browser-only body.

Unless `--no-load` is given, it then rewrites the bundle's bare imports to `vendor/`, as EDGE's loader does, imports
each workerd module in workerd through Worker Loader, and, when `vendor/` carries the host, calls `describe()`. It fails
when a module does not import, a module fails to activate, or the plugin contributes no operations, skills, types or processes.

`check-release [--package <dir>]` builds the package's bundle and runs `check-bundle` on it.
