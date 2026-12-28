# @dxos/plugin-openalex

Shows the [OpenAlex](https://openalex.org) catalog of research in a space. While the setting is on,
institutions, authors and works appear in every open space as `Organization`, `Person` and `Publication`
objects. The rows stay in OpenAlex: `@dxos/echo-orm` reads them as queries ask for them.

## Use

1. Open **Settings → OpenAlex** and turn on **Show OpenAlex in spaces**.
2. Optionally enter an API key. Without one OpenAlex serves only the first page of a list.
3. Open an Explorer graph in a space. The **Schema** view shows the types and the **Browser** view lists the rows.

## Limits

- The setting is kept per user and device. Other members of a space do not see the rows unless they turn it on too.
- A stored reference to a row does not resolve for a member who has not turned it on.
- The API key is kept in this browser's local storage and sent to `api.openalex.org` from the page.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
