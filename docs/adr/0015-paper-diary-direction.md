# Paper diary direction for the calendar

Decided 2026-12-17. Replaces the "printed week direction" update in ADR-0014 (palette 4, plum) for the calendar screens. Everything else in ADR-0012 and ADR-0014 stays.

The calendar looks like a page from a paper diary, with entries written by hand. The aim is a screen that does not look like a generic booking tool, and that comes from the work itself: hours, names, a day on a page. Mockups of the day page, the week page and the new-client form were reviewed on 2026-12-17; the diary page was chosen over a departure-board direction.

## Scope

- The direction applies to the schedule feature (`libs/feature-schedule`) first, then the client form. It is switched on by a `.paper` class on the page, so the sign-in, settings and every other screen keep the current palette until a later ADR says otherwise.
- No logic changes. The week grid, dragging, extra windows, series and the phone agenda keep working as they do. Only templates, styles and tokens change.
- Hebrew only, right to left (ADR-0006). The hours column sits on the start (right) side. Times and ranges keep `dir="ltr"`.

## Tokens

All new values are roles in `libs/design-system`, scoped under `.paper`. A component never carries a raw colour or font.

| Role | Value | Use |
| --- | --- | --- |
| `--paper-sheet` | `#f5edd8` | The page |
| `--paper-card` | `#fbf6e6` | Slips: dialogs, the client card |
| `--paper-ink` | `#1d2f6b` | Handwritten entries and field values |
| `--paper-ink-soft` | `#4a5a94` | Secondary handwriting, hour numbers |
| `--paper-print` | `#2a2118` | Printed text: headings, labels, the action colour |
| `--paper-stamp` | `#b3332a` | Status stamps, the current time, errors |
| `--paper-marker` | `#f6d84c` | The highlight on the appointment happening now |
| `--paper-muted` | `#6b5f48` | Helper text, footers |
| `--paper-rule` | `#c9bfa3` | Ruled lines (decoration) |

Fonts, all with Hebrew glyphs and self-hosted through `@fontsource`, like Rubik:

- Display: Frank Ruhl Libre, for the date and headings.
- Hand: Gveret Levin, for client names and the values typed into a slip.
- Label: Secular One, for labels, hours, buttons and badges.
- Rubik stays the base font for everything outside the paper screens.

## Rules

- **Handwriting is for short text.** Names, meeting types and field values only. Never a paragraph, an error explanation or helper text. An entry shorter than 30 minutes (its block is under 36px) uses the label font, not the hand font, so it stays readable.
- **Colour never carries status alone.** The state of an appointment is a word and a mark, with the text colour unchanged. A stamp is used only where the data has the state: today the schedule has no "done" or "cancelled" appointment (a cancelled one is removed), so the week grid shows only the marker and the series mark. The stamps apply when the backend adds those states:
  - Done: a strikethrough and the stamp "הושלם".
  - Cancelled: a strikethrough and the stamp "בוטל".
  - Happening now: the marker highlight and the tag "עכשיו".
  - Series: the repeat icon and the label "חוזר" (ADR-0013 and the series rule in the design rules hold).
- **No opacity on text.** Faded text fails the contrast rule. A past or done entry keeps `--paper-ink-soft` (5.65:1) and relies on the strikethrough.
- **Buttons keep two variants (ADR-0012).** In `.paper`, the action role becomes `--paper-print`: `primary` is solid print colour with card-coloured text (14.62:1); `secondary` is the soft paper tint `#ebe3cc` with print text (12.33:1), as ADR-0012 already says. No third variant is added. A destructive action is still `primary` with `tone="danger"`, which uses `--paper-stamp`.
- **Shadows.** Cards still have no shadow. Two objects may lift off the surface, and only these: the diary sheet and the slips (dialogs, which are already overlays). Both use one new role, `--shadow-paper`.
- **No desk.** The mockups showed the sheet on a dark green desk. In the app the sheet sits on the normal page surface (`--color-surface`), because the shell, navigation and header already own the page background.
- **Decoration is CSS.** Ruled lines, binding holes, the margin line, tape, torn edges, stamps and the marker are drawn with gradients and masks. No images. They are classes in `base/_paper.scss` (`paper-sheet`, `paper-ruled`, `paper-holes`, `paper-stamp` and so on), not mixins, because component styles do not import SCSS; a template applies the class.
- **Motion.** The drop-in of a new entry and a slip is `motion-paper-in` in the animation library, so the global `prefers-reduced-motion` rule already turns it off, and nothing depends on it.

## Contrast

Checked on 2026-12-17 (WCAG, normal text needs 4.5:1, non-text 3:1).

