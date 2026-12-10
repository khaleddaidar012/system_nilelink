# Task 02 — Public Website Dark Mode

**Status:** pending

**Priority:** high

**Dependencies:** [01 — Theme foundation](./01-theme-audit-and-foundation.md)

## Objective

Apply the shared theme to the public marketing website while preserving its current content, imagery, and brand identity.

## Scope

- Apply semantic tokens to navigation, hero, service cards, quote forms, tracking content, insights/articles, FAQ, contact sections, footer, and shared page layouts.
- Support desktop and mobile layouts, including mobile menu, language menu, quote forms, success/error states, and overlays.
- Preserve image legibility and introduce dark-mode scrims only where text needs protection.
- Keep the Corten brand control and logo variants consistent with the design reference.
- Respect system preference and the shared explicit mode toggle/persistence behavior.

## Acceptance Criteria

- All public routes render coherently in light and dark mode in Arabic and English.
- No section remains unintentionally pure black or retains light-mode text on a dark surface.
- Links, focus rings, forms, validation, and disabled states remain clear and accessible.
- Mobile navigation and quote flows remain usable in both modes.
- Light-mode appearance remains unchanged except for intentional token normalization.
