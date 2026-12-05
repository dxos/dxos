# @dxos/react-ui-wordgard

React wrapper for [Wordgard](https://wordgard.net), a schema-driven rich text editor, themed for Composer.

- `WordgardEditor` — component; follows the light/dark mode of the theme context.
- `useWordgard` — hook that mounts an editor into an element; theme and editability change without recreating it.
- `createBasicExtensions` — stock configuration (schema preset, history, menu bar, tables, code highlighting, typography).
- `createThemeExtensions` — maps Wordgard's palette onto the Composer theme tokens.
- `toHtml` — serializes a document or state to HTML.

```tsx
const extensions = useMemo(() => createBasicExtensions({ menu: true, tables: true }), []);
return <WordgardEditor extensions={extensions} initialValue='<p>Hello</p>' onChange={setHtml} />;
```
