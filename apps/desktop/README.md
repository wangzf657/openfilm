# OpenFilm desktop package

The editor's shell page and the chat column beside it, plus the small pure-logic modules they (and their
tests) still share. The Electron main process was removed in the desktop trim (B7/B8): the web edition
(`apps/web-host/start.mjs`) serves the built shell to a browser, and there is no desktop app to run here.

- `shell/` — the shell page: upstream Studio's App as it is, the chat mounted beside it, and the two bridges
  (`bridge.desktop.ts` unchanged; `bridge.web.ts` puts a shim on `window.openfilmNative` for a plain browser,
  W3). `node apps/web-host/start.mjs` serves its build (`shell/dist/`) as the editor.
- `chat/` — the chat column (React): conversations, turn streams, the composer, reference pills.
- `src/` — the main process's pure helpers that remain in use (agent definitions, browser policy, session
  navigation, page zoom, and the like), imported by the shell/chat and covered by their own tests.

```sh
pnpm --filter @openfilm/desktop test        # node --test src/*.test.mjs + shell/bridge-web-protocol.test.mjs
pnpm --filter @openfilm/desktop typecheck   # tsc -p chat && tsc -p shell
pnpm --filter @openfilm/desktop build:shell # vite build (part of the repository's pnpm build)
```

TRADEMARK questions: see packages/openfilm/TRADEMARK.md.
