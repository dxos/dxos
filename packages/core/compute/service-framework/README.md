# @dxos/service-framework

Author, build, simulate and publish DXOS services: units that implement service contracts
(`Service.make` in `@dxos/compute`) apart from any plugin. See `SPEC.mdl`.

A service's `dx.config.ts` default-exports `Service.config` with one of three runtimes:

- `Service.dxos({ main })`: `main` default-exports `Service.provide`; the build wraps it in an adapter.
- `Service.worker({ main, entrypoints })`: a Cloudflare worker module, one `WorkerEntrypoint` per contract.
- `Service.external({ url })`: a worker the author deploys; EDGE calls `POST <url>/<contract>/<method>`.

```bash
dx-service build --dir <project>
dx-service dev --dir <project>
dx-service call <contract> <method> '<json>' --dir <project>
dx-service publish --dir <project> --edge-url <url>
```

`@dxos/service-samples` implements one contract in all three flavours and calls each through one client.
