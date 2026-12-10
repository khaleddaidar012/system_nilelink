# Task 01 — Theme Audit and Shared Foundation

**Status:** complete

**Priority:** high

**Dependencies:** none

## Objective

Map current theme behavior and establish reusable light/dark design tokens before changing individual product surfaces.

## Scope

- Audit the public website, customer portal, and operations admin for theme providers, CSS variables, hard-coded colors, component variants, charts, overlays, and persisted preferences.
- Reconcile the existing app theme with the reference token table in the design PDF. Record any deliberate deviations before implementation.
- Define semantic tokens for canvas, surface, card, subtle/muted surface, default/strong/contrast borders, primary/secondary/tertiary/disabled text, accent/default/soft, and positive/warning/danger/info states.
- Keep brand Corten and logo assets readable in either mode. Document token ownership so product-specific surfaces do not bypass the shared system with unexplained hex values.
- Establish mode selection: system preference for first visit, explicit light/dark/system choice, persistence, and no hydration flash.
- Define behavior for loading, empty, error, disabled, hover, focus, selected, modal, drawer, popover, and toast states.

## Acceptance Criteria

- A single documented token source maps both light and dark values for all semantic roles.
- The selected mode is consistent across public, portal, and admin navigation without a flash on initial render.
- Manual mode choice persists and can be changed back to system preference.
- Theme changes do not alter business state, permissions, or data.
- Text and controls meet WCAG AA contrast targets in both modes; status is never conveyed by color alone.

## Deliverables

- Token and component mapping for all three surfaces.
- List of legacy overrides to remove or retain with reasons.
- Theme preference contract used by the next three tasks.

## Audit Findings and Current Implementation

- `app/layout.tsx` owns the document root; `components/layout/ThemeProvider.tsx` is mounted by `app/[locale]/layout.tsx`, so one preference can cover public, portal, and admin routes.
- The previous provider supported only light/dark, defaulted to light, and read local storage after the first render. The root now resolves the saved preference or operating-system preference before hydration; the provider also listens for operating-system and cross-tab changes.
- Shared semantic tokens are defined in `app/globals.css` under the `--nl-*` names and exposed as Tailwind `app-*` utilities. Legacy `secondary-*`, `site-dark`, portal, and brand-scoped colors remain available while the surface-specific tasks migrate and review them.
- A shared mode selector now offers System, Light, and Dark in the public, portal, and admin headers and in the customer account menu.
- Theme foundation implementation is complete. Visual and contrast validation is tracked in [Task 10](./10-validation-and-release.md).
