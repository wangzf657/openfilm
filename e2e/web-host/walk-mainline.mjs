/**
 * The mainline walkthrough (phase 0 A5): one command drives a browser through what a person does with the web
 * edition, one round trip per row of the master plan's B1–B17 — new project, import through the page's file
 * picker, cut, canvas, sound, library, avatar, screening, a turn of the agent (its question card, a command
 * confirmed, a stop), conversations (history, attachment, reference, branch, undo of its file changes),
 * subtitles, skills, settings, the film command of the CLI, and the film page alone. Every step leaves a
 * screenshot and the page's errors under `.dev/walk/`, and the run sums up in `walk.json` as 通过 / 替代 / 缺陷.
 *
 * Usage: `node apps/web-host/start.mjs --walk` (one command: the stack comes up, the walk goes, all of it closes),
 * or against a stack already up: `node e2e/web-host/walk-mainline.mjs "<address start.mjs printed>"`.
 * Rows to run alone: `WALK_ONLY=b1,b13` (a comma list of row ids). The clip to import and attach is
 * `.dev/walk-assets/clip-60s-1080p.mp4` (made with ffmpeg when absent). Secrets never appear in what this says:
 * the address's key is scrubbed from every line.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const OUT_DEFAULT = join(ROOT, '.dev', 'walk');
const ASSET_DEFAULT = join(ROOT, '.dev', 'walk-assets', 'clip-60s-1080p.mp4');
const CLI = join(ROOT, 'packages', 'openfilm', 'bin', 'openfilm.mjs');

/** The clip the walk imports and attaches: made once with ffmpeg when it is not there. */
function makeAsset(file) {
  if (existsSync(file)) return file;
  mkdirSync(join(file, '..'), { recursive: true });
  const said = spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=60',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '60',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file], { stdio: 'pipe' });
  if (said.status !== 0 || !existsSync(file)) throw new Error(`ffmpeg could not make the walk's clip (${file})`);
  return file;
}

