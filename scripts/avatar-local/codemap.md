# scripts/avatar-local/

## 职责

可选的本地数字人（口型视频）管线，Windows 专用、无密钥、不开网络端口：Kokoro v1.1-zh 在 CPU 上合成中文配音，Ditto v0.4 用 ONNX Runtime 在 NVIDIA GPU 上以人像 + 项目录音驱动口型。桌面编辑器每个请求起一个子进程。

## 设计

- **provider.mjs**：本地 OpenFilm service（id `ditto-local`），从 `OPENFILM_AVATAR_RUNTIME`（默认本目录）定位 Python 环境（`env/Scripts/python.exe`、`tts/env`）、bin/ffmpeg、`render.py`、`tts/speak.py` 及各权重（ditto_cfg、ditto_onnx、kokoro model.onnx），`ready()` 校验齐全才算可用；文案走 `locales/messages.mjs`（en/zh 双语，对应数字人脚本限 1000 字）。
- **render.py**：驱动 Ditto 离线 ONNX 管线；先给 ditto 仓库路径打补丁（`ditto-windows.patch` 的作用点），设置 IMAGEIO_FFMPEG/TQDM/OMP 环境变量，用人像图 + 实际项目录音同时驱动面部动作与最终音轨。
- **tts/speak.py**：sherpa-onnx 跑 Kokoro 多语模型，VOICES 表固定三个角色（shuyan/aheng/xiaolu，speaker id + 原模型名 + 默认语速）；依赖见 `tts/requirements.txt`，词典 `tts/locales/zh-CN/lexicon.txt`。
- **weights.py / weights.json**：从 HuggingFace 拉 pinned 的 Ditto v0.4 checkpoint（含 sha256 校验），转成 ONNX Runtime 可用形态。

## 流程

`register.mjs <运行时绝对路径>`：校验 provider 就绪后，在共享 home（`OPENFILM_SHARED_HOME`/`~/.openfilm`）的 `providers/ditto-local/` 写一个只 re-export 源 provider.mjs 的注册文件，不碰密钥与模型偏好。生成时 provider 调 `tts/speak.py` 出 WAV → `render.py` 用该 WAV + 人像出视频 → 回传校验（音轨/时长）。README 写明运行时准备步骤（venv、bin/ffmpeg 拷贝、pip install）。

## 集成

- 由 avatar 插件经 OpenFilm 的 provider 机制发现与调用（`~/.openfilm/providers/<id>/provider.mjs` 是约定入口）；全部 Python 环境与权重留在应用目录之外（`OPENFILM_AVATAR_RUNTIME` 指向的独立盘目录），应用只持有脚本。
- 无 API key、无网络端口，适合"本地优先"的隐私路径；ffprobe/ffmpeg 由 bin/ 提供，不走系统 PATH。
