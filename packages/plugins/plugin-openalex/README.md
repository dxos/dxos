# @dxos/plugin-openalex

Shows the [OpenAlex](https://openalex.org) catalog of research in a space. While a space holds an OpenAlex
connection, institutions, authors and works appear in it as `Organization`, `Person` and `Publication` objects.
The rows stay in OpenAlex: `@dxos/echo-orm` reads them as queries ask for them.

## Use

1. Open the space's **Settings → Connections**, add a connection and choose **OpenAlex**.
2. Optionally enter an API key. Without one OpenAlex answers within a smaller daily limit.
3. Open an Explorer graph in the space. The **Schema** view shows the types and the **Browser** view lists the rows.

Delete the connection to take the catalog out of the space.

## Limits

- A member of the space sees the rows only if they have this plugin enabled.
- A stored reference to a row does not resolve for a member without the plugin.
- The API key is stored in the space, so every member of the space reads with it. It is sent to `api.openalex.org`
  from the page.

The plugin needs `@dxos/plugin-orm`, which mounts the catalog into each space that holds the connection.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
