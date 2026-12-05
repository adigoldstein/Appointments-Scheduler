# Colour and contrast

Decided 2026-12-05.

- The app has one accent for buttons, links and the navigation: the green in the colour settings. It is not changed per screen.
- The calendar and the appointment lists have their own colours: a regular appointment is a light blue, a series is a light teal with a ring. Those are the only places these colours are used.
- Muted text has its own token (`--color-text-secondary`). It is not named after appointments, even where it began there.
- Before a new colour is adopted, every text-on-background pair it touches must reach WCAG AA (4.5:1 for normal text). The current palette was checked on 2026-12-05 and every key pair passes (lowest 4.6:1, the warning text on a muted surface).
- A proposed palette is shown as a mockup and checked for contrast before it is applied in code. Options that were only proposed are not in the code.
