/**
 * Studio's export queue watched from the host (ported from the desktop's keep-awake.mjs, C4 — the
 * keep-awake and the Dock progress stay desktop-only: a browser page can do neither). Only
 * active-state changes and newly completed jobs cross: `changed(true/false)` while the queue has
 * work, `completed(project)` once per finished export.
 */

/**
 * A Mac window's Dock progress while Studio actually has outstanding exports. A project can
 * run after its tab closes; without a measured fraction, keep the native bar indeterminate.
 * @param {boolean} active @param {{ exporting: number | null, exportStage?: string }[]} tabs
 */
export function exportDockProgress(active, tabs) {
  if (!active) return -1;
  const reported = tabs.filter(tab => Number.isFinite(tab.exporting));
  if (!reported.length || reported.every(tab => tab.exporting === 0 && tab.exportStage)) return 2;
  const total = reported.reduce((sum, tab) => sum + Math.min(1, Math.max(0, tab.exporting ?? 0)), 0);
  return total / reported.length;
}

/** Observe live Film queue transitions in Studio. Only active-state changes and newly completed jobs cross processes.
 * @param {(active: boolean) => void} changed
 * @param {(project: string) => void} [completed] */
export function watchExportActivity(changed, completed) {
  const active = new Set();
  return (/** @type {{ type?: string, plugin?: string, data?: unknown }} */ event) => {
    if (event.type !== 'plugin' || event.plugin !== 'film') return;
    const notice = /** @type {{ type?: string, job?: { id?: string, status?: string, project?: string } } | null} */ (event.data);
    if (notice?.type !== 'export') return;
    const job = notice.job;
    if (typeof job?.id !== 'string') return;
    const hadWork = active.size > 0;
    if (job.status === 'waiting' || job.status === 'running') active.add(job.id);
    else if (job.status === 'done' || job.status === 'failed' || job.status === 'cancelled') {
      const wasActive = active.delete(job.id);
      if (wasActive && job.status === 'done' && typeof job.project === 'string') completed?.(job.project);
    } else return;
    if (hadWork !== (active.size > 0)) changed(active.size > 0);
  };
}
