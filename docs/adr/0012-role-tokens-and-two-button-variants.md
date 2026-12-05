# Role tokens, and two button variants

Decided 2026-12-05.

- Components use design tokens by role, never a raw value. The roles live in the design system settings: `--radius-card`, `--radius-control`, `--font-size-card-title`, `--shadow-card`. To change how every card looks, change its role, not each component.
- The shared button has two variants only:
  - `primary`: solid, the one action that completes a section or dialog. One per section.
  - `secondary`: a soft tint of the accent. Every other action: list rows, retry, load more, cancel, back, close.
- A destructive action (cancel, delete, end a series) is a `primary` button with `tone="danger"`. It is not a third variant.
- No new button variant is added without a new ADR. A new look for a case that fits these two is a role or a tone, not a variant.
- Storybook shows both variants and the danger tone for every shared button change.