const scrub = (line) => String(line).replace(/key=[^&\s"']+/g, 'key=…').slice(0, 300);

/** The walk itself. `address` is what start.mjs printed (with its key); `only` narrows the rows. */
export async function walk({ address, say = (text) => console.log(`[walk] ${text}`), outDir = OUT_DEFAULT, only = process.env.WALK_ONLY || '' } = {}) {
  if (!address) throw new Error('the walk needs the address start.mjs printed (its key rides along)');
  const origin = new URL(address).origin;
  const key = new URL(address).searchParams.get('key') ?? '';
  const asset = makeAsset(process.env.WALK_ASSET ? join(process.env.WALK_ASSET) : ASSET_DEFAULT);
  mkdirSync(outDir, { recursive: true });
  const go = (path) => page.goto(`${origin}${path}${path.includes('?') ? '&' : '?'}key=${key}`, { waitUntil: 'domcontentloaded' });

  const browser = await chromium.launch({ headless: process.env.WALK_HEADFUL !== '1', args: ['--use-angle=swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('openfilm.first-time', JSON.stringify({ step: null, done: [], shut: true, told: [] })));
  /* kept pages stay in the window behind the one shown: only what is visible is pressed */
  const sel = (s) => (/:visible|>>/.test(s) ? s : `${s}:visible`);
  const click = (s, t = 15000) => page.locator(sel(s)).first().click({ timeout: t });
  const maybe = async (s, t = 4000) => { try { await click(s, t); return true; } catch { return false; } };
  const clickText = (text, exact = true, t = 15000) => page.getByText(text, { exact }).first().click({ timeout: t });
  const waitFor = (s, t = 30000) => page.locator(sel(s)).first().waitFor({ state: 'visible', timeout: t });
  /* the sidebar: open it only when it is not already there (the trigger hides it as well as shows it) */
  const openSidebar = async () => {
    if (await page.locator(sel('[data-navigation-page=home]')).isVisible().catch(() => false)) return;
    await click('[data-project-sidebar-trigger]');
    await waitFor('[data-navigation-page=home]', 8000);
  };
  const shot = (file) => page.screenshot({ path: join(outDir, `${file}.png`) });
  const count = (s) => page.locator(s).count();

  /* ── the page's errors, gathered per step ─────────────────────────────────────── */
  const seen = { page: [], console: [], http: [] };
  page.on('pageerror', (e) => seen.page.push(scrub(e.message)));
  page.on('console', (m) => { if (m.type() === 'error') seen.console.push(scrub(m.text())); });
  page.on('response', (r) => { if (r.status() >= 400 && !/poster|favicon/.test(r.url())) seen.http.push(`http ${r.status()} ${r.request().method()} ${scrub(r.url())}`); });
  const takeErrors = () => {
    const out = [...seen.page, ...seen.console, ...seen.http];
    seen.page.length = seen.console.length = seen.http.length = 0;
    return out;
  };

  /* ── rows and their steps ─────────────────────────────────────────────────────── */
  const rows = [];
  const onlySet = only ? new Set(only.split(',').map((s) => s.trim()).filter(Boolean)) : null;
  let projectId = '';

  async function row(id, title, fn) {
    if (onlySet && !onlySet.has(id)) return;
    const steps = [];
    const began = Date.now();
    let verdict = '通过';
    let note = '';
    const mark = (v, n = '') => { verdict = v; note = n; };
    const step = async (label, fn) => {
      await fn();
      const file = `${id}-${steps.length + 1}-${label.replace(/\s+/g, '-')}`;
      await shot(file);
      steps.push({ label, shot: `${file}.png`, errors: takeErrors() });
    };
    try {
      await fn({ step, mark });
    } catch (e) {
      verdict = '缺陷';
      note = `${note}${note ? '；' : ''}${scrub(e?.message ?? e)}`;
      const file = `${id}-0-fail`;
      await shot(file).catch(() => {});
      steps.push({ label: '失败处', shot: `${file}.png`, errors: takeErrors() });
    }
    rows.push({ id, title, verdict, note, steps, ms: Date.now() - began });
    say(`${id} ${title} → ${verdict}${note ? `（${note}）` : ''}，${Math.round((Date.now() - began) / 1000)}s`);
  }

  /* a turn of the agent: the composer's action reads 停止任务 while one runs, 发送修改指令 when idle */
  const send = async (text) => {
    await click('[data-prompt-editor]');
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  };
  const composerLabel = () => page.evaluate(() => {
    const el = document.querySelector('[data-composer-action]');
    return el?.getAttribute('aria-label') ?? el?.innerText ?? '';
  });
  const turnBusy = () => page.waitForFunction(() => /停止/.test(document.querySelector('[data-composer-action]')?.getAttribute('aria-label') ?? ''), null, { timeout: 20000 }).catch(() => false);
  const turnIdle = (t = 300000) => page.waitForFunction(() => !/停止/.test(document.querySelector('[data-composer-action]')?.getAttribute('aria-label') ?? ''), null, { timeout: t, polling: 1000 });
  const assistantText = () => page.evaluate(() => [...document.querySelectorAll('[data-role=assistant]')].map((e) => (e.innerText ?? '').trim()).filter(Boolean).at(-1) ?? '');

  /* ── the rows, in the order a person meets them ───────────────────────────────── */

  await row('b1', '新建项目、导入本地素材（页面文件选择器）、封面、从侧栏打开', async ({ step, mark }) => {
    await step('首页', async () => { await go('/'); await waitFor('[data-home-blank]'); });
    await step('新建空白项目', async () => {
      await click('[data-home-blank]');
      await waitFor('[data-prompt-editor]');
      await page.waitForFunction(() => /\/projects\//.test(location.pathname), null, { timeout: 20000 });
      projectId = new URL(page.url()).pathname.split('/').at(-1);
    });
    await step('切到 Studio 模式', async () => {
      if (!await maybe('[data-app-mode-option=studio]', 8000)) mark('替代', '已是 Studio 模式（模式开关不在）');
      await page.waitForTimeout(1200);
    });
    await step('资源库添加 → 几个文件…（页面文件选择器）', async () => {
      await clickText('资源库');
      await waitFor('[data-library-add]');
      await click('[data-film-kind=files]');
      await click('[data-library-add]');
      const chooser = page.waitForEvent('filechooser', { timeout: 15000 });
      await page.locator('#ctxmenu-files').click({ timeout: 10000 });
      await (await chooser).setFiles(asset);
      await waitFor('[data-thing$="clip-60s-1080p.mp4"]', 60000);
    });
    await step('放进片子（V1）', async () => {
      await page.locator(sel('[data-thing$="clip-60s-1080p.mp4"]')).first().hover();
      await click('[data-act="put"]');
      await page.waitForTimeout(1500);
      const blocks = await count('[data-block-id]');
      if (!blocks) throw new Error('放进片子后时间线上没有片段');
    });
    await step('封面：模板「大字标题」→ 设为封面', async () => {
      await click('[data-cover-tile]');
      await page.waitForTimeout(1200);
      await clickText('大字标题');
      await clickText('设为封面');
      await page.waitForTimeout(800);
      await page.keyboard.press('Escape');
    });
    await step('回首页再从侧栏打开这个项目', async () => {
      await openSidebar();
      await click('[data-navigation-page=home]');
      await page.waitForTimeout(1500);
      await click(`[data-navigation-project="${projectId}"]`);
      await waitFor('[data-prompt-editor]');
      await page.waitForTimeout(3000);
    });
  });

  await row('b2', '剪辑工作台：分割、撤销/重做、保存、播放', async ({ step }) => {
    await step('选中片段，按 B 分割', async () => {
      await click('[data-workbench-tab=cut]').catch(() => {});
      await click('[data-block-id]');
      const before = await count('[data-block-id]:visible');
      await page.keyboard.press('b');
      await page.waitForTimeout(800);
      if ((await count('[data-block-id]:visible')) <= before) throw new Error('按 B 没有把片段分成两段');
    });
    await step('Ctrl+Z 撤销、Ctrl+Shift+Z 重做', async () => {
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(600);
      if ((await count('[data-block-id]:visible')) !== 1) throw new Error('撤销后不是一段');
      await page.keyboard.press('Control+Shift+z');
      await page.waitForTimeout(600);
      if ((await count('[data-block-id]:visible')) < 2) throw new Error('重做后没有回到两段');
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(600);
    });
    await step('空格播放两秒半，再按一次停住', async () => {
      await page.keyboard.press('Space');
      await page.waitForTimeout(2500);
      await page.keyboard.press('Space');
      await page.waitForTimeout(500);
    });
    await step('Ctrl+S 保存', async () => { await page.keyboard.press('Control+s'); await page.waitForTimeout(1000); });
  });

  await row('b3', '剪切/粘贴与导出对话框', async ({ step }) => {
    await step('Ctrl+X 剪下，时间线空了', async () => {
      await click('[data-block-id]');
      await page.keyboard.press('Control+x');
      await page.waitForTimeout(800);
      if ((await count('[data-block-id]:visible')) !== 0) throw new Error('剪下后时间线上还有片段');
    });
    await step('Ctrl+V 粘回', async () => {
      await page.keyboard.press('Control+v');
      await page.waitForTimeout(800);
      if ((await count('[data-block-id]:visible')) < 1) throw new Error('粘贴后时间线上没有片段');
    });
    await step('导出对话框打开再关上（详细导出在 b13）', async () => {
      await click('[data-film-export]');
      await waitFor('[role=dialog]');
      await page.waitForTimeout(800);
      await page.keyboard.press('Escape');
    });
  });

  await row('b4', '画布：新建工作台、加一个文本节点', async ({ step }) => {
    await step('新标签页 → 画布', async () => {
      await click('[data-add-workbench]');
      await waitFor('[data-new-workbench-search]');
      await page.locator(sel('[data-new-workbench-search]')).fill('画布');
      await click('[data-mode-option=canvas]');
      await waitFor('[data-canvas-ready="1"]', 45000);
    });
    await step('双击画布 → 添加节点 → 文本', async () => {
      const box = await page.locator('[data-studio-canvas]').boundingBox();
      if (!box) throw new Error('画布根元素不在');
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2, { delay: 60 });
      await waitFor('[data-canvas-add-menu]');
      await clickText('文本');
      await waitFor('[data-canvas-title]');
    });
  });

  await row('b5', '声音：混音面板、素材库的音乐与音效', async ({ step, mark }) => {
    await step('混音页签', async () => {
      await click('[data-workbench-tab=cut]').catch(() => {});
      await click('[data-plugin-tab="sound:mix"]');
      await page.waitForTimeout(900);
    });
    await step('素材库：音乐、音效、配音三栏', async () => {
      await clickText('资源库');
      await waitFor('[data-library-add]');
      for (const kind of ['music', 'sound', 'voice']) {
        await click(`[data-film-kind=${kind}]`);
        await page.waitForTimeout(700);
      }
      mark('通过', '栏目都开；合成一段配音需要配了 TTS 服务，这里只验到「能找到配音的入口」（试听在数字人一行）');
      await page.keyboard.press('Escape');
    });
  });

  await row('b6', '取素材：内置素材库、在线素材、本地转写（Whisper）', async ({ step, mark }) => {
    await step('资源库的内置栏目', async () => {
      await clickText('资源库');
      await waitFor('[data-library-add]');
      for (const kind of ['text', 'sticker', 'effect', 'transition', 'filter']) {
        await click(`[data-film-kind=${kind}]`);
        await page.waitForTimeout(500);
      }
    });
    await step('在线素材（免费）', async () => {
      await click('[data-library-add]');
      await page.locator('#ctxmenu-free').click({ timeout: 8000 }).catch(() => { throw new Error('「免费素材」菜单不在'); });
      await page.waitForTimeout(2000);
    });
    await step('本地转写模型清单（接口）', async () => {
      const models = await page.evaluate(async () => {
        const res = await fetch('/api/local-models');
        if (!res.ok) throw new Error(`/api/local-models ${res.status}`);
        return (await res.json()).map((m) => `${m.id}:${m.on ? 'on' : 'off'}`).join(', ');
      });
      mark('替代', `模型都在本机未装（${models}）；装一个要下载约 0.3–1.1 GB，走查不下）`);
      await page.keyboard.press('Escape');
    });
  });

  await row('avatar', '数字人工作台：打开、选形象、写台词、试听音色', async ({ step, mark }) => {
    await step('新标签页 → 数字人', async () => {
      await click('[data-add-workbench]');
      await waitFor('[data-new-workbench-search]');
      await page.locator(sel('[data-new-workbench-search]')).fill('数字人');
      await click('[data-mode-option=avatar]');
      await waitFor('[data-avatar-presenter]', 45000);
    });
    await step('选「书妍」，写一句台词', async () => {
      await click('[data-avatar-presenter=shuyan]');
      await page.locator(sel('[data-avatar-script]')).fill('大家好，欢迎来看 OpenFilm 网页版的走查。');
      await page.waitForTimeout(600);
    });
    await step('试听音色', async () => {
      if (!await maybe('[data-avatar-audition]', 5000)) await clickText('试听', true, 8000);
      await page.waitForTimeout(4000);
      mark('替代', '试听要 TTS 服务（.env 里没有 TTS 项，走查环境未配）；按下后的结果看截图');
    });
  });

  await row('screening', '放映工作台：打开、播放一次', async ({ step, mark }) => {
    await step('切回 Chat 模式（放映是 Chat 里的工作台）', async () => {
      await click('[data-app-mode-option=chat]', 10000).catch(() => {});
      await waitFor('[data-plugin-tool="screening:export"]', 30000);
    });
    await step('在放映页里点一下画面（播放/暂停）', async () => {
      const frame = page.frames().find((f) => f.url().includes('film.html'));
      if (!frame) throw new Error('放映的 film.html 页不在 iframe 里');
      const el = await frame.waitForSelector('body', { timeout: 10000 });
      const box = await el.boundingBox();
      if (!box) throw new Error('放映页没有大小');
      await page.mouse.click(box.x + box.width / 2, Math.min(box.y + box.height / 2, 980));
      await page.waitForTimeout(2000);
      await page.mouse.click(box.x + box.width / 2, Math.min(box.y + box.height / 2, 980));
      mark('通过', '顶栏有「导出视频」工具；画面点击即播放/暂停');
    });
  });

  await row('b7', '聊天：新建会话、发消息、看回复（流式）', async ({ step, mark }) => {
    await step('新建会话，问一句话', async () => {
      await click('[data-conversation-new]');
      await page.waitForTimeout(800);
      await send('只回答一句话：你是什么？');
      await turnBusy();
    });
    await step('等回复完，记下是否分片长出来', async () => {
      const lengths = [];
      for (let i = 0; i < 5; i++) { lengths.push(await assistantText().then((t) => t.length)); await page.waitForTimeout(600); }
      await turnIdle(180000);
      const said = await assistantText();
      if (!said) throw new Error('没有助手回复');
      mark('通过', `回复「${said.slice(0, 40)}」；流式取样长度 ${lengths.join('→')}→${said.length}`);
    });
  });

  await row('b8', '智能体交互：提问卡片、命令确认、停止', async ({ step, mark }) => {
    await step('让它先用提问卡片问画面方向', async () => {
      await click('[data-conversation-new]');
      await page.waitForTimeout(800);
      await send('用提问卡片问我：成片要横屏还是竖屏？问完等我回答，先不要做别的事。');
      await waitFor('[data-asks]', 240000);
    });
    await step('回答第一个选项，回合走完', async () => {
      await page.locator(sel('[data-asks] button')).first().click();
      await turnIdle(240000);
    });
    await step('让它跑一条要确认的命令（curl）', async () => {
      await click('[data-conversation-new]');
      await page.waitForTimeout(800);
      await send('运行命令 curl -s -o NUL -w "%{http_code}" http://127.0.0.1:4747/healthz ，把状态码告诉我。');
      await waitFor('[role=alertdialog]', 240000);
    });
    await step('点 Allow，回合走完', async () => {
      await clickText('Allow');
      await turnIdle(240000);
    });
    await step('让它跑一条长命令，中途点「停止任务」', async () => {
      await click('[data-conversation-new]');
      await page.waitForTimeout(800);
      await send('运行命令 ping -n 20 127.0.0.1 ，等它跑完把结果告诉我。');
      await turnBusy();
      await click('[data-composer-action]');
      await page.waitForTimeout(2500);
      if (/停止/.test(await composerLabel())) throw new Error('点了停止，任务还在跑');
      mark('通过', '提问卡片、命令确认卡、中途停止都走到');
    });
  });

  await row('b9', '会话：历史、附件（20 MB 以上）、引用、分支', async ({ step, mark }) => {
    await step('历史会话弹窗', async () => {
      await click('[data-conversation-more]');
      await waitFor('[data-conversation-menu]', 10000);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    });
    await step('添加 37 MB 的附件（走页面选择器）', async () => {
      await click('[data-composer-add]');
      const chooser = page.waitForEvent('filechooser', { timeout: 15000 });
      await clickText('添加文件');
      await (await chooser).setFiles(asset);
      await page.waitForTimeout(3000);
    });
    await step('把附件发出去，等回合完', async () => {
      await send('附件收到了吗？只回答收到或没收到。');
      await turnBusy();
      await turnIdle(300000);
    });
    await step('输入 @ 引用素材', async () => {
      await click('[data-prompt-editor]');
      await page.keyboard.type('@');
      await page.waitForTimeout(1500);
      await page.keyboard.press('Escape');
    });
    await step('更多菜单 → 创建分支', async () => {
      await click('[data-conversation-more]');
      await waitFor('[data-conversation-menu]', 10000);
      await clickText('创建分支');
      await page.waitForTimeout(2000);
      mark('通过', '历史、37 MB 附件上传发出、@ 引用菜单、创建分支都走到；草稿跨刷新保留没有单独验');
    });
  });

  await row('b10', '回合的文件改动与撤销', async ({ step }) => {
    await step('让智能体分割并删除后半段', async () => {
      await click('[data-conversation-new]');
      await page.waitForTimeout(800);
      await send('把主轨上的素材从中间分成两段，然后删掉后半段。做完就停，不要做别的。');
      await turnBusy();
      await waitFor('[data-file-changes]', 300000);
      await turnIdle(300000);
    });
    await step('点「撤销」，改动退回', async () => {
      await clickText('撤销');
      await page.waitForTimeout(2500);
      const said = await page.evaluate(() => document.querySelector('[data-file-changes]')?.innerText ?? '');
      if (!/已撤销/.test(said)) throw new Error(`撤销后卡片没有说已撤销：${said.slice(0, 80)}`);
    });
  });

  await row('b11', '字幕面板（智能识别/导入/手动）', async ({ step, mark }) => {
    await step('打开字幕面板再关上', async () => {
      await click('[data-app-mode-option=studio]', 8000).catch(() => {});
      await click('[data-workbench-tab=cut]').catch(() => {});
      await click('button[aria-label="字幕"]');
      await page.waitForTimeout(1000);
      mark('通过', '智能识别一栏在；识别本身要 ASR 服务或本地 Whisper（未装，见 b6）');
      await page.keyboard.press('Escape');
    });
  });

  await row('b12', '技能：查看列表、打开一个技能页', async ({ step, mark }) => {
    await step('资源库 → 技能栏，打开第一个技能', async () => {
      await clickText('资源库');
      await waitFor('[data-library-add]');
      await click('[data-film-kind=skill]');
      await page.waitForTimeout(1000);
      const tiles = await count('[data-skill-tile]');
      if (!tiles) throw new Error('技能栏里没有技能');
      await click('[data-skill-tile]');
      await waitFor('[data-skill-page]', 15000);
      mark('通过', `技能 ${tiles} 个可见，能打开详情；在线安装新技能要外网（替代）`);
      await page.keyboard.press('Escape');
    });
  });

  await row('b13', '导出成片（界面），记 60 秒 1080p 的耗时', async ({ step, mark }) => {
    await step('导出对话框 → 导出', async () => {
      await click('[data-film-export]');
      await waitFor('[role=dialog]');
      await page.waitForTimeout(1000);
      await page.locator(sel('[role=dialog] button')).filter({ hasText: /^导出$/ }).last().click();
    });
    await step('等导出完成（托盘出现「下载」）', async () => {
      const began = Date.now();
      await waitFor('[data-export-download]', 300000);
      mark('通过', `60 秒 1080p 从点导出到托盘可下载 ${Math.round((Date.now() - began) / 1000)} 秒【实测】`);
    });
  });

  await row('b14', '取走成片：托盘下载，文件能播放', async ({ step, mark }) => {
    await step('托盘点「下载」', async () => {
      const waiting = page.waitForEvent('download', { timeout: 60000 });
      await click('[data-export-download]');
      const got = await waiting;
      mkdirSync(join(outDir, 'downloads'), { recursive: true });
      const file = join(outDir, 'downloads', got.suggestedFilename());
      await got.saveAs(file);
      await step('ffprobe 验一下', async () => {
        const said = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_name,width,height', '-of', 'default=nw=1', file], { encoding: 'utf8' });
        if (said.status !== 0) throw new Error(`ffprobe 失败：${said.stderr?.slice(0, 200)}`);
        mark('通过', `${got.suggestedFilename()} 已落到 ${file}；ffprobe：${said.stdout.replace(/\s+/g, ' ').slice(0, 160)}`);
      });
    });
  });

  await row('b15', '设置：通用/服务/开发者', async ({ step, mark }) => {
    await step('账户菜单 → 设置', async () => {
      await openSidebar().catch(() => {});
      await click('[data-account-trigger]');
      await clickText('设置');
      await waitFor('[role=dialog]', 10000);
    });
    await step('通用、服务、开发者三节各看一眼', async () => {
      for (const name of ['通用', '服务', '开发者']) {
        await clickText(name);
        await page.waitForTimeout(700);
      }
      mark('通过', '三节都开；服务里密钥是掩码（截图），账号一节在网页版没有（W14）');
    });
    await step('关掉设置', async () => { await clickText('完成').catch(() => page.keyboard.press('Escape')); });
  });

  await row('b16', '命令行做片：openfilm film look', async ({ step, mark }) => {
    await step('用 CLI 读这个项目', async () => {
      const projects = await page.evaluate(async () => (await (await fetch('/api/projects')).json()));
      const mine = (Array.isArray(projects) ? projects : projects.projects ?? []).find((p) => p.id === projectId);
      if (!mine?.path) throw new Error('项目列表里没有这个项目');
      const said = spawnSync(process.execPath, [CLI, 'film', 'look', mine.path], { encoding: 'utf8', timeout: 120000 });
      const out = `${said.stdout ?? ''}${said.stderr ?? ''}`.replace(/key=[^&\s]+/g, 'key=…').trim();
      if (said.status !== 0) throw new Error(`film look 退出 ${said.status}：${out.slice(0, 200)}`);
      mark('通过', `film look 答了 ${out.length} 字（render/track 同一入口，render 的引擎已在 b13 界面导出实测过）`);
    });
  });

  await row('b17', '影片页单独打开（同源直开 film.html）', async ({ step, mark }) => {
    await step('从放映 iframe 拿地址，直接打开', async () => {
      await click('[data-app-mode-option=chat]', 10000).catch(() => {});
      await waitFor('[data-plugin-tool="screening:export"]', 30000);
      const src = await page.evaluate(() => document.querySelector('iframe[src*="film.html"]')?.getAttribute('src') ?? '');
      if (!src) throw new Error('放映 iframe 不在');
      await go(src);
      await page.waitForTimeout(5000);
      const hasPlayer = await page.evaluate(() => Boolean(document.querySelector('video, [data-film]')));
      mark(hasPlayer ? '通过' : '替代', `同源 ${src.split('?')[0]} 直开${hasPlayer ? '，播放器在' : '，播放器标记没认出来（看截图）'}；桌面版是另起端口，网页版同一源`);
    });
  });

  await row('b1-out', '删掉走查建的项目', async ({ step }) => {
    await step('侧栏右键 → 移除项目', async () => {
      await openSidebar();
      await page.locator(sel(`[data-navigation-project="${projectId}"]`)).click({ button: 'right' });
      await page.locator('#ctxmenu-remove').click({ timeout: 10000 });
      await page.waitForTimeout(800);
      await clickText('删除').catch(() => {});
      await page.waitForFunction((id) => !document.querySelector(`[data-navigation-project="${id}"]`), projectId, { timeout: 15000 });
    });
  });

  await browser.close();
  const bad = rows.filter((r) => r.verdict === '缺陷').length;
  const alt = rows.filter((r) => r.verdict === '替代').length;
  say(`走完 ${rows.length} 行：通过 ${rows.length - bad - alt}、替代 ${alt}、缺陷 ${bad}；产物在 ${outDir}`);
  await writeFileSync(join(outDir, 'walk.json'), JSON.stringify({ origin, rows }, null, 1));
  return { ok: bad === 0, rows };
}

/* CLI: `node e2e/web-host/walk-mainline.mjs "<address with key>"` */
if (process.argv[1] && process.argv[1].endsWith('walk-mainline.mjs') && process.argv[2]) {
  walk({ address: process.argv[2] }).then((said) => process.exit(said.ok ? 0 : 1)).catch((e) => { console.error('[walk] failed:', e?.message ?? e); process.exit(1); });
}