| Pair | Ratio |
| --- | --- |
| Ink on sheet | 10.76 |
| Ink on card | 11.62 |
| Ink-soft on sheet | 5.65 |
| Ink-soft on marker | 4.67 |
| Print on sheet | 13.53 |
| Muted on sheet | 5.36 |
| Muted on card | 5.79 |
| Stamp on sheet | 5.25 |
| Stamp on card | 5.67 |
| Card text on print (primary button) | 14.62 |
| White on stamp (danger button) | 6.13 |
| Ink on marker | 8.88 |

Fails, and the fix:

- The small `:00` under each hour was `#b3a98c` on the sheet (2.01:1). It uses `--paper-ink-soft`, or is dropped.
- White on the "now" tag red `#c8453b` is 4.81:1, which passes but is close. The tag uses `--paper-stamp` (6.13:1).
- Ruled lines (1.57:1) and the margin line (4.12:1) are decoration. They carry no information, so no ratio applies. Hour and time text carries the information.

## Dialogs

A dialog opened inside a `.paper` page becomes a slip without a change to the dialog: `ui-modal` adds the tape, the paper shadow and the printed rule through `:host-context(.paper)`. There is no new modal variant and no input on the dialogs. The slip is not rotated, so forms stay straight. The notice tints (yellow, red, green, blue) are remapped inside `.paper`.

## Client form

`user-form.page` (the client and provider forms, create and edit) carries the `paper` class as its host. The card becomes an index card through `:host-context(.paper)` in `ui-card`: square corners, the paper shadow and a red rule under the title. Input and autocomplete labels use the label font. The page has a strip of tape. Typed values keep the base font.

## Side menu

The shell's side menu is our own: a column on a desktop, a drawer over the page on a phone, built on the CDK (`cdkTrapFocus`) and CSS. Angular Material was used only for `mat-sidenav`, so it is gone from `package.json`. The closed drawer is `inert` and `visibility: hidden`; it opens with focus inside, closes on Escape, the backdrop or a link, and gives focus back to the toggle (but not after a link, since the page changes). No Material overrides are needed for the margin line any more.

## Shapes

Decided 2026-12-18 after a mockup. Inside `.paper`, `--radius-sm/md/lg/xl` are 2/3/4/4px and the `--radius-card` and `--radius-control` aliases are re-declared there (a `var()` alias resolves where it is declared, so remapping the base token alone leaves it at 6px). Buttons are 3px, fields 2px. The primary button sits on a red offset shadow (`-3px 3px`, `-2px 2px` for `sm`; falls on the trailing side because the app is RTL) and is pushed into it when pressed; `tone="danger"` swaps the red for the print colour. `secondary` has the same shape (card fill, print edge, print offset), so the two read as a pair; on hover it takes the marker. This is a look of `primary`, not a third variant, so ADR-0012's two variants hold; no change to the `ui-button` API. Badges are small sticky notes: 1px corners, soft shadow, tilted -1.2deg, label font, tint from the role tokens. The week-grid, day-agenda and client-row mini badges use `--radius-sm` instead of the pill. Pills remain only for the assistant launcher button.

## Result notes

The result of an action ("התור הוזז", "נשמר", an error) is a square sticky note with a folded corner, in the bottom corner of the content beside the menu (the opposite corner from the assistant button). `ui-note` is the look; `NoteStore` (`@app/shared/notes`) is how a page shows one, with `success(text)` or `error(text)`, and the shell renders them. A success note goes away after 6 seconds, an error stays until it is closed; at most 3 at once. An error is announced as an alert, a success politely. The body is set in the base font because the hand font draws digits and colons badly. The sheet is clipped to the folded corner, so the component draws its shadow on the host around the clip. Hints and empty states are not notes: a hint is quiet text that stays with its field.

## Empty states

`ui-empty` shows a small ink-blue line drawing with a marker-yellow stroke above the usual sentence (calendar, envelope, day, repeat). The drawing is decoration (`aria-hidden`); the sentence carries the meaning. Rubber-stamp and taped-sketch variants were mocked and not chosen.

## Storybook

Stories render in an RTL box with the `.paper` class; a toolbar switch shows the base look without it.

## Open

- Sticky notes: result messages are done (see Result notes); `NoteStore` is wired to the schedule page only, the other pages still show their inline status line and move over in a follow-up. Next, real notes on an appointment or a client, which is a feature (column, migration, DTO, shared type) and a decision of its own.


- Values typed into a field are still set in the base font. Handwriting for them needs changes in `ui-input` and `ui-autocomplete`, and email, phone and password fields would stay in the base font.

- The red offset shadow on the main button, dropped in the first mockup, came back in the shape pass as a look of `primary` inside `.paper` (see Shapes).
- Which other screens move to the paper direction is decided after the calendar and the client form are built and seen with real data.
- The mini month calendar and the sticky note from the mockup are not part of this change. The note needs a notes field in the backend, and the month calendar is a new feature.
