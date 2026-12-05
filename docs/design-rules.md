# Design rules

Rules for any new screen, dialog, list or component. The decisions behind the first rules are in the ADRs (0012 buttons and tokens, 0013 series, 0014 colour and contrast).

## Process
- Shared components in `libs/ui` have a Storybook story, and it is updated with the component.
- Each step is its own commit. Nothing is committed or pushed without an explicit approval.

## Tokens
- Components use role tokens (`--radius-card`, `--radius-control`, `--font-size-card-title`, `--shadow-card`). No raw radius, size or colour in a component.
- Muted text: `--color-text-secondary`. The appointment colours are for the calendar and appointment lists only.
- Cards have no shadow; their thin border carries the edge. Overlays (dialogs) keep their shadow.

## Buttons
- Two variants: `primary` (solid, one per section or dialog) and `secondary` (soft). See ADR-0012.
- A destructive action is `primary` with `tone="danger"`.
- Cancel, back, close, retry, load more and every action inside a list are `secondary`.

## Lists and notifications
- Each notification has its own "mark as read" action; "mark all as read" sits above the list.
- Notifications are grouped by the day they were written (today, yesterday, then the date), Israel time.
- The icon follows the kind: booked (plus), cancelled (prohibit), changed (edit). A series adds the repeat icon, except a cancelled one, which keeps the prohibit icon. An unknown kind uses the warning icon, so nothing is hidden.
- On a phone, the time and the action go under the text, so the text keeps the full width.

## Series and appointments
- A series appointment carries the repeat icon and the series colours. A one-off carries the regular colours.
- Ending or cancelling a series is a danger action, with a confirmation that says how many appointments it cancels. See ADR-0013.

## Forms and dialogs
- One primary action per form or dialog. The rest are secondary.
- Number fields hide their stepper arrows on touch screens.

## Mobile
- Check every change at 390px width before it is merged: no text cut, no overlap, and floating controls do not cover list content.
- Known open issue: the floating assistant button covers the last visible item of a list while scrolling on a phone. It is not yet fixed.

## Language and accessibility
- All visible text is Hebrew, right to left. Email and password fields are left to right.
- Text pairs meet WCAG AA (4.5:1 for normal text).
- Motion respects `prefers-reduced-motion`: animations stop, and nothing essential depends on them.
