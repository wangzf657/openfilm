/**
 * The app's window: Studio's editor, as the open-source Studio is (its App, unchanged), and the chat in the column
 * Studio leaves for it (lib/host.ts `panel`). One page, one theme, one layer of dialogs over both.
 */
import { host, ownWindow, ready, isDesktop } from './bridge';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from 'openfilm/studio-ui/App.tsx';
import { FocusNav } from 'openfilm/studio-ui/components/FocusNav.tsx';
import { SignInDialog } from 'openfilm/studio-ui/components/SignInDialog.tsx';
import { applyStudioHost } from 'openfilm/studio-ui/lib/host.ts';
import { mountChat } from '../chat/src/mount';
import { HomeComposer } from '../chat/src/components/HomeComposer';
import { CanvasModelPicker, canvasWritingModel } from '../chat/src/components/ModelPopover';
import { loadWritingMenu, watchWritingMenu, writingMenu } from '../chat/src/lib/writing-menu';
import { currentAgent, useLocalAgents } from '../chat/src/state/local-agent-store';
import { firstTime } from 'openfilm/studio-ui/lib/first-time.ts';
import './shell.css';
import '../chat/src/chat.css';

host.composer = HomeComposer;
host.canvasWriting = {
  Picker: CanvasModelPicker,
  selection: canvasWritingModel,
  menu: { read: writingMenu, subscribe: watchWritingMenu, load: loadWritingMenu },
};
/* someone new is shown round (Studio's components/first): with the agent the chat works with, and told when something was
   marked on the picture for it */
host.firstTime = {
  agent: () => { useLocalAgents.getState().hydrate(); return currentAgent(useLocalAgents.getState()); },
  pick: (id) => { useLocalAgents.getState().hydrate(); useLocalAgents.getState().pick(id); },
};
const { refer } = host;
if (refer) host.refer = (reference) => { if (reference.kind === 'region') firstTime.did('ring'); refer(reference); };
// Wait for the per-page recovery choice before the first editor can start decoding.
void ready.then(() => {
  applyStudioHost();
  /* the account sign-in is the desktop app's; the web host has none (总计划 A2) */
  createRoot(document.getElementById('root')!).render(<StrictMode><FocusNav /><App />{isDesktop && <SignInDialog />}</StrictMode>);
  /* an editor in a window of its own (src/workbench-windows.mjs) has no chat: the main window's is the project's */
  if (!ownWindow) void mountChat(document.getElementById('of-chat')!);
  /* the web edition's export notice (C4): the host watched the film queue finish and the plugin
     pushed it to this project's pages — the desktop's system notification, as the browser's own,
     shown when this tab is not in front */
  if (!isDesktop) void import('openfilm/studio-ui/api.ts').then(({ projectEvents }) => {
    /* the host says which project the page shows now (its hello) and on every switch
       (StudioHost projectChanged); one event stream watched at a time */
    let watching: string | null = null;
    let stop: (() => void) | null = null;
    const watch = (id: string) => {
      if (!id || id === watching) return;
      watching = id;
      stop?.();
      stop = projectEvents(id, (event) => {
        if (event.type !== 'plugin' || event.plugin !== 'web-host') return;
        const said = (event as { data?: { type?: string; project?: string } }).data;
        if (said?.type !== 'export-completed' || typeof Notification === 'undefined') return;
        if (!document.hidden) return;
        void Notification.requestPermission().then((granted) => {
          if (granted !== 'granted') return;
          const notice = new Notification('OpenFilm', { body: `已导出完成：${said.project ?? watching ?? ''}` });
          notice.onclick = () => { window.focus(); notice.close(); };
        });
      });
    };
    host.projectChanged = (project) => watch(project.id);
    void Promise.resolve(host.hello?.()).then((said) => {
      const now = (said as { project?: { id?: string } | null })?.project;
      if (now?.id) watch(now.id);
    });
  });
});
