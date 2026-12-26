/**
 * What this release brings, said to the person after an update, in every language Studio speaks (a release without them
 * all does not compile), grouped as new, improved and fixed. Only this release's: the dialog tells what the version now
 * running brings, and the changelog on GitHub keeps every release's.
 *
 * Written when a release is made (the release pull request), in place of the release before's: the
 * changesets say everything that changed, for the changelog; these say every change a person would notice, in their
 * words, one line each (at most 24). A version without them fails the tests (whats-new.test.ts), so that pull request
 * cannot be merged until they are written.
 *
 * After an update they appear once (Studio's prefs keep `seenVersion`). A new install shows none: there is nothing it
 * was updated from.
 */
import type { Language } from '@/i18n';

export type NoteKind = 'new' | 'improved' | 'fixed';
export interface ReleaseNote { kind: NoteKind; text: string }
export interface ReleaseNotes { version: string; date: string; notes: Record<Language, ReleaseNote[]> }

export const RELEASE: ReleaseNotes = {
  "version": "0.5.8",
  "date": "2026-12-18",
  "notes": {
    "en": [
      {
        "kind": "new",
        "text": "Stabilize a shaky video clip: turn on Stabilize in the inspector's Properties, with a strength and Auto crop."
      },
      {
        "kind": "new",
        "text": "Fill the bars around a video or picture shown whole with a blurred copy of itself: Blur fill, beside Fit, Fill and Stretch."
      },
      {
        "kind": "new",
        "text": "Mark clips with a color to tell them apart: right-click them and choose Label."
      },
      {
        "kind": "new",
        "text": "Save your face retouching as a preset with a portrait thumbnail, and apply it to other clips in one click from Beauty presets."
      },
      {
        "kind": "new",
        "text": "When you publish a film, pick its cover from a frame of the film with Pick a frame."
      },
      {
        "kind": "new",
        "text": "Pick up a failed export from the export list: Continue export goes on from where it stopped, or choose Export again."
      },
      {
        "kind": "new",
        "text": "New video models through OpenRouter: Meta's Muse Video 2, and Alibaba's HappyWan in place of Wan 3.0 Prime."
      },
      {
        "kind": "new",
        "text": "Your own models running on this computer or your local network (Ollama, LM Studio, vLLM, llama.cpp) no longer need a key."
      },
      {
        "kind": "improved",
        "text": "With snapping on, the split blade snaps to the playhead, clip edges and markers, and cuts exactly there."
      },
      {
        "kind": "improved",
        "text": "An export that hits a crash or runs out of memory carries on from the parts it finished instead of failing."
      },
      {
        "kind": "improved",
        "text": "4K exports with captions over footage are lighter: about 15% less processor time and 30% less memory in our test."
      },
      {
        "kind": "improved",
        "text": "Exports do more on the graphics card: on Apple silicon, titles and captions are drawn over footage with Metal, and on Windows with an NVIDIA card, H.264 exports with color looks or HDR footage can be graded on the GPU."
      },
      {
        "kind": "improved",
        "text": "A video added to a linked folder (a NAS or another disk) shows in the project’s media within seconds."
      },
      {
        "kind": "improved",
        "text": "Films with markers can be published, and their markers go with them. A render larger than 1 GB is shared as a smaller copy made as it publishes."
      },
      {
        "kind": "improved",
        "text": "Editing projects for Premiere Pro and DaVinci Resolve keep more of your footage as the original files, with fades as Opacity keyframes."
      },
      {
        "kind": "improved",
        "text": "On a Mac, HEIC photos show their picture everywhere in OpenFilm and open large from the media pane."
      },
      {
        "kind": "improved",
        "text": "Menus and popovers stay open when a screenshot tool takes the focus, such as WeChat’s, so they can be captured."
      },
      {
        "kind": "improved",
        "text": "A video with several sounds, such as a screen recording, comes onto the timeline as one clip; add its other sounds from the clip’s menu."
      },
      {
        "kind": "fixed",
        "text": "Exports no longer wait for ever while the render is planned when the graphics stop answering."
      },
      {
        "kind": "fixed",
        "text": "Exporting a project into its own folder no longer packs the exports already there, which made each zip twice the last."
      },
      {
        "kind": "fixed",
        "text": "Typing -500 into a number field such as X, Y or an angle gives -500, and dragging or ↑ ↓ from a negative value steps from it."
      },
      {
        "kind": "fixed",
        "text": "A window that shows nothing comes back by itself."
      },
      {
        "kind": "fixed",
        "text": "The Community no longer says its plugins and skills could not be read."
      },
      {
        "kind": "fixed",
        "text": "On a Mac, an export to an exFAT or FAT drive is saved once, not again and again under new numbers."
      }
    ],
    "zh-CN": [
      {
        "kind": "new",
        "text": "视频片段可以做画面稳定：在检查器的「属性」里打开「画面稳定」，可调强度，也可开「自动裁切」。"
      },
      {
        "kind": "new",
        "text": "完整显示的视频或图片，可以用它自己的模糊画面填满两边的空白：在「适应」「填充」「拉伸」旁边选「模糊填充」。"
      },
      {
        "kind": "new",
        "text": "可以给片段加颜色标签来区分：右键选中的片段，选「颜色标签」。"
      },
      {
        "kind": "new",
        "text": "美颜设置可以存成带人像缩略图的预设，在「美颜预设」里一键用到其它片段上。"
      },
      {
        "kind": "new",
        "text": "发布影片时，可以用「从视频选一帧」从影片里挑一帧做封面。"
      },
      {
        "kind": "new",
        "text": "导出失败后，可以在导出列表里接着做：「继续导出」从停下的地方接着导出，或者选「重新导出」。"
      },
      {
        "kind": "new",
        "text": "通过 OpenRouter 新增视频模型：Meta 的 Muse Video 2，以及替换 Wan 3.0 Prime 的阿里 HappyWan。"
      },
      {
        "kind": "new",
        "text": "在本机或局域网里运行的自有模型（Ollama、LM Studio、vLLM、llama.cpp）不再需要填 key。"
      },
      {
        "kind": "improved",
        "text": "开着吸附时，分割刀会吸附到播放头、片段边缘和标记上，切点正好落在吸附的位置。"
      },
      {
        "kind": "improved",
        "text": "导出中途遇到崩溃或内存不足时，会从已完成的部分接着导出，不再直接失败。"
      },
      {
        "kind": "improved",
        "text": "素材上叠字幕的 4K 导出更省资源：实测处理器时间少约 15%，内存少约 30%。"
      },
      {
        "kind": "improved",
        "text": "更多导出工作交给显卡：在 Apple 芯片上用 Metal 把标题和字幕合成到画面上；在有 NVIDIA 显卡的 Windows 上，带调色或 HDR 素材的 H.264 导出也能在显卡上调色。"
      },
      {
        "kind": "improved",
        "text": "链接文件夹（NAS 或其它磁盘）里新加的视频，几秒内就会出现在项目素材里。"
      },
      {
        "kind": "improved",
        "text": "带标记的影片可以发布了，标记会跟着影片一起；超过 1 GB 的成片会在发布时自动压成较小的一份再上传。"
      },
      {
        "kind": "improved",
        "text": "导出给 Premiere Pro 和 DaVinci Resolve 的剪辑工程会保留更多原始素材文件，淡入淡出变成不透明度关键帧。"
      },
      {
        "kind": "improved",
        "text": "在 Mac 上，HEIC 照片在 OpenFilm 里处处都能显示画面，从素材面板打开时显示大图。"
      },
      {
        "kind": "improved",
        "text": "截图工具抢走焦点时（比如微信截图），菜单和弹出框不会关闭，可以截进去。"
      },
      {
        "kind": "improved",
        "text": "带多条声音的视频（比如录屏）拖到时间线上是一个片段，其余声音可以从片段菜单里「添加其余声音」。"
      },
      {
        "kind": "fixed",
        "text": "图形不响应时，导出不会再一直停在准备渲染那一步。"
      },
      {
        "kind": "fixed",
        "text": "把项目导出到它自己的文件夹时，不会再把里面已有的导出打包进去，压缩包不再越导越大。"
      },
      {
        "kind": "fixed",
        "text": "在 X、Y、角度等数字框里输入 -500 就是 -500；从负值拖动或按 ↑ ↓ 也会从这个值正确增减。"
      },
      {
        "kind": "fixed",
        "text": "窗口画面空白时会自己恢复。"
      },
      {
        "kind": "fixed",
        "text": "社区不会再提示插件和技能读取失败。"
      },
      {
        "kind": "fixed",
        "text": "在 Mac 上导出到 exFAT 或 FAT 磁盘只保存一次，不会再反复存成新编号的文件。"
      }
    ],
  },
};

/** -1, 0 or 1 as `a` is older than, the same as or newer than `b` (x.y.z; a pre-release is older than its release). */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const at = v.indexOf('-');
    return { parts: (at < 0 ? v : v.slice(0, at)).split('.').map((n) => Number(n) || 0), pre: at < 0 ? '' : v.slice(at + 1) };
  };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.parts[i] ?? 0) - (y.parts[i] ?? 0);
    if (d) return Math.sign(d);
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return Math.sign(x.pre.localeCompare(y.pre, 'en', { numeric: true }));
}

/** This release's notes when `version` is this release, else null. */
export function releaseNotes(version: string, release: ReleaseNotes = RELEASE): ReleaseNotes | null {
  return compareVersions(release.version, version) === 0 ? release : null;
}

/** Said on the window to show this release's notes again (Settings → About, Developer's preview). */
export const WHATS_NEW_EVENT = 'openfilm:whats-new';
export function showWhatsNew(): void {
  window.dispatchEvent(new CustomEvent(WHATS_NEW_EVENT));
}
