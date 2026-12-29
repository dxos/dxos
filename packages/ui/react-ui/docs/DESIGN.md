# UI Next

## Design Goals

- Best pracises for Ark, Tailwind
- React/Solid
- Themeable
- Responsive (esp. mobile)
- Performance
- Support 5 sizes (xs, sm, md, lg, xl)
- Support levels (elevation)
- Scrollareas without clipping
- Not require CSS overrides
- Fits into grid (Column)
- Respects ARIA roles (human/machine readable)
- Testable

## Decisions

1. **Scope.** _(Superseded after the cut-over: the `Next` namespace is removed and the components export flat from
   `@dxos/react-ui`.)_ A parallel namespace (`Next.*`) alongside the current primitives; plugins opt in per component and old
   primitives retire once unused. Only a subset of components is in scope, starting with those in the original
   experimental story (since replaced by `components.stories.tsx`): Container, Toolbar, Block, Icon, Input, Button, Typography.
2. **Sizes.** CSS is the source of truth: theme rules keyed by `[data-size=xs|sm|md|lg|xl]` define `--block-size`,
   `--line-height`, `--font-size`, `--icon-size`, `--gap-size`. `Container` only sets `data-size`; TS exports just
   the `Size` type and `SIZES` list. One icon scale serves rail Blocks and controls, with `md` at Tailwind's `size-4`:
   `--dx-icon-size` xs 0.75rem, sm 0.875rem, md 1rem, lg 1.25rem, xl 1.5rem. The metrics live in `theme/size.css`.
   A Button (and so Toggle and `ToggleGroup.Item`) takes `size` too, setting `data-size` on itself alone, which
   `theme/size.css` scopes like any sized part.
   Namespacing _(renamed after the cut-over: the provisional `nx-` prefix became `dx-` once the current components' CSS was gone)_: rules match only `.dx-*` elements and variables are `--dx-*`, since
   `data-size`, `data-layout`, `--gutter`, `--icon-size` and `--line-height` are already used by current primitives.
3. **Framework neutrality.** Design for Solid, build React only, following Ark's layering: behavior in framework-neutral
   zag machines (Ark's where one exists, our own `@zag-js/core` machine otherwise), styling in CSS rules and plain class
   recipes, React as a thin binding. No React-only mechanisms (e.g. context) for size or level.
4. **Levels.** `data-level` sets surface, border and shadow variables for its subtree and is inherited like size;
   nested containers may step up (`+1`). Z-index is out of scope — stacking belongs to the portal/overlay layer.
5. **Grid.** One configurable `Container` replaces `Column`; rails, inner tracks, size and level are inherited, so
   nested components (forms, rows, sections) line up with their parent's gutters without placement helpers.
   - **Props.** `size`, `level`, `gutter` (`rail | inset | sm | md | lg | none | inherit`), `columns` (inner
     template, interior line names only), `layout` (`stack | row`); all rendered as `data-*` attributes resolved by
     CSS. `stack` places each child across the content track; `row` flows children through the inner tracks.
   - **Named lines.** A gutter Container lays out
     `[full-start] var(--gutter) [content-start] <columns> [content-end] var(--gutter) [full-end]`; children default
     to `content`, opt out with `full`; `Block rail='start|end'` places into the gutter at any depth.
   - **Gutter width.** Default `rail` sets `--gutter: var(--block-size)` so gutter Blocks fit at every size; `inset`
     uses `--gap-size`; named `sm/md/lg` tokens remain as layout overrides (dialogs, cards).
   - **Nesting.** Containers nest as direct children only (wrappers use `asChild`; dev-mode warning otherwise). A
     Container inheriting gutter and columns uses real `subgrid`, so even content-sized (`auto`) tracks align across
     levels; a Container setting its own gutter/columns starts a fresh template. Only fixed tracks align across
     separate subtrees (e.g. sibling scroll panes).
   - **Scrolling.** Composed, not a Container prop: `ScrollArea.Root > ScrollArea.Viewport asChild > Container`.
     The frame hosts the thumbs and becomes a subgrid when its viewport inherits (detected with `:has`); the
     viewport's gutter tracks are the padding, so the scrollbar sits in the end gutter. ScrollArea stays usable for
     non-grid content. The caller picks the trade-off:
     - `mode='overlay'` (default): the thumb paints over the end gutter; `mode='reserve'` takes the thumb's width out
       of the end track, keeping the content edge aligned but shifting end-rail Blocks inward.
     - `width='thin'` (default): a fixed 4px, which fits inside the rail Block's margin (`(block - icon) / 2`, at
       least 4px) at every size, so an overlay thumb never overlaps its icon; `width='regular'` (8px) may overlap it.
     - `native` uses the platform scrollbar and implies `reserve`.
   - **Responsive.** The pane is the query container: whatever hosts a column of content (Panel/plank, Dialog) sets
     `container-type: inline-size`, so every template root in it — header, body, footer — collapses at the same pane
     width; ScrollArea frames are containers too. A root cannot query its own width, and inheriting containers must
     never be query containers (containment disables subgrid). Below the threshold `rail` collapses to `inset`, rail
     Blocks hide, and `columns` stack to one track.
   - **Mapping.** `Column.Root` → gutter Container; `Column.Row`/`Section` → `gutter='inherit'` Container;
     `Column.Block` → `Block rail`; `Column.Center` → default placement.
6. **Spacing ownership.** Components own their inline padding; containers own the gaps between children; no component
   sets its own outer margin. `className` passes through as an escape hatch, but needing it is a design smell.
7. **First milestone.** Rebuild the story components on decisions 2–4 and 6 (Input/Button fill `--block-size`);
   Toolbar gets a zag roving-focus machine so it can claim `role=toolbar`; ARIA fixes (`aria-hidden` icons, labels);
   storybook play tests assert per-size alignment and roles. Container gains gutter/columns/layout and a composed
   ScrollArea per decision 5, exercised by a nested-form story (rails, gutter Blocks, scrollbar in the end gutter).
   No plugin adoption yet.
8. **Theming.** A theme only sets values: `--dx-*` variables plus ui-theme's color tokens (dark mode via
   `light-dark()`), applied globally or under a scope such as `[data-theme=…]`. Structure — grid, placement, the
   element tree — is not themeable. Class recipes are plain TS functions shared by the React and Solid bindings; they
   are fixed at build time, not swapped at runtime through context (unlike the current `tx()` theme functions).
   One theme therefore serves both bindings, provided they emit identical DOM (same elements, classes and `data-*`
   attributes); the shared recipes guarantee the classes, and a parity test should assert the rest.
   The focus ring takes ui-theme's `--color-focus` (decided 2026-10-01): a slot of its own, orange today, rather than
   `secondary` (an alias of green, which reads as success) or the brand primary it must stand out against.
   The theme context splits (decided 2026-10-01): `useThemeContext`'s `tx` is not carried into Next, and the runtime
   values components still need come from small hooks on the existing ThemeProvider (no new provider):
   `Next.useThemeMode()` (`themeMode`), `Next.usePlatform()` (`platform`) and `Next.useIosKeyboard()`
   (`hasIosKeyboard`), defined in `hooks.ts`.
9. **ARIA.** Interactive roles and `aria-*` state come only from zag machines (`api.get*Props()`), so a role is
   claimed only by code that implements its keyboard contract. Layout parts (Container, Block, ScrollArea) carry no
   role by default; callers add landmark or `group` roles explicitly. Icons are `aria-hidden` unless given a label.
10. **Testability.** Three hooks, one job each: every part forwards `data-testid` to its root (the only e2e
    target); every part emits Ark's `data-scope`/`data-part` (structural queries and the React/Solid parity test);
    storybook play tests assert geometry and ARIA roles.
11. **Performance.** Size, level, gutter and layout are attribute swaps resolved by CSS — never React context or
    re-renders; no JS layout measurement except the overlay scroll thumbs; container queries only at template roots.
    A benchmark story (e.g. 1,000 rows in a nested Container inside a ScrollArea) tracks render and layout cost, since
    deep subgrids and `:has` are the design's unmeasured risks.

12. **Control sizing.** Controls (Input, Button, IconButton, Select trigger) are shorter than the block
    and centred in it: `--dx-control-size: calc(var(--dx-block-size) - 2 * var(--dx-control-inset))`, with a per-size
    inset (provisional: xs 1px, sm 2px, md 2px, lg 3px, xl 3px; controls 18/20/28/34/42px). `--dx-control-icon` equals `--dx-icon-size` (one
    icon scale, decision 2), so an icon is the same size in a control as in a rail Block. The block stays the row height, so rails and Typography's first-line centring are unchanged.
