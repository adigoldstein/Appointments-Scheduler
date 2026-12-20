# Role tokens, and two button variants

Decided 2026-12-05.

- Components use design tokens by role, never a raw value. The roles live in the design system settings: `--radius-card`, `--radius-control`, `--font-size-card-title`, `--shadow-card`. To change how every card looks, change its role, not each component.
- The shared button has two variants only:
  - `primary`: solid, the one action that completes a section or dialog. One per section.
  - `secondary`: a soft tint of the accent. Every other action: list rows, retry, load more, cancel, back, close.
- A destructive action (cancel, delete, end a series) is a `primary` button with `tone="danger"`. It is not a third variant.
- No new button variant is added without a new ADR. A new look for a case that fits these two is a role or a tone, not a variant.
- Storybook shows both variants and the danger tone for every shared button change.

## Update: action colour (decided 2026-12-06)

- Buttons use the action role, not the accent and not the ink: `--color-action` (plum `#7b3f6e`), `--color-action-hover`, `--color-action-soft`, `--color-action-soft-strong` and `--color-action-text`.
- `primary` is solid plum with white text (7.56:1). `secondary` is the soft plum tint with `--color-action-text` (11.07:1). Both pass WCAG AA.
- The accent (green) stays for links, focus and the navigation, and is not used for buttons.
- The change is in the shared button, so it applies everywhere a button is used, not only the calendar. Storybook needs a check for both variants before this is merged.

## Update: printed corners and fields (decided 2026-12-06)

- Card and modal corners (`--radius-card`) are 6px, and so are controls (`--radius-control`), taken from `--radius-sm`. They were 18px and 12px.
- Cards have no shadow; the thin border carries the edge (unchanged).
- Inputs, the autocomplete field, the date picker and pagination use a white surface with a stronger border (`--color-border-strong`), so every field shares one look.
- Overlays (the modal and the autocomplete dropdown) keep their shadow, as before.
- Helper text in fields uses `--color-text-secondary` (AA), not `--color-text-muted`.

- Inside the `paper` theme (ADR-0015) `primary` also has a red offset shadow that disappears when pressed, and `tone="danger"` uses a print-coloured shadow. It is a look of `primary` in that theme, not a third variant. `secondary` has the same shape there (card fill, print edge, print offset shadow, marker on hover, pushed on press), so a pair reads as one family.
