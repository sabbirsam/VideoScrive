# Working on VideoScrive

Start by reading `PROGRESS.md`, then `docs/PLAN.md`. Keep `PROGRESS.md` current: update it after every finished piece, before starting the next one, and mark something **done** only when a test or real run proves it.

Rules:

- Use Node 24 from `C:\Tools\RE\node24`.
- `src/core` stays free of DOM and Node APIs.
- Each editing action is a command with a schema, so the interface, voice and AI share it.
- Build page elements with `h()` from `ui.js`. Never put project text into `innerHTML`.
- Use only code, artwork and media whose license allows it.
