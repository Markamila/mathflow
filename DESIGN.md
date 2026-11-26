# MathFlow 1.5 — Neutral Green

Based on the second approved visual concept and the v1.4 common workspace shell. This is an incremental update, not a new application.

- Neutral white/gray surfaces, muted green accent (#456e63), 4px radii, no decorative shadows on cards.
- Shared top navigation and preferences on all three pages; standard and simplified profiles unchanged.
- Grid on the handwriting canvas; selection outlines on handwriting/photo/page use green instead of blue. High contrast mode retains its dedicated palette.
- Existing actions and identifiers retained. The concept's sharing and notifications are not new functional features in this release.
- Light document paper in dark mode; printing styles retained.
- Google login uses the same palette. No changes to authorization, server, Docker, user data, or recognition model.

Install on v1.4: extract into project root, replacing files. Run `npm run build`, `npm test`, then `npm start`. Existing .env, .venv, node_modules and Git history remain untouched.

Checks: TypeScript compilation, 82 Node tests, 21 Python tests, 27 static layout configurations (three pages, three viewport widths, three profiles including high contrast and dark). Chromium navigation is blocked by the environment; static HTML was loaded with CSS inline. Interactive recognition, Google login and Word export were not retested in the browser. Preview uses a demonstration equation, not a recognition request.
