import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../chat/src/App';
import { setLanguage } from '../chat/src/i18n';

// Keep the drag source and the chat on the same in-memory media registry in browser tests.
export { dragLocalMedia } from 'openfilm/studio-ui/lib/resource-drag.ts';

// The tests read English words; the chat starts in Chinese until Studio says its language.
export function mount() {
  setLanguage('en');
  const project = { id: 'demo', path: '/demo', name: 'Demo' };
  createRoot(document.getElementById('root')!).render(<App initialProject={project} initialSelection={null} initialFfmpeg={true} />);
}
