# Colour and contrast

Decided 2026-12-05.

- The app has one accent for buttons, links and the navigation: the green in the colour settings. It is not changed per screen.
- The calendar and the appointment lists have their own colours: a regular appointment is a light blue, a series is a light teal with a ring. Those are the only places these colours are used.
- Muted text has its own token (`--color-text-secondary`). It is not named after appointments, even where it began there.
- Before a new colour is adopted, every text-on-background pair it touches must reach WCAG AA (4.5:1 for normal text). The current palette was checked on 2026-12-05 and every key pair passes (lowest 4.6:1, the warning text on a muted surface).
- A proposed palette is shown as a mockup and checked for contrast before it is applied in code. Options that were only proposed are not in the code.

## Update: printed week direction (decided 2026-12-06)

Replaced for the calendar screens by ADR-0015 (paper diary direction, 2026-12-17).

The weekly calendar moves to the printed direction with palette 4. This replaces the first two bullets above once the build lands; until then the code keeps the current colours.

- Ground and text: paper `#f5f1ea`, ink `#2d2440`.
- Accent (dates, headings, the series ring): plum `#7b3f6e`. It replaces the green accent for this screen; the navigation accent is decided with the rest of the redesign.
- Regular appointment: background `#e7e2f0`, text `#2d2440`.
- Series appointment: background `#f7f0e0` (soft sand), text `#5a4000`, plus a repeat icon and the label "סדרה". Decided 2026-12-06 at the user's request: the earlier rose tint read like an error, and the first sand was too bold, so the series colour is now a softer sand. The series ring was removed. A regular appointment keeps a 3px edge in its text colour on the start side, which the user asked to restore on 2026-12-06. A series is identified by its tint, its repeat icon and its label. Contrast: text 8.53:1.
- Contrast, checked 2026-12-06: regular text 11.50:1, series text 8.68:1, ring against the series background 3.25:1 (non-text, so 3:1 is the requirement). All pass.
- A series still differs from a one-off by its tint, its ring and its repeat icon. Colour alone never marks a series.
