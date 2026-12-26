# NileLink mobile review

For every mobile task, work on one task at a time. Before reporting completion, run npm run typecheck and npm test from mobile. Check the changed screen in the actual Expo web app, including Arabic and English and both themes when relevant.

Run npm run preview:web from mobile to start or reuse the local Expo server and open http://localhost:8181/ in the user's browser. If that tab is already open, run npm run preview:web -- --no-open and focus the tab. Navigate to the changed screen and leave it visible. If a screen is unreachable, report that explicitly. Do not substitute a static mockup. Leave Metro running for Fast Refresh.

Keep browser preview local. Do not submit real credentials or production writes in browser preview. Native push, permissions, and device-specific changes require a physical-device check. Report what was actually verified. Wait for the user's review before pushing or moving to another task unless explicitly directed otherwise.