13. **Field layout.** Field is a part, not a container (containers are Container, Form, Toolbar). `Field.Root` is a
    flex stack placed in the content track: Label above the control, HelperText/ErrorText below. Labels do not share a
    column across fields; `columns` remains for other row layouts..

14. **Master-detail is composed, not a component.** Selection stays in the list's or tabs' Root context
    (`Next.Listbox.useContext()`, `Next.Tabs.useContext()`); the layout is `Next.Splitter` with `collapseBelow`, a
    controllable `mode`, and `resizable={false}` by default with a static divider
    (`exemplars/MasterDetail.stories.tsx`).
15. **One disclosure timing.** `--dx-disclosure-duration` (ui-theme's `--duration-tree-disclosure`, 0 under reduced
    motion) with `--dx-disclosure-ease-open` (ease-out) and `--dx-disclosure-ease-close` (ease-in), shared by Tree,
    Collapsible, Accordion, Main and Splitter; Main keeps its own ease-in-out curve.
16. **Ref arrays in forms.** `ArrayPresentation({ ordered?: boolean; display?: 'tag' | 'title' })`; Tag refs default
    to `'tag'`, other refs to `'title'`; `ordered` implies drag reorder.

## Spike findings

The spike stories (since removed) exercised decision 5 with play tests that measured alignment across a
header, top-level rows, a nested form and a nested scroll pane — all passed (Default, Native, Narrow, Sizes). The internal-scroll variant was removed once decision 5 settled on the composed API.

1. **Subgrid survives scrolling.** A scroll frame and its viewport can both be subgrids, so rows inside a nested scroll
   pane share the parent's rails and its content-sized (`auto`) label track.
2. **Containment breaks subgrid.** `container-type` makes a grid independent, so `subgrid` silently degrades to a
   standalone grid. Only template roots (and non-inheriting scroll frames) may be query containers.
3. **Edge line names are invalid in `columns`.** `[content-start] [label-start]` is two adjacent bracket groups, which
   invalidates the whole template; `columns` may carry interior names only (`auto [field-start] minmax(0,1fr)`).
4. **Native scrollbars.** Reserving the bar's width out of the end track keeps the content edge aligned with
   non-scrolling siblings, but rail-end Blocks in the scroll pane then overlap the bar; overlay thumbs overlap them too.
5. **`asChild` onto a non-composable element** gets the dev `dx-slot-warning` wrapper, which breaks direct nesting and
   the frame's `:has(> …)` subgrid detection — scroll composition must target a composable Container.
6. **`layout` (`stack | row`) is needed.** A stack places each child across the content track; a row flows children
   through the inner tracks, pinning the first non-rail child to `content-start` (`:nth-child(1 of :not([data-rail]))`).
   A row with more content children than inner tracks spills into the end rail and wraps, so `columns` must provide a
   track per content child (or the extra children belong in a nested flex group).
7. **Scroll API (decided: composed).** Both shapes work. Internal (`scroll` prop) must split one prop set across two elements —
   `classNames` to the frame, `ref`/data attributes to the viewport — and `asChild` becomes ambiguous. Composed
   (`ScrollArea.Root > ScrollArea.Viewport asChild > Container`) keeps one element per part, the frame detects an
   inheriting viewport in CSS (`:has`) with no coupling, and ScrollArea stays usable for non-grid content.
8. **Levels need no React context.** Absolute levels reuse ui-theme's `data-surface` zones, which already paint and
   re-derive every host aspect (hover, separators, placeholder, scrollbar). Each zone publishes `--dx-level` (its
   rung), and `level='+1'` resolves against the parent's rung with a style query
   (`@container style(--dx-level: 2) { … }`), since every element is a style container. Level is independent of
   rails: an inheriting (subgrid) container can lift its surface and keep the parent's tracks. Style queries on custom
   properties are Baseline: Chrome 111, Safari 18, Firefox 151 (May 2026).
