/**
 * The shell's bridge, whichever place the page runs in. The desktop preload puts `window.openfilmNative` on the page
 * (src/preload.cjs); a plain browser has none — the web host's shim (bridge.web.ts) puts its own there, over HTTP.
 * The flag is read before either implementation loads (the shim installs its `openfilmNative` later), and the
 * exported names, and the two globals each implementation installs, are the same in both.
 */
export const isDesktop = 'openfilmNative' in window;
const bridge = isDesktop ? await import('./bridge.desktop') : await import('./bridge.web');
export const host = bridge.host;
export const ownWindow = bridge.ownWindow;
export const ready = bridge.ready;
