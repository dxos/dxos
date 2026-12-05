# @dxos/react-ui-wordgard

React wrapper for [Wordgard](https://wordgard.net), a schema-driven rich text editor, themed for Composer.

- `WordgardEditor.Root` / `.View` / `.Toolbar` — composite editor; the view follows the light/dark mode of the theme context.
- `WordgardToolbar` — `react-ui-menu` toolbar driven by Wordgard's own menu buttons (command, active and enabled state); only icons and labels are ours.
- `useWordgard` — hook that mounts an editor into an element; theme and editability change without recreating it.
- `createBasicExtensions` — stock configuration (schema preset, history, menu bar, tables, code highlighting, typography).
- `createThemeExtensions` — maps Wordgard's palette onto the Composer theme tokens.
- `toHtml` — serializes a document or state to HTML.
- `automerge(accessor)` / `automergeDoc(accessor)` / `updateDoc(accessor, doc)` — binds the editor to an Automerge rich-text field (e.g., an ECHO object's `content`).
- `awareness(props)` — remote carets and selections over the space awareness channel.
- Link and image popovers — `WordgardEditor.View` replaces Wordgard's link and image dialogs (toolbar, menu and key bindings) with `react-ui-form` popovers (`dialogs`).
- `tableEditor()` — draws tables with the grid `TableEditor` of `@dxos/react-ui-editor`; cells hold plain text, and cells whose text is unchanged keep their formatting.
- `objects({ embed })` — object links (`echo:`, `eid:`, `dxn:`) as `<dx-anchor>` chips with the app's preview card, and embedded objects drawn by the host's component (e.g., a `Surface`).
- `reactWidget(component)` — a Wordgard widget drawn by a React component; `WordgardEditor.View` renders it as a portal.

```tsx
const extensions = useMemo(() => createBasicExtensions({ tables: true }), []);
return (
  <WordgardEditor.Root>
    <WordgardEditor.Toolbar />
    <WordgardEditor.View extensions={extensions} initialValue='<p>Hello</p>' onChange={setHtml} />
  </WordgardEditor.Root>
);
```

## Collaboration

The Automerge binding stores the document as Automerge rich text, not as HTML or Markdown, so concurrent edits merge structurally.

- Every node other than text is a block marker `{ type, parents, leaf?, param?, marks? }`, in document order; `parents` names the enclosing nodes, so the tree is rebuilt from the flat sequence.
- Text formatting is Automerge marks (`Strong: true`, `Link: '<href>'`); marks the schema calls non-inclusive (links) do not extend over text typed at their end.
- Local edits are written with `changeAt(lastHeads)` and `updateSpans`, so Automerge merges them with concurrent changes; remote changes replace the smallest range of the document that differs, which keeps the local selection.
- Rebuilding tolerates spans that concurrent edits left out of shape: missing parents are created and plain text with newlines becomes paragraphs.

```tsx
const accessor = useMemo(() => Doc.createAccessor(object, ['content']), [object]);
const extensions = useMemo(() => [createBasicExtensions(), automerge(accessor)], [accessor]);
return <WordgardEditor.View extensions={extensions} initialValue={automergeDoc(accessor)} />;
```

A field that holds rich text contains a U+FFFC character per block marker when read as a plain string, so it should not also be opened in a plain-text editor.
