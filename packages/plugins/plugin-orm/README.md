# @dxos/plugin-orm

Mounts external sources into a space. A plugin describes a source, and this plugin attaches it to each open space that
holds a connection to it, so that the source's rows are among the objects of the space. The rows stay in the source:
`@dxos/echo-orm` reads them as queries ask for them.

## Add a source

1. Contribute an `OrmCapabilities.Source` from your plugin: an id, a name, the id of your connector, the types of the
   rows, and an `attach` that mounts the source on a database.
2. Name `org.dxos.plugin.orm` in your plugin's `dependsOn`.
3. Build the assistant's skill for the source with `MountSkill.make`.

`@dxos/plugin-openalex` is the example.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
