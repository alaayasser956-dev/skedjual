# Desktop-optimize the dashboard

## Goal
Apply the selected Command Bento direction so every dashboard page uses laptop space intentionally while deliberately optimizing desktop, tablet, and mobile layouts and keeping all workflows unchanged.

## Changes
- Widen the shared dashboard workspace and rebalance the desktop sidebar at laptop breakpoints.
- Standardize desktop page headers, spacing, responsive content grids, and button/filter alignment across Overview, Bookings, Clients, Services, Settings, and Scan QR so controls feel consistently placed.
- Recompose Settings into a responsive 12-column layout: related compact sections share rows, while complex employee and team sections remain full-width.
- Place Overview analytics side by side where appropriate and improve desktop information density.
- Adjust Bookings, Clients, and Services toolbars, filters, lists, and category sections to use available laptop width without changing their actions or data.
- Refine tablet and mobile layouts with full-width controls, clean stacking, and stable responsive rows below the desktop breakpoint.

## Validation
- Check Settings, Overview, Bookings, Clients, Services, and Scan QR at 1280px laptop width.
- Check a mobile viewport to ensure navigation and content remain usable.
- Confirm there is no horizontal overflow, clipped text, overlapping controls, runtime errors, or build errors.

## Technical details
- Use the existing semantic theme tokens and Button components; no new visual palette or business logic.
- Implement shared desktop layout primitives in the dashboard shell/global styles, with route-specific grid classes only where content structure differs.
- Record the shared dashboard layout convention in `AGENTS.md`.