9. **Portals leave the sized scope.** Portalled content (Select's listbox) inherits neither `data-size` nor level, so
   `Select.Content` takes its own `size` and sets `data-surface='popup'`; unsized, it falls back to the `:root`
   defaults (md). Deriving the trigger's size would need JS measurement or context, both ruled out by decision 3.
10. **`asChild` merges one element's parts.** `ScrollArea.Viewport asChild > Container` renders one element, whose
    `data-scope`/`data-part` are the Container's (the child wins); the viewport is identified by `.dx-scroll-viewport`.
11. **Controls in stacks.** A stack row has no block of its own, so the enclosing Container (or `Field.Root`) pads a
    direct control child out to a block with `margin-block: var(--dx-control-inset)`; a `row` Container is at least
    one block tall and centres its items. Both are container rules, keeping decision 6.
12. **Toolbar items join by hook.** The roving machine (`components/Toolbar/toolbar-machine.ts`) is framework-neutral; Button,
    IconButton, Input and Select.Trigger join the nearest Toolbar through React context carrying the machine's api
    (behaviour, not size or level, so decision 3 holds). Arrow/Home/End keys stay with a focused text input.

## Follow-ups (Phase 1 review)

1. **Form actions use `Next.Group`**, a plain flex run with no role (`justify` start|end|between). Toolbar is reserved
   for a real keyboard contract; a row Container needs a track per child.
2. ~~**`Select.Content` keeps an explicit `size`.**~~ (superseded by 57: popups inherit the trigger's size) Portalled content leaves the sized scope, and inferring the trigger's
   size would need React context or DOM measurement, both ruled out by decisions 3 and 11.
3. **Toolbar gap is `--dx-control-inset`** (was `--dx-gap-size`, superseded once IconButtons took an inset cell, 19):
   Buttons, Inputs and Select triggers in a toolbar take the same inline margin as an IconButton's cell, so any two
   adjacent items are three insets apart (6px at md); Toolbar `Test` asserts it at md and lg.
4. **`experimental.stories.tsx` removed**; `components.stories.tsx` covers it.
5. **Controls fill with the host-derived well** (`--color-input-surface`, a small lightness step off the hosting
   surface) instead of ui-theme's fixed `--color-input-bg`, so they stay close to whatever panel hosts them.
6. **Focus ring is Next's own**: `.dx-focus-ring` draws `--dx-focus-ring-width` (2px) in `--dx-focus-ring-color`
   (orange by default), so a theme recolours it by setting one variable; the Select popup uses the same variables as
   an outline so item highlights cannot cover it.
7. **Checkbox box is icon-sized** (`--dx-icon-size`, check mark at 75%), not control-sized; it stays centred in its block.
8. **Layout.** One folder per component under `components/` (`components/<Name>/<Name>.tsx` + `index.ts`, barrel at
   `components/index.ts`); `Next.tsx` assembles the namespace; `theme/`, `recipes.ts` and `sizes.ts` stay at the root.
9. **`Field.Header` is the label row**: a `size='sm'` block row (by default) holding the Label and optional trailing
   Icons/IconButtons, whose end aligns with the control's right edge. The label takes the row's own font.
10. **Dialog** is Ark Dialog: a portalled `level='raised'` surface over the scrim with an explicit `size` (finding 9);
    Header, Body (`Container gutter='md'` as a composed `ScrollArea` viewport) and Footer (`Group justify='end'`) share
    one gutter. The Body keeps ScrollArea's `data-scope` (finding 10), and Select mounts its popup on open so a modal
    dialog's one-time `aria-hidden` sweep does not hide it.
11. **Switch** is Ark Switch in a block-tall row like Checkbox, with an icon-tall track (`--dx-icon-size` high, 1.75×
    wide, 2px thumb inset) filled with the accent when checked. Its hidden native checkbox takes `role=switch`
    (follow-up 21).
12. **Fieldset** is Ark Fieldset: a borderless `<fieldset>` stacking its Fields with `--dx-gap-size`, headed by a
    Legend that is an sm label row like `Field.Header`. Ark passes only `disabled` down to Fields, so `Field.Root`
    also defaults `invalid` from the enclosing set.
13. **Image** is an `<img>` (required `alt`, lazy, async decode) in a frame with a fixed `aspectRatio` (16 / 9 by
    default) and `fit` (cover|contain), so layout does not shift while it loads; the frame shows the well until then
    and a broken-image Icon, named by `alt`, on error.
14. **Card** is a `gutter='md'` Container at `level='+1'` (one rung above whatever hosts it) with a separator border
    and `--radius-md`; Header, Body (an inheriting Container) and Footer (`Group justify='end'`) share its content
    edge. `Card.Poster` is an Image placed `full` across the gutters, flush with the card's top corners.
15. **Collapsible** is Ark Collapsible: a block-row Trigger (caret Indicator rotating 90° when open, then the label)
    over Content whose height animates from Ark's measured `--height`; both motions are off under
    `prefers-reduced-motion`. `aria-expanded` stays true until the closing animation ends.
16. **Menu** is Ark Menu, portalled like Select: `Menu.Content` takes an explicit `size`, sits at `level='popup'` 2px
    from its trigger and mounts only while open. Items are block rows (leading Icon, label, trailing shortcut in
    `--color-fg-muted`); the highlight is `--color-hover-surface` under the popup's outline focus ring.
17. **Tooltip** is Ark Tooltip: portalled text at `level='popup'` with an explicit `size` (`sm` by default), padded by
    `--dx-gap-size`, capped at 20rem, 2px from its trigger, opening after 300ms (`openDelay`), with an arrow (follow-up 32).
    Tabbing between triggers is fixed in `Tooltip.Trigger` (follow-up 20); IconButton uses it for its label (22).
18. ~~**Checkbox and Switch occupy an IconButton's cell**~~ (superseded by 19): the box/track was centred in a
    `--dx-control-size`-wide cell.
19. **IconButton, Checkbox and Switch occupy a block-sized cell** (`--dx-block-size` square, 32px at md). The visible
    IconButton stays control-sized and is inset by `--dx-control-inset` on every side (margin inside the part, so a
    stack's or Field's `margin-block` inset is the same value and the occupied height stays one block); the checkbox
    box and switch track are centred in the cell with inline margin. An IconButton's icon therefore sits at the same x
    as a rail Block's, and labels after a checkbox or switch align with icon-button rows. Trailing Blocks in
    `Field.Header`, `Fieldset.Legend` and `Card.Header` take the same visible box and inset, so they keep matching
    IconButtons; the occupied cell, not the visible box, ends at the control's edge.
20. **Tooltip focus swap.** zag (1.43.3, unchanged in 1.44.0) queues events per microtask: the old trigger's blur
    closes its tooltip first, which clears the shared open-tooltip store, and every closed tooltip reacts by queueing a
    `close` — landing after the new trigger's focus `open`. `Tooltip.Trigger` therefore prevents zag's blur handler
    and closes a task later, so the new tooltip claims the store first (and the old one closes through the store, as on
    hover). A catalog bump would not fix it.
21. **Switch claims `role=switch`**, an exception to decision 9's "roles only from machine props": Ark's hidden input
    is a native checkbox without the role, yet the zag switch machine does implement the switch contract (Space
    toggles, checked state), so the role is earned. The native `checked` state supplies `aria-checked` to assistive
    tech; no explicit attribute is set.
22. **Icon-only button labels show in a Tooltip** (IconButton until 36), not a native `title` (which would double it); `aria-label` still names
    the button and `showTooltip={false}` opts out (e.g. inside a caller's own `Tooltip.Trigger`). The button keeps an
    id owned by a Toolbar item or an `asChild` parent, so the Tooltip looks its trigger up by that id (`ids.trigger`);
    otherwise positioning would find no anchor, since the button's own `data-scope`/`data-part` win the merge.
23. **Published as `@dxos/react-ui/next`.** `src/next/index.ts` (the `Next` namespace plus `Size`/`SIZES`) is a
    vite entry (`dist/lib/next.mjs`); the rules ship as source CSS, `import '@dxos/react-ui/next/theme.css'`
    (`src/next/theme/index.css`, following ui-theme's `./tokens.css` `style`/`default` export), resolved by the
    consumer's CSS pipeline. `sideEffects` became `["*.css"]` so bundlers keep that import. `@zag-js/core` and
    `@zag-js/react` are runtime dependencies again, since the Toolbar machine is now reachable from a published entry.
24. **Textarea** is Ark `Field.Textarea` with Input's control styling: at least 3 `rows` (the default), first-line
    padding matching a single-line control, `resize: vertical`, and optional `autoResize` (Ark's `autoresize`, which
    measures from `height: auto`, so `rows` stays the minimum).
25. ~~**DateInput**~~ (superseded by 54: segmented zag entry with an Ark calendar) was a native
    `date | time | datetime-local` input (Ark `Field.Input`, so Field wiring applies) inside a control-styled row with
    a trailing calendar/clock Icon; the platform picker button is transparent and stretched over the Icon so clicking
    it still opens the native picker (Chromium/WebKit; Firefox keeps its own button). The focus ring and disabled
    dimming are drawn on the row from the input's state (`:has`). `data-testid` goes to the row, the ref to the input.
26. **Popover** is Ark Popover, portalled like Menu (explicit `size`, `level='popup'`, 2px gutter, mounted only while
    open), padded by `--dx-gap-size`; Header/Title/Description/CloseTrigger mirror Dialog. `CloseTrigger asChild`
    closes through the popover api rather than zag's close-trigger props, whose `aria-label="close"` would rename a
    child such as "Done".
27. **Combobox** is Ark Combobox over a flat option list (`ComboboxOption` = `SelectOption`): a control row holding
    the input and a control-square caret trigger, and a portalled listbox reusing Select's popup and item rules.
    Only typing narrows the list (`filter`, default case-insensitive label substring); a selection or clear resets
    it, so reopening shows every option. `Content` lists the filtered options itself unless given children, with an
    `empty` row.
28. **Tag** is a pill `calc(var(--dx-control-size) - 2 * var(--dx-control-inset))` tall in the size's label text,
    coloured by ui-theme's `--color-<hue>-surface`/`-fg` tokens with the current Tag's valence mapping (info cyan,
    success emerald, warning amber, error rose).
29. ~~**ToggleIconButton**~~ (superseded by 36: now `Next.Toggle`) is Ark Toggle (`asChild`) over IconButton, so `aria-pressed` comes from the zag toggle
    machine (decision 9) and the label Tooltip is IconButton's; pressed takes `--color-accent-bg`/`-fg`.
30. **Select option icons.** `SelectOption.icon` leads the item and, once selected, the trigger's value (read from
    the select context); the value text takes the free space so the caret stays at the end.
31. **Toolbar items claim no `id`.** The roving machine finds its items by `data-toolbar-item`, so it leaves `id` to
    the machine composing the element. A toolbar item id overwrote a Select trigger's, zag found no anchor, and the
    listbox rendered unpositioned at the viewport origin (likewise a Menu/Popover `asChild` trigger on a toolbar
    Button, and an Input's label `for`). `expectAnchoredBelow` (`testing.ts`) asserts gap and alignment in the
    Select, Combobox, Menu, Popover and Form stories.
32. **Tooltip and Popover arrows**, on by default (`arrow={false}` on `Content` drops them), as the current primitives
    show them. Ark's `Arrow`/`ArrowTip` sized `--arrow-size: calc(var(--dx-gap-size) + 2px)` and painted with the
    popup's `--surface-bg`, so the arrow reads as part of the popup. zag grows the gutter by half the arrow box; the
    tip is scaled by 1/√2 so its corners touch that box instead of overhanging it, keeping the tip exactly the 2px
    gutter from the trigger. `expectArrow` (`testing.ts`) asserts colour, side, span and tip gap.
33. **Tooltips open on hover (after the delay) and keyboard focus only.** zag opens without the delay while any
    tooltip is open, or was unmounted open (its shared store is never cleared), so a click right after entering a
    trigger opened the tooltip and closed it on `pointerdown`: a flash. `Tooltip.Trigger` blocks zag's pointer-move
    opening and runs the Root's `openDelay` from `pointerenter`; `pointerdown` cancels it and closes, and the trigger
    stays suppressed until the pointer leaves; a focus that is not `:focus-visible` never opens. The follow-up 20
    blur deferral is unchanged. Covered by Button `Test`. A trigger whose own popup is open (`aria-haspopup` with
    `aria-expanded`) shows no tooltip on hover: a menu's layer coming up gives its trigger a leave and an enter,
    which had cleared the press and put the tooltip over the menu's first item. Covered by Tooltip `PopupTest`.
34. **Button variants and valences** follow the current Button (ui-theme `button.css`) on the same tokens, as
    `data-variant`/`data-valence` rules in `theme/control.css`, for `Button` and so `Toggle` (36):

    | Variant       | Rest                                          | Hover                        |
    | ------------- | --------------------------------------------- | ---------------------------- |
    | `default`     | `--color-input-surface`                       | `--color-hover-surface`      |
    | `primary`     | `--color-accent-bg` / `--color-accent-fg`     | `--color-accent-bg-hover`    |
    | `ghost`       | transparent                                   | `--color-hover-surface`      |
    | `outline`     | transparent, 1px `--color-separator` border   | `--color-hover-surface`      |
    | `destructive` | `--color-error-bg` / `--color-accent-fg`      | `--color-error-bg-hover`     |
    | `valence`     | `--color-<valence>-bg` / `--color-inverse-fg` | `--color-<valence>-bg-hover` |

    `valence` is `neutral | info | success | warning | error` (ui-types `MessageValence`); without it the button
    adopts an enclosing surface's `--dx-valence-bg`/`-bg-hover` (a Banner), else neutral. Outline uses the separator
    rather than the current `--color-base-surface`, which vanishes on a base surface. The current `tag` variant is
    left to `Next.Tag`. Pressed Toggles keep the accent over any variant.

35. ~~**`IconButton iconOnly`** (default `true`)~~ (superseded by 36: `iconOnly` is opt-in on `Button`), as the current IconButton: `iconOnly={false}` renders the icon then
    the `label` as text, at control height with Button's padding and `--dx-gap-size` between them, not squared or
    inset; the text names it, so it has no `aria-label` and no Tooltip. `ToggleIconButton` passes it through.

36. **One `Button`; `Toggle` replaces ToggleIconButton** (supersedes the separate IconButton of 19, 22, 29 and 35).
    IconButton was a Button with an icon, and its `iconOnly={false}` form already was a Button with a leading icon,
    so the two differed only in content. `Next.Button` now takes `icon?` (leading), `iconEnd?` (trailing), `label?`
    (or `children`, which win) and `iconOnly?: true`, which requires `icon` and `label` and yields the square
    block-cell button of 19 (`data-square`), named by `aria-label` and labelled by a Tooltip (22; `showTooltip={false}`
    opts out). Variants and valences (34) apply to every form. The union type makes `label` required exactly when the
    text is hidden. Icons are spaced from the label by `--dx-gap-size`. `Next.Toggle` is Ark Toggle over this Button
    with the same icon/label/`iconOnly` API, so a text toggle ("Bold") needs no second component; `aria-pressed`
    still comes from the zag toggle machine. All parts emit `data-scope='button'`.

37. **One `Default` and one `Test` story per component.** `withSizes()` (`stories.tsx`) renders the story once per
    size, each in a labelled `level='base'` rail-gutter Container (`data-testid='size-<size>'`, found by `sizeRow`
    in `testing.ts`) that passes the row's `size` as an arg, so every `Default` shows all sizes without per-file
    scaffolding; portalled parts inherit it from their trigger (57). Visual variants (states, valences,
    arrows, justify) are rows or args of the same story rather than extra stories, and a single `Test` play function
    holds every geometry, role and behaviour assertion for the component, ending with any overlay open unless it
    tests dismissal. A variants × sizes matrix decorator was not needed: variants render as a row per size.
    `testing/components.stories.tsx` keeps its own layout.

38. **Separator** is one 1px rule in `--color-separator` (`theme/separator.css`): horizontal it stretches across its
    track with an inset above and below; vertical it is control-tall with an inline inset, so a toolbar keeps three
    insets between any two neighbours. It claims `role=separator` (plus `aria-orientation` when vertical) unless
    `decorative`. `Menu.Separator` is Ark's part with the same rule; `Select.Separator` is always decorative, since a
    listbox owns only options and groups. `Toolbar.Gap` parts groups of items, with
    a rule only where the toolbar is `framed`, and `Toolbar.Spacer` pushes what follows to the end; neither is a
    roving item. Toolbar therefore became a namespace (`Toolbar.Root`), like every other composite.

39. **Text and layout parity.** `Typography truncate` keeps one block-tall line with an ellipsis and `tone='muted'`
    takes `--color-fg-muted` (the current `Card.Text` variants). `Label srOnly` hides the label visually but keeps
    it naming its control. `Group fill` gives every child an equal share (`flex: 1 1 0`), which is also the stretch
    mode: a lone child (the current `Form.Submit`) spans the group, so no second prop. `Container gap` sets the row
    gap only (`none|sm|md|lg` = 0/0.25/0.5/0.75rem, the current `ColumnGap`), since columns are shared through subgrid
    and a column gap would move the parent's tracks. `Column.Section label` needs no part: an inheriting Container
    with `Typography asChild` on an `<h2>` is the section, and a `label` prop would add a sibling that `asChild`
    cannot carry. `Block` stays one block wide: `square` is its default shape, and `compact` (amended for the codemods) keeps
    the width, so rail alignment holds, but drops the fixed height (`data-compact`). ScrollArea takes `orientation` (`vertical|horizontal|all`, ui-types `AllowedAxis`, the
    current values), `autoHide` (thumbs show on hover, through the thumbs' Tailwind group names), `snap` (mandatory on
    the scrolling axis) and `scrollbars={false}` (no overlay thumb and no native bar); a horizontal pane reserves no
    end-track width.

40. **Button and Toggle parity.** `Button hue` fills with a Tag's hue: the per-hue rules in `tag.css` now set
    `--dx-hue-bg`/`-fg` for `:is(.dx-tag, .dx-button)`, and a hued button's hover shifts brightness (0.94, 1.12 in dark),
    as the current `tag` variant does, since the tag palette has no hover step. `caretDown` appends a caret at 75% of the
    control icon, one inset from what it follows; an icon-only button with a caret, or `compact` (one inset of inline
    padding), gives up its square but keeps its inset cell. `tooltipSide` places the label Tooltip. `Toggle activeIcon`
    swaps the icon while pressed, read from the zag toggle context so uncontrolled toggles swap too; the current
    toggle's 90° rotation lives on `SystemButton.Disclosure` instead (51), a disclosure not being a pressed toggle. `Next.ToggleGroup` is Ark ToggleGroup over
    Buttons with the current `type='single'|'multiple'` value API: single is a `radiogroup` of `radio` items
    (`aria-checked`, styled like pressed), multiple a `group` of pressed toggles. `Toolbar.ToggleGroup` turns zag's
    roving off and drops the root's tab stop, so its items join the toolbar's roving set through Button's
    `useToolbarItem` and the toolbar's arrow handler moves over them.

41. **Field and Input parity.** `Field.Root validationValence` (ui-types `MessageValence`) is a `data-valence` on the
    field, resolved in CSS without context: the control (and a Select or Combobox trigger, whose roots take no box)
    takes a 1px inset line and its focus ring in `--color-<valence>-border`, the HelperText `--color-<valence>-text`,
    and `error` also sets `invalid` (unless given) so Ark's ErrorText shows and the control reports `aria-invalid`; a
    non-error message is therefore HelperText, not ErrorText. `Field.Label srOnly` matches `Label srOnly`. `Input start`
    and `end` render a control row like DateInput's (adornments in `--color-fg-muted`, a bare input, the ring as an
    outline from the input's `:focus-visible`), with `data-testid` on the row and the ref on the input; a trailing
    icon-only Button shrinks by one inset on each side so it fits the control height and ends one inset from the row's
    edge. `noAutoFill` sets `data-1p-ignore`; `variant='subdued'` drops the well.

42. **Select parity.** `Select.ItemGroup`/`ItemGroupLabel` are Ark's parts, the label sharing Menu's caption rule
    (`.dx-popup-group-label`). `SelectOption.iconHue` colours the option's icon in the item and trigger with a Tag
    hue's foreground (`Icon hue`, the current SelectField's `iconHue`). An Item's `children` replace its icon and label
    for custom content; the trigger still shows the option's `label`, which is also its typeahead text. `multiple` is
    Ark's, with `closeOnSelect` defaulting to off so the popup stays open while choosing; the trigger then lists the
    labels and shows an icon only for a single choice. `Select.Trigger loading` replaces the caret with a spinning
    icon (still under reduced motion) and sets `aria-busy`, for an async lookup. Values stay strings: Ark collections
    key by string, so SelectField keeps the map back to number literals (AUDIT 2.14).

43. **Toolbar parity.** `Toolbar.Root loop` (on by default) and `disabled` are machine props: a disabled toolbar
    marks the root `aria-disabled` and its item props add `disabled`, so every Button, Input, Select trigger and
    ToggleGroup item is disabled and none is a tab stop (a Link gets `aria-disabled` and ignores clicks, since `<a>`
    has no `disabled`). `Toolbar.Text` is non-item text that takes the free space and truncates. `Toolbar.Link` is a
    roving item, control-tall with a control's margin and padding so its ring matches a Button's, opening in a new
    tab like the current `Link`. `Toolbar.DragHandle` is a ghost icon-only Button with the six-dot grip, rendered
    outside the toolbar's context so it never joins the roving focus (a drag is a pointer gesture, AUDIT 2.6), with
    no Tooltip and a required `label` (AUDIT 2.10). The `useMenuActions` action-graph binding (`ActionIconButton`,
    `Toolbar.Menu`) waits for Phase 4, where react-ui-menu moves onto Next Menu.

44. **Menu parity.** `ContextTrigger`, `CheckboxItem`, `RadioGroup` (Ark's `RadioItemGroup`), `RadioItem` and
    `ItemIndicator` are Ark's parts. Option items lead with an icon-sized indicator cell (a check, or a dot for
    radio) that stays when unchecked, so their labels align with each other and with icon items. A nested menu is
    `Menu.Sub` (a Root inside a parent's Content, placed `right-start` with no gutter) opened by `Menu.SubTrigger`
    (Ark's `TriggerItem`, an item row with a trailing caret, highlighted while its menu is open); its Content is the
    ordinary `Menu.Content`. `Content arrow` draws Popover's arrow, off by default since menus usually have none. Ark
    has no virtual-trigger part: a menu without a Trigger opens under control and anchors through
    `positioning.getAnchorRect`, which the story and Test cover. The content caps itself at the positioner's
    `--available-height` and scrolls, replacing the current `Menu.Viewport`.

45. **Overlay parity.** Every portalled Content (Select, Combobox, Menu, Popover, Tooltip, Dialog) takes
    `container`, Ark's `Portal container`, which is also the first option of AUDIT 2.2 (portal into a sized scope).
    Popover passes `modal` through to zag and gains `Popover.Body`, a composed ScrollArea like `Dialog.Body` whose
    inset gutter replaces the panel's padding, while the panel caps itself at the positioner's `--available-height`.
    zag decides whether a popover has a title or description once, when its machine starts, which is before lazily
    mounted content exists, so a lazy popover was unnamed; `Popover.Title`/`Description` now register with their
    Content (a behaviour context), which sets `aria-labelledby`/`aria-describedby` itself. Ark has no virtual-trigger
    part: Popover and Menu anchor through `positioning.getAnchorRect` (Popover also has `Anchor`). `Tooltip.Trigger
content side` is the current shorthand: the trigger brings its own Root and Content, so `Next.Tooltip` stays a
    namespace. `Next.TextTooltip` is one ellipsizing line whose controlled tooltip opens only if the text is cut off,
    measured when it would open. `Next.AlertDialog` reuses the Dialog parts with `role=alertdialog` (only its own controls
    close it); it focuses a control marked `DIALOG_AUTOFOCUS_ATTRIBUTE` (`data-autofocus`, which zag's own
    initial-focus lookup already honours in a Dialog), else `Cancel`; `Action` is a `primary` Button that closes after
    its handler unless the handler prevents default. Next ships no labels for Cancel or Action (AUDIT 2.10).

46. **Card parity.** `Card.Section` is an inheriting Container, a `group` named by its optional caption. `Card.Row`
    is its own small grid rather than a subgrid of the card: a fixed block-sized icon cell (fixed tracks align across
    subtrees, decision 5, so every row's text starts at the same x without the card defining columns that the narrow
    pane collapse would drop), the text truncating, and a trailing cell kept whole. A Root or Row with `onClick` is a
    `button`, activated by Enter and Space only when it is itself the target; `Card.Action` (a ghost icon-only
    Button), `Card.Link` and `Card.Menu` (a ghost ⋮ trigger with a sized Menu) stop their clicks so a clickable card is
    not activated through them. The current `Card.Action`, a full-row button, maps to `Card.Row onClick`; the new
    `Card.Action` is the icon-only one the header and rows need. `Card.Text` is Typography with the current
    `truncate`/`variant`. `selected` sets `data-selected` and `aria-current` with an accent border; `border={false}`
    hides the frame. `fullWidth` is not copied: a Next card fills its track and its host decides the width (6).
    `DragHandle` moved out of the Toolbar namespace into `Next.DragHandle`, shared as `Toolbar.DragHandle` and
    `Card.DragHandle`.

47. **Image parity.** `Image onClick` makes the frame a `button` named by the image's `alt`, activated by Enter and
    Space (`clickable.ts`, shared with clickable Cards and Card rows); its ring is an outline, since the image fills
    the frame and would cover an inset one. Dominant-colour sampling is deferred: the sampler is private to the current
    `Image`, so reusing it means moving it to a shared utility (a change to the current component, out of this
    scope), and it reads pixels in JS, which decision 11 keeps to the scroll thumbs. Until a decision, a `contain`
    frame shows the well around the image.

48. **A press suppresses the Tooltip only until the next focus or hover** (amends 33). The trigger kept its
    click suppression until `pointerleave`, so a missed leave (the pointer never left in the browser's eyes, or a
    synthetic click) left it suppressed for good: after clicking a Toggle and toggling it with Space, neither
    keyboard focus nor a later hover showed its label. `pointerenter` now clears the press (an enter is a fresh hover,
    so a press before it is stale), as do `keydown` (keyboard use) and `blur` (a later focus is judged on its own).
    Toggle `Test` reproduces it: click, Space, Tab away and back, then hover with the real pointer. zag ignores
    `setOpen(true)` while a tooltip is `closing`, so an `openDelay` shorter than zag's 150ms `closeDelay` could still
    swallow a quick re-hover; the 300ms default cannot.

49. **Scrolling regions always use `Next.ScrollArea`; popups use `width='thin'`** (amends 44 and 45). No Next part
    scrolls with `overflow: auto` and a native bar. Menu, Select and Combobox content sits in `PopupScroll`
    (`components/ScrollArea/PopupScroll.tsx`): the ScrollArea frame is the popup surface (`.dx-popup`,
    `data-surface='popup'`, `data-size`, capped at `min(--available-height, 20rem)`) and the Ark content is its
    viewport, because zag scrolls the highlighted item into view only when the content element itself overflows
    (`scrollIntoView` checks the root's `overflow`); an inner viewport would leave keyboard navigation stranded below
    the fold. The frame drops inline-size containment so the popup still sizes to its items, and draws Menu's arrow
    beside the viewport, whose overflow would clip it. Each content is wrapped in a `composable` part, since a plain
    Ark part under `asChild` gets the dev slot-warning wrapper (finding 5), which breaks the frame's child rules; the
    wrapper restates Ark's `data-scope`/`data-part`, which the viewport slot would replace (finding 10). Popover
    already scrolls through `Popover.Body`. `Toolbar.Root` is the viewport of a thin ScrollArea along its orientation
    whose bar shows on hover. `expectScrollingPopup` (`testing.ts`) asserts overflow, no native bar and a highlight
    kept in view in the Menu, Select and Combobox `Test`s; `popupFrame` finds the surface. The "ResizeObserver
    loop" this caused when a popup widened with its trigger is fixed in 53.

50. **Tooltip uses the inverted surface** (amends 17 and 32), as the current Tooltip (`Tooltip.theme.ts`): ui-theme's
    `--color-inverse-surface` fill and `--color-inverse-fg` text, dark on a light theme and light on a dark one. The
    content carries no `data-surface`: that attribute enters a level zone whose rule paints the popup fill, which the
    inversion would have to out-rank, and a tooltip is a deliberate flip rather than a rung on the level ladder, so it
    publishes no `--dx-level`. It still takes `.dx-popup` for size, radius and shadow, and publishes its fill as
    `--surface-bg`, so the arrow (which paints `--surface-bg`) needs no rule of its own. Tooltip `Test` asserts the fill
    and text match the tokens' computed colours and differ from `--dx-surface-popup`; `expectArrow` checks the arrow.

51. **`SystemButton` presets** port `SystemIconButton` (`Add`, `Ai`, `Bookmark`, `Clipboard`, `Close`, `Delete`,
    `Disclosure`, `Download`, `Edit`, `Mic`, `Star`, `Upload`) as `Next.SystemButton.*`, plus `Save` (`primary` by
    default, `ph--check--regular`) and `Cancel` (Close's glyph, its own label and intent) for form and dialog
    footers. Every preset is a `Next.Button` (or `Next.Toggle` for Star and Bookmark), icon-only by default:
    `iconOnly` (default `true`) passes through as on `Next.Button`, so `iconOnly={false}` shows the label after the
    icon with no Tooltip, and `showTooltip`/`tooltipSide` apply only to the icon-only form; a preset takes Button's
    variant, valence, hue and Tooltip props but not `icon`. Labels default from react-ui's `system-button.*`
    translations via `useTranslation(translationKey)` — the first i18n in Next, so a story needs
    `parameters: { translations }` — and `label` overrides them. Star and Bookmark take Toggle's
    `pressed`/`defaultPressed`/`onPressedChange` and own the state (`useControllableState`) because the label, not
    only the icon, follows it. Disclosure is a Button with `aria-expanded` (`expanded`/`defaultExpanded`/
    `onExpandedChange`), named "Open" or "Close" (`system-button.open`/`close`; the current `SystemIconButton` keeps
    `expand`/`collapse`), and one caret-right that turns 90° while expanded (`data-disclosure` with
    `aria-expanded='true'` in `theme/system-button.css`, a 150ms transition dropped under `prefers-reduced-motion`),
    replacing the swap to caret-down. Colour classes became a `data-icon-valence` rule: a pressed Star's glyph takes
    `--color-warning-text` and a landed copy's check `--color-success-text`; a recording Mic takes `hue='error'`.
    Clipboard's label swaps to "Copied" once a copy lands; Mic keeps a required `label`, there being no translation
    for it. The story shows one row per preset, icon-only then labelled; `SystemButton` `Test` covers names, geometry
    against `controlSize` at every size (icon-only square, labelled as tall), the labelled text with no Tooltip, Save's
    variant, the toggles, `aria-expanded` and the caret's computed rotation, and a stubbed clipboard write. Form and
    Dialog stories use labelled `Save`/`Cancel` in their actions.

52. **Nested menus report to the root's `onSelect`, and a submenu's first item sits level with its trigger row**
    (amends 44). zag gives every `Menu.Sub` its own machine, linked to its parent only through `setParent`/`setChild`
    for focus, pointer routing and closing: `invokeOnSelect` calls the `onSelect` of the machine that owns the item,
    so a leaf in a Sub never reached the root's handler. `Menu.Root` publishes its `onSelect` in a context and a Sub
    without one of its own passes its parent's to its Ark Root, so one handler on the root sees selections at any
    depth; a Sub's own `onSelect` still overrides. zag also selects the _highlighted_ value, and highlights on pointer
    move only while the interaction modality is `pointer`, so a synthetic hover after keyboard use highlights nothing.
    A Sub's Content takes `.dx-submenu`, whose frame overhangs the positioner by `--dx-control-inset` (the viewport's
    block padding) above for a `-start` placement and below for a flipped `-end` one, so the first (or last) item
    lines up with the row floating-ui aligns the positioner to, at every size and depth, with no gap between panels.
    Menu `Test` walks File ▸ New ▸ Diagram ▸ Flowchart from the keyboard at every size, asserting each Sub opens to
    the right with its first item level (±0.5px) with its trigger row, that `Selected: new-flowchart` reaches the root
    and that every menu closes.

53. **Popups reposition outside ResizeObserver callbacks** (amends 49). The Select `multiple` case (the popup stays
    open while its trigger widens) logged "ResizeObserver loop completed with undelivered notifications". floating-ui's
    `autoUpdate` observes the trigger; its callback repositions, and zag's size middleware sets `--reference-width`
    (the `.dx-popup` `min-width`) in a microtask before that delivery ends. The popup's ScrollArea viewport, which the
    overlay thumbs observe, is portalled near the body and so shallower than the trigger: the browser skips a
    shallower observation that changes mid-delivery and reports the loop. The thumbs were the victim, not the cause,
    so `ScrollAreaThumbs` is unchanged. `popupPositioning` (`PopupScroll.tsx`, used by Select, Combobox, Menu and
    Popover Roots) sets zag's `updatePosition` hook: the first placement of each open runs at once (deferring it left
    the popup unfocused, so Escape missed it) and later ones run in the next animation frame, which is the same frame
    for a scroll-driven update and one frame later for a resize. Select `Test` fails on any loop error
    (`watchResizeObserverLoop` in `testing.ts`) and checks the popup still widens with its trigger.

54. **Field parity: every current `Field.*` part has a Next equivalent** (supersedes 25). All behaviour is zag's, so
    decision 3 needs no exception.
    - **`Next.DateInput`** replaces the native input and keeps its API: `type` `date | time | datetime-local` and the
      native value strings, which are also the current `Field.Date/Time/DateTime` formats (`YYYY-MM-DD`, `HH:mm`,
      `YYYY-MM-DDTHH:mm`, plus `:ss` at `granularity='second'`), controlled or not, with `min`/`max`, `hourCycle`,
      `locale`, `name`. Entry is zag `date-input` (Ark 5.39, zag 1.43.3): one `spinbutton` per segment, ordered by
      locale, typed digit by digit with auto-advance, stepped with ArrowUp/Down, PageUp/Down, Home/End. zag's formatter
      always includes the date, so `time` passes its own `DateFormatter` and the segments it yields, over a fixed
      base date. The native input goes rather than staying as a light option: two date APIs would overlap, and the
      segmented one is a single format in every browser (the AUDIT gap). `react-aria-components` is no longer a
      dependency: its import-time focus patch collided with zag's non-writable one on page unload.
    - **Calendar.** `date` and `datetime-local` wrap the row in Ark `DatePicker` sharing the value: the row is its
      `Control` (floating-ui's anchor, so no virtual anchor as the current `PickerWrapper` needed), the trailing
      trigger is `DatePicker.Trigger asChild` over a ghost icon-only Button (the `Field.TriggerIcon` role), and the
      portalled Content (`level='popup'`, explicit `size`, finding 9) holds zag's day, month and year tables. The
      calendar keeps its own, roughly square shape rather than the anchor's width (`.dx-popup`'s `--reference-width`
      minimum is dropped): seven block-sized square days plus its padding at every size, placed `bottom-end` so it
      ends under the trigger. `min`/`max` disable days; picking a day keeps a date-time's time. `picker={false}` drops
      it; `time` has none.
    - **Field wiring.** Ark's date input ignores the field context, so DateInput passes the field's label id to zag
      (the segment group is `aria-labelledby` it), the field's control id to the hidden input, and the description,
      invalid, disabled, read-only and required state itself. PinInput names its cells' `group` the same way; Ark's
      NumberInput and PasswordInput read the field themselves.
    - **`Next.PinInput`** is Ark `pin-input` with a string value: `length` (6), `mask`, `otp` (one-time-code autofill),
      `type`, `onValueComplete`; each cell is a `--dx-control-size` square. **`Next.NumberInput`** is Ark
      `number-input` in the control row with trailing decrement/increment Buttons (`stepper={false}` hides them);
      **`Next.PasswordInput`** is Ark `password-input` with an eye toggle whose label follows the state
      (`ignorePasswordManagers` is Input's `noAutoFill`). Stepper and toggle labels are translated (55).
    - **The control row is shared, not a new part.** Input's adorned row (`.dx-input-row`: adornments, outline ring,
      disabled dimming, a trailing icon-only Button inset to fit) now also hosts DateInput, NumberInput and
      PasswordInput; a popup trigger is a Button in its `end` slot. A frame for third-party editors stays with AUDIT
      milestone 10.
    - **`Field.Block`** needs no part: Checkbox and Switch already occupy a block cell (19), so they take the row an
      input would; `Next.Block` remains for icons. **Root** takes Ark's `asChild`, `required` and `readOnly`; the
      current Label shows no required marker, so none is added (Phase 4 milestone 1). **Textarea** gains
      `variant='subdued'`.
    - **Tests.** zag reads segment and PIN digits from React's `onBeforeInput`, which only trusted key presses raise, so
      those stories type with the runner's real keyboard (`vitest/browser`) and PinInput also clicks with it.

55. **Field follow-ups.** NumberInput's stepper and PasswordInput's toggle take their default labels from react-ui's
    `number-input.increment|decrement.label` and `password-input.show|hide.label` translations (as SystemButton, 51);
    the `*Label` props still override them. A label click cannot focus DateInput's or PinInput's hidden input, which is
    what `Field.Label` points at, so each marks the part to focus (`LABEL_TARGET_ATTRIBUTE`: the first editable
    segment, the first cell) and `Field.Label` focuses it, found beside the field's control element (a DOM lookup, no
    context). Covered by the DateInput and PinInput `Test`s. Range/multiple date selection stays deferred.
56. **`Next.Panel`** (Phase 4 decision 1). `Root` is a flex column that fills its parent (`width`/`height: 100%`), sets
    `data-size` and a `level` (`base` by default, an absolute rung) and is the pane's query container. `Toolbar` is a
    `Next.Toolbar.Root` and `Statusbar` a block-tall row in label text and `--color-fg-muted`, both on ui-theme's
    `bar` aspect, which steps off the panel's level like the current Panel's toolbar. `Content` grows between them: a
    composed ScrollArea around a `rail` Container (`gutter`, `columns`, `gap`, `layout` pass through), whose frame
    drops its own inline-size containment so the Container collapses against the panel, as the toolbar and statusbar
    do. Panel `Test` covers the stacking, size reaching controls and rails, the overlay thumb in the end gutter and
    the collapse of a narrowed panel.
57. **Popups inherit the trigger's size** (Phase 4 decision 2; supersedes follow-up 2 and the explicit sizes of 10,
    16, 17, 26 and 54). `usePopupSize` (`PopupScroll.tsx`) resolves a portalled part's size: its own `size` if given,
    else the `data-size` of the nearest sized ancestor of its trigger or anchor, looked up by the id zag gives that
    element (`closest('[data-size]')`), recomputed whenever the popup opens; else a fallback. Select, Combobox (from
    its control row), Menu (trigger or context trigger; a Sub's trigger is its item in the parent popup, so every level
    takes the root's size), Popover (anchor, then trigger), Tooltip, Dialog and AlertDialog, and DateInput's calendar
    (the row, its anchor) use it. Fallbacks keep the old defaults: `md` for Menu, Popover and Dialog, `sm` for Tooltip,
    the `:root` metrics otherwise. A popup with no trigger element (a Dialog opened by state, a virtual anchor) takes
    its fallback. Tooltip now follows its trigger too, so a label tooltip reads at the row's size rather than always
    `sm`. The stories dropped their `size={size}` props; each popup's `Test` asserts an inherited size and one explicit
    override (`expectPopupSize` in `testing.ts`), and Menu asserts every Sub level inherits.
58. **`Next.Listbox`** is Ark `listbox` over a flat `ListboxOption` list (`value`, `label`, `disabled`):
    `selectionMode` `single` (default) or `multiple`, controlled or not (`value: string[]`), `deselectable`,
    `disabled`, `loopFocus`; keyboard navigation, typeahead and `aria-selected`/`aria-activedescendant` are zag's.
    `selectionMode='none'` renders a plain `list` of `listitem`s with no focus or keyboard contract (decision 9). The
    Content is the viewport of a thin ScrollArea and carries Container's attributes (`containerAttributes`, now shared
    with `Container`) rather than rendering a Container under `asChild`, which would replace its `listbox` scope
    (finding 10) — and zag scrolls the highlight into view only when the listbox element itself overflows (as 49).
    An Item is a row Container with its own template (block-sized icon cell, label over an optional description, a
    trailing cell for actions or the `ItemIndicator`), like `Card.Row` (46). Rows use ui-theme's state tokens as
    `dx-hover`/`dx-selected`/`dx-current` do: hover and highlight `--color-hover-surface`, selected
    `--color-selected-surface`, `current` (`aria-current`) `--color-current-surface`; the focus ring is drawn on the
    highlighted row while the listbox has focus. Groups are not exposed yet (no caller in react-ui-list needs them).
59. **Drag and drop parts** (Phase 4 decision 5). `Next.DragHandle` moved to `components/DragHandle/` (Toolbar's
    roving context now lives in `Toolbar/toolbar-context.ts`, so the handle can opt out of it without a cycle) and
    gains `onMove(direction)`: with it the handle is a tab stop with `aria-roledescription` "drag handle" and a
    keyboard contract — Alt+ArrowUp/Down move at once; Space or Enter grabs (`aria-pressed`, lit), ArrowUp/Down then
    move, and Space, Enter, Escape or blur drops. A move reorders and so blurs the handle's element; the handle ignores
    that blur and refocuses itself in the next frame. Steps are announced through one shared polite live region
    (`announce`, created at the end of the body, so it adds no grid track beside the handle), with react-ui
    translations (`drag-handle.*`). Without `onMove` the handle stays a pointer-only grip outside the tab order (43).
    `Next.DropIndicator` is an absolutely placed 2px line on a row's `top` or `bottom` edge in
    `--dx-drop-indicator-color` (the focus-ring colour), taking no track in a row Container; Listbox rows are
    positioned for it. `Next.DragPreview` is a block-tall chip whose `data-size` and level come from its source row's
    nearest ancestors (`dragScope`: attribute reads, no layout), for pragmatic-drag-and-drop's portalled native
    preview (AUDIT 2.6). react-ui adds no drag binding: pointer dragging and reorder logic stay in react-ui-list.

## Form spike follow-ups

From the react-ui-form Form spike (`react-ui-form/src/next/SPIKE.md`) and its user review.

60. **Form nesting: enclosed and indented, no surface stepping.** A nested object is a grid Fieldset
    (`gutter='inherit'`, rendered as a `group` element, since a `<fieldset>` cannot be a subgrid) with `inset`: it spans
    only its parent's content track and inherits that track's edge lines, so its fields keep the `content` placement
    (and any interior column line, such as the settings `control` line). Its 1px separator border and `--dx-gap-size`
    padding indent it one step per depth. It stays on its host's surface: stepping a level per depth does not scale,
    since the `+1` ladder runs out at popup. A grid set or Collapsible Content keeps its parent's row gap (`row-gap: inherit`),
    except an inset set, which spaces its fields at half the size's `--dx-gap-size` (4px at md, against the form's 8px),
    so they read as one group.
61. **Row fields** (Phase 4 decision 3). `Field.Root layout='row'` is a subgrid row of its parent's `columns`: header
    and helper before the interior `control` line, the control after it, stacked below the collapse width.
    `level='+1'` draws the bordered settings card.
62. **One trailing column.** Every trailing icon in a form column centres on the block-wide end cell of the row:
    - a row action (an icon-only Button or Block in `Field.Header` or a Fieldset legend, a list row's remove);
    - a Select caret or Combobox trigger;
    - an Input `end` icon-only Button (DateInput's calendar, PasswordInput's toggle);
    - the last of NumberInput's compact steppers.

    All are the size's control icon size. `Field.Header` and legends therefore take their field's size (supersedes
    the `sm` default of follow-up 9): the row is control-tall, its text in the size's label step, and its square
    Buttons drop their block inset. A legend given an explicit `size` is a heading row. `expectEndCell`
    (`testing.ts`) asserts the rule.

63. **Rows in a scroll viewport size to their content.** `minmax(block, auto)` rows grow only into a definite-height
    container's free space, so a row taller than a scrolling Panel Body overflowed it centred, half above its top.
    A scrolling row viewport uses `auto` rows. `Container align='start'` tops a row's cells of differing heights,
    such as two forms side by side, instead of centring them.
64. **Label colours: content outranks interface text.** Field labels, header Typography, Fieldset legends and help
    text (`Field.HelperText`) all use ui-theme's `--color-fg-subtle`; help text is one size step smaller than its label
    (`--dx-helper-font-size`, the next-smaller size's label step; xs and sm have no smaller step). Error text is
    unchanged. A Checkbox or Switch label is the control's own text and keeps the base colour. The required mark is the
    current Form's: `--color-warning-text`, `max(0.125em, --dx-control-inset)` after the label text.

## Phase 3: react-ui-form port

Parity audit, Next shortcomings and the milestone plan for the react-ui-form and react-ui-list rewrites: [AUDIT.md](./FORM-LIST-AUDIT.md).

`@dxos/react-ui-form` (~155 importing files; public extension points `fieldMap`, `FormFieldRenderer`, `fieldProvider`,
`createSelectField`, `FormFieldRow`) is ported as a **parallel `react-ui-form/next`** with the same `Form.*` API and
renderer contract, rendered with `Next.*`, so plugins and their custom renderers migrate one at a time (decision 1's
parallel-namespace approach; no compatibility shims).

1. **Prerequisite:** export Next from `@dxos/react-ui` (a `next` subpath and its CSS).
2. **Field coverage.** Direct Next equivalents: Text, Password, Number, Tuple, GeoPoint, Boolean (Switch), Select/
   AsyncSelect, Autofill, InlineRef, nested groups (Fieldset + Collapsible + Tooltip), array add/remove (`Button iconOnly`).
   New components: `Textarea`, `DateInput`, `Popover` + `Combobox` (Ref/lookup), `Tag`, `Toggle` (was `ToggleIconButton`), optional
   `Banner`; Select needs option icons. Restyle only: HuePicker, the markdown editor, OrderedList, `DxAnchor`.
3. **Layout mapping.** `Form.Viewport` → `Next.Container gutter` + composed `Next.ScrollArea` (no Column helpers);
   `FormFieldRow` → `Field.Root` + `Field.Header` (error icon/Tooltip and array actions in the trailing slot);
   `labelPlacement: 'beside'` → Checkbox/Switch labels; `inline` hides the header; `static` renders Typography.
4. **Open decision:** `variant='settings'` (bordered two-column label/control grid, ~37 files) conflicts with decision
   13's label-above fields and needs a Container-`columns` settings layout.
5. **Order:** export → new components → `react-ui-form/next` core on ready fields (reusing the tested
   `resolveFieldRenderer`) → settings layout → Ref/lookup fields → pilot plugin.
6. **Wrapper focus rings are outlines.** Combobox, DateInput, Checkbox and Switch draw their ring on a wrapper with
   children that fill (the Combobox trigger, the Switch thumb), so they use an inset outline — outlines paint above
   descendants, inset shadows below. The FocusRings audit fails when an inset-shadow ring host has a filled child.
7. **Combobox Enter picks the first match.** `inputBehavior` defaults to `autohighlight`, so typing highlights the
   first matching option and Enter selects it.

## Phase 4 decisions (react-ui-list/next foundations)

1. **`Next.Panel` hosts a plank.** A new parallel component (`Root`, `Toolbar`, `Content`, `Statusbar`); Root sets
   `data-size`/level and is the pane's query container (decision 5); Content is a composed ScrollArea around a gutter
   Container (superseded: Body is a plain slot, Part naming rule 5). The current `Panel` stays untouched; plugins switch
   when they adopt Next.
2. **Popups inherit the trigger's size.** On open, a popup's Content copies `data-size` from its trigger's nearest sized
   ancestor (one DOM lookup per open, no context); an explicit `size` prop still wins. Supersedes follow-up 2.
3. **Settings layout deferred** to the react-ui-form port (AUDIT §3.2 recommends two-track subgrid rows via Container
   `columns`); the react-ui part is only letting `Field.Root` join a parent's columns as a subgrid row.
4. **Tree deferred** to the last milestone; decide after Listbox and drag-and-drop, with an Ark `tree-view` spike
   against `TreeModel` (lazy atom children, virtualization, drop-on-row).
5. **Drag and drop stays on pragmatic-drag-and-drop** (vanilla core, Solid-compatible; reuses `useReorder` and plugins'
   `onMove`/drop policies). Next adds a `DragHandle` part (ghost icon-only Button, grip icon), `--dx-*` drop
   indicators, a size-scaled drag preview, and keyboard move-up/down on the handle. Every reorder drag is a move:
   rows set `effectAllowed = 'move'` on `dragstart`, and the source row accepts itself as a no-op drop target, so no
   `dragover` in the list is left to the browser (which answers with its copy cursor). Known limitation: Chrome on
   macOS still shows the green "+" copy badge for one frame before the page answers the first `dragover`; Mosaic
   shows the same flash, and page code cannot reach it.

## Part naming

Rules for the parts of every Next composite and its wrappers in sibling packages, adopted 2026-09-30: Ark's
conventions throughout, with the three DXOS-specific choices below. The audit behind them is AUDIT §6 "Part naming
audit" (points 25–39, all accepted as recommended except where these rules say otherwise).

1. **Content is the component's own element.** `Content` is Ark's element for the component (the menu, listbox,
   popup or disclosure region), never a wrapper around it, so its ref, `data-part` and ARIA land on one element.
2. **Scrolling is composed.** It comes only from `ScrollArea.Root > ScrollArea.Viewport asChild > <part>`; a part
   that scrolls itself (a popup's Content, `Toolbar.Root`, a list's Content) wraps itself so its own element is the
   viewport, since a part must keep its ref and `data-part` (finding 10).
3. **A list scrolls only when composed in a `Viewport`.** List Contents (`Listbox.Content`, `OrderedList.Content`) never
   scroll on their own; `Listbox.Viewport`/`OrderedList.Viewport` is the `ScrollArea.Root > ScrollArea.Viewport
asChild` sugar around them (decided 2026-10-12, replacing a `scroll` prop that defaulted to `true`). Without one the
   host scrolls, so a list dropped into a scrolling page cannot trap wheel and trackpad gestures (AUDIT point 14).
4. **Viewport belongs to ScrollArea.** A composite's `Viewport` part is only ever a ScrollArea (the list sugar above),
   since Ark uses the name only for scroll-area's scrolling element.
5. **Header, Body, Footer.** `Card`, `Dialog`, `Popover` and `Panel` share them; `Panel.Toolbar`/`Statusbar` become
   `Panel.Header`/`Footer`, generic regions that size to their content (`auto minmax(0,1fr) auto`) and hold a
   `Toolbar.Root` as a child when they need one. A one-row toolbar keeps adjacent planks aligned, and an empty header
   takes no space. Body is a plain slot (decided 2026-10-01): the growing row, with `asChild` and no ScrollArea or
   Container of its own. Scrolling content composes
   `Panel.Body asChild > ScrollArea.Root > ScrollArea.Viewport asChild > Container`; a canvas or board
   takes the slot directly with `asChild`. Root `width='document'` pads a scrolling Body's viewport. The Body's gutter
   is the panel's (decided 2026-10-02): the first Container under a Body that names no `gutter` takes Root's `gutter`
   (`sm`, the form inset main uses, by default), through a context that every Container, and the grid parts
   `Fieldset` (with a gutter) and `Banner`, clear for their subtree, so nested Containers stay subgrids. Content that
   puts icons in the rails (a list of rail rows, a Card) names `gutter='rail'`; `Form.Viewport` takes the default.
6. **Items follow Ark's anatomy.** Every composite with items exports `Item`, `ItemText`, `ItemIndicator`,
   `ItemGroup` and `ItemGroupLabel`, so any row can be composed from parts.
7. **Data renders the default row; children replace it.** An Item with no children renders its default layout from
   `item` (`item.icon`, `item.label`, `item.description`, the indicator); with children, they replace the whole row
   and compose it from parts (`ItemIcon`, `ItemText`, `ItemDescription`, `ItemIndicator`, any trailing control). No
   `icon`/`description`/`trailing` props, so each thing has one way to do it and `children` means the same in
   Listbox, Select, Combobox and Menu. `ItemDescription` exists only where the option type carries a description
   (Listbox, and Combobox, whose rows grow by a line for it; other popup rows are one block tall); Menu adds `ItemShortcut`, which Ark lacks (rule 8), and its items
   take `item` data (`MenuOption`) like the list composites'.
8. **Ark names first.** A part Ark has takes Ark's name (`CloseTrigger`, `ItemIndicator`, `RadioItemGroup`,
   `TriggerItem`, `Fieldset`), so our `data-part`s and Ark's docs agree; DXOS names are only for parts Ark lacks
   (`Header`, `Body`, `Footer`, `AlertDialog.Cancel`/`Action`), and Radix names are not carried over.
9. **Internals stay bundled.** Positioner, Backdrop, Arrow, HiddenInput and leaf controls' Control/Thumb are not
   parts; a bundling part (`Select.Trigger`, `Combobox.Control`) renders its Ark sub-parts by default and accepts
   them as children, so splitting is opt-in.
10. **Flatten only what changes behaviour.** A host re-exports a part only when it behaves differently inside the
    host (`Toolbar.ToggleGroup` gives up its own roving focus); unchanged foreign parts are imported from their own
    namespace (`ToggleGroup.Item`, `DragHandle`), since the composite-components skill forbids re-exported foreign
    parts and a part should have one import path.
11. **Leaf controls are single components.** Checkbox, Switch, Toggle, NumberInput, PinInput, DateInput and
    PasswordInput take `label` as a prop and expose no parts, since no consumer composes their internals.
12. **Required is automatic.** `Field.Label` renders Ark's required indicator whenever `Field.Root` is `required`;
    `Field.RequiredIndicator` is exported only for custom placement or a different mark.
13. **Wrappers keep the base names.** A sibling package's wrapper (`@dxos/react-ui-list/next` `Listbox`) uses the
    wrapped composite's part names, so one vocabulary spans packages.

## Text emphasis

Decided 2026-10-01. Text colours rank content above interface: a field's value and secondary user data outrank the
label that names the field.

1. **Ranking now, on today's tokens.** Values and primary text use the base text colour; secondary content (subtitles,
   URLs, counts, units) uses `--color-fg-muted`; interface text (field labels, help text, legends, placeholders)
   uses `--color-fg-subtle`, with help text one size below its label so the two stay distinct at the same colour.
2. **Emphasis names, applied last.** When the current components are deleted, the text colours are renamed across the
   whole codebase in one change to an emphasis scale: `--dx-text` (default), `--dx-text-muted` (today's description),
   `--dx-text-subtle` (today's subdued). Names state emphasis, not use, so components pick a step and a new use needs
   no new token; `primary`/`secondary` are avoided because `primary` already means the accent. Renaming earlier would
   leave two schemes in use until the old components go.
