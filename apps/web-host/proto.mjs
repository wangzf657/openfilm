// 阶段 0 的宿主雏形：按桌面端的方式启动 Studio，让外壳页面在普通浏览器里打开（docs/superpowers 阶段 0 任务 3）。
// 外壳页面由 editorDir 指定（桌面端同款：apps/desktop/src/studio-process.mjs:165）；宿主接口在
// plugins/web-host/ 的 server.mjs 里，由 Studio 的插件服务端扩展口挂载，与页面同源。
import { fileURLToPath } from 'node:url';
import { startStudio } from 'openfilm/server';

const studio = await startStudio({
  port: Number(process.env.OPENFILM_STUDIO_PORT ?? 4747),
  advertise: process.env.OPENFILM_ADVERTISE === '1', // 命令行靠它找到正在运行的 Studio；默认不写地址文件
  stays: true,
  indexMedia: true,
  openBrowser: () => {},            // 地址由下面自己打开
  openPath: () => {},               // 浏览器里没有“用系统程序打开”
  editorDir: fileURLToPath(new URL('../desktop/shell/dist/', import.meta.url)),
});
const address = `${studio.origin}/open?key=${studio.key}`;
console.log(`打开：${address}`);
if (process.env.OPENFILM_NO_OPEN !== '1') {
  const { exec } = await import('node:child_process');
  exec(process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open', [address]);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void studio.close());
