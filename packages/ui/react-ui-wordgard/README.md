# @dxos/react-ui-wordgard

React wrapper for [Wordgard](https://wordgard.net), a schema-driven rich text editor, themed for Composer.

- `WordgardEditor.Root` / `.View` / `.Toolbar` — composite editor; the view follows the light/dark mode of the theme context.
- `WordgardToolbar` — `react-ui-menu` toolbar driven by Wordgard's own menu buttons (command, active and enabled state); only icons and labels are ours.
- `useWordgard` — hook that mounts an editor into an element; theme and editability change without recreating it.
- `createBasicExtensions` — stock configuration (schema preset, history, menu bar, tables, code highlighting, typography).
- `createThemeExtensions` — maps Wordgard's palette onto the Composer theme tokens.
- `toHtml` — serializes a document or state to HTML.

```tsx
const extensions = useMemo(() => createBasicExtensions({ tables: true }), []);
return (
  <WordgardEditor.Root>
    <WordgardEditor.Toolbar />
    <WordgardEditor.View extensions={extensions} initialValue='<p>Hello</p>' onChange={setHtml} />
  </WordgardEditor.Root>
);
```
