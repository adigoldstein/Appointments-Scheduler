# Design

Written from the built system on 2026-12-06. Source of truth for values: `libs/design-system/src/lib/styles/settings/`. This file explains the decisions behind those values; it does not copy them.

## Direction

Operate surface (the provider and client app screens). The look is printed and calm, like a working ledger: a heavy rule over each page title, plain rules instead of boxes, one interactive colour, and warm neutrals. Product truth is in `PRODUCT.md`.

## Colour

- **Ink** (`--color-primary`, `#2d2440`): the solid primary where a control is not an action.
- **Action** (`--color-action`, plum `#7b3f6e`): buttons, links, focus, the current page in navigation, and the calendar's dates and headings. `--color-accent` points to the same plum, so the app has one interactive colour.
- **Paper and neutrals**: `--color-surface`, `--color-surface-muted`, `--color-surface-raised`, the borders and the text greys.
- **Appointments** (calendar and lists only): a regular appointment is a soft lavender (`--color-appointment-regular`) with ink text. A series is a soft sand (`--color-appointment-series`) with brown text (`--color-appointment-series-text`), a repeat icon and the label "סדרה". Colour alone never marks a series.
- **Status**: success is a deep sage (`--color-success`); danger, warning and info keep their meaning. Notices use soft pastel tints (`--color-pastel-*`), each with a text pair that passes AA.
- All text pairs pass WCAG AA (4.5:1). Non-text outlines are not required to reach 3:1 when the meaning is also carried by tint, icon or label.

## Shape and rules

- Corners are small: 6px for cards, controls and modals (`--radius-card`, `--radius-control`, `--radius-sm`). Pills stay round.
- Cards have no shadow; the thin border carries the edge. Overlays (modal, dropdown) keep their shadow.
- Page titles: a 4px rule above, and the title at `--font-size-3xl`.
- Calendar rows: a regular appointment has a 3px edge in its text colour on the start side. A series has no edge.
- Inputs and other fields share one look: white surface, stronger border (`--color-border-strong`), helper text in `--color-text-secondary`.

## Type

- One family, Rubik with system fallbacks, for both text and display (`--font-family-base`, `--font-family-display`).
- Sizes come from the `--font-size-*` scale. Numbers and times use tabular figures.
- The UI is Hebrew and right to left. Email and password are left to right.

## Components

- **Button**: `primary` is solid action colour; `secondary` is the soft action tint; a destructive action is `primary` with `tone="danger"`.
- **Badge**: `info` is the soft sage tint (`--color-pastel-green-*`), used for "לכל לקוח חדש".
- **Header and sidebar**: a 2px rule under the header; the current navigation item is the action colour on its soft tint, with no edge.
- **Card, input, modal, autocomplete, date picker, pagination**: see the rules above; they take their values from the role tokens.

## Calendar

- Week grid on desktop with seven columns; under 760px, a day picker with one day's agenda.
- Working hours are open; outside them the column is muted. Hours that clients cannot book yet are hatched.
- Drag and drop, meeting-type choice, extra windows and the "open until" line are unchanged.

## Exceptions and open items

- Storybook is built, but the stories were not reviewed visually after the colour change.
- The floating assistant button can cover the last list item on a phone (a known open issue).
- The chat panel and the recurring-page title were restyled on 2026-12-06; the other dialogs use the shared rules but have no bespoke printed styling.
- The `--color-appointment-blocked-text` token is referenced by the client list and is not defined; this predates the redesign.

## Decisions log

See `docs/adr/0012-role-tokens-and-two-button-variants.md` and `docs/adr/0014-colour-and-contrast.md`.
