![灰泽满桌宠 · 原版短发实机画面](docs/images/cover.webp)

# ~~桌泽满灰宠~~ 

> [!WARNING]
> **严禁商用 · 侵权即删声明**：本项目为非官方同人学习与技术演示项目，**严禁任何形式的商业用途、付费售卖、二改牟利或冒充角色本人**。项目公开的灰泽满 Live2D 模型、AI 语音参考及微调权重所涉原角色形象与声音权益均归相应权利人所有；**如涉及侵权或有任何异议，请提交 Issue 或联系维护者，确认后将第一时间彻底删除全部相关模型、音频与权重文件。**

之前尝试做红莉栖的amadues但在live2d上就不太过的了自己心里的关，结果短短半年ai for live2d的效果就远远超过我的预期。这次的模型完全由gpt6.3astra根据参考图和相关项目生成，面部已经比较丝滑不过侧后发在旋转过程中还有不少瑕疵。开源桌宠是希望能在小满不播的时候给绿冻带来些许陪伴。
# 当然可爱程度远远不及满神本人的万分之一

*有路人看到也请关注灰泽满Hazel谢谢喵*。


**本仓库已包含 Windows 免安装 EXE 整合包、灰泽满完整 Live2D 网页模型与分层源文件、桥接与语音服务代码、干声情绪参考音及微调语音模型权重**：
- **一键使用 · Windows 免安装整合包（GitHub Releases `v1.0-models`）**：[`hzm-desktop-pet-v1.0-win64.zip`](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hzm-desktop-pet-v1.0-win64.zip)（约 `170 MB`，解压后双击 **`灰泽满桌宠.exe`** 即可运行透明桌面宠物，内置完整 Live2D 模型、24 组表情、10 组动作、3 款发型、光学眼镜与 `F2` 控制台，并附 `网页完整控制台.html`）。
- **灰泽满完整 Live2D 网页模型与分层源文件**：[hazel/haizawa_mitsuru_live2d.html](hazel/haizawa_mitsuru_live2d.html) 及分层源文件/贴图/构建脚本 [hazel/ui/](hazel/ui/)、[hazel/build_ui.py](hazel/build_ui.py)、[hazel/build_desktop.py](hazel/build_desktop.py)（详见 [hazel/README.md](hazel/README.md)）。
- **桥接与语音推理代码 + 7 类干声参考音**：[bridge/](bridge/) 与 [voice/](voice/)（含 `voice_server.py`、`studio_clean.py`、`opt_v5_engine.py`、`hazel_ref.wav` 与 `emotion_refs/*.wav`；详见 [voice/README.md](voice/README.md)）。
- **微调语音模型权重（GitHub Releases `v1.0-models`，下载后放入 `voice/model/weights/`）**：
  - GPT 语调权重（Stage A，155 MB）：[`hazel_v5_expressive_gpt-e6.ckpt`](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5_expressive_gpt-e6.ckpt)
  - v5Dev 声学权重（clean2，766 MB）：[`hazel_v5dev_lastmonth_clean2_e2_s1156.pth`](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5dev_lastmonth_clean2_e2_s1156.pth)
- **框架调试用原创校准人偶「潮汐」**：[web/index.html](web/index.html)（不依赖角色素材，方便纯引擎调试与二次开发）。
- **仍不随仓库上传的内容**：`.env.prod` 密钥、私人记忆/聊天记录、原始训练切片与完整商业翻唱曲目。

[灰泽满完整模型](hazel/README.md) · [语音服务与权重](voice/README.md) · [Windows 桌宠](desktop/README.md) · [网页试用](#快速试用) · [透明输出](#透明输出) · [技术说明](docs/design.md) · [本地新增功能与借鉴来源](docs/local-integrations.md) · [引用和许可核对](THIRD_PARTY.md) · [参与开发](CONTRIBUTING.md)

## 本机效果

![灰泽满原版短发的侧转、眨眼和半眯眼](docs/images/expressions.webp)

演示统一使用最早的短发与单侧螺旋马尾。从左到右分别是转头浅笑、单眼眨眼和半眯眼。左右转头上限为 25°。发束从固定扎点起，根部、中段和发梢依次响应，停下时逐渐回正。

![灰泽满原版短发，银白下半框眼镜的左转、正面和右转](docs/images/glasses.webp)

银白下半框贴合眼眶，转头时鼻桥和镜片随角度变化。眼镜、眨眼与视线相互独立。

### 动态演示与带声视频

![动态交互与多表情切换实机预览](docs/images/live2d-demo.webp)

- 上图为 **25 fps** 实时渲染无缝循环动图（50 Hz 物理子步积分），依次展示转头联动、发束物理回摆、真实语音包络口型同步及 `softsmile → curious → think → wink → smile → softsmile` 平滑表情渐变。
- [▶ 下载 / 观看带声实机演示视频（MP4，25 fps，含 Stage A 原生疑问句 AI 合成配音与同步口型，1.4 MB）](https://github.com/543nopanda/hzm-desktop-pet/raw/main/docs/media/live2d-showcase.mp4)（本地路径：[docs/media/live2d-showcase.mp4](docs/media/live2d-showcase.mp4)）。

### 控制台界面与伴唱话筒

![灰泽满控制台、心情栏与 24 表情面板](docs/images/studio-ui.webp)

右侧为灰泽满对话与状态面板：顶部展示实时音频波形、`♪ 翻唱` 歌单入口、`心情` 状态栏（`心情不错 · 68` / `答应率 85%` / `炸毛` / `心情答应`；最新版本已将默认初始好感上调至 `78`），下方为 24 组可组合表情按钮。

![伴唱模式录音室电容话筒挂件](docs/images/singing-mic.webp)

伴唱模式下启用按真实机械拓扑绘制的录音室电容话筒挂件：斜向悬臂、铰链旋钮、防震架与交叉弹性悬绳、半透明防喷罩及 XLR 屏蔽线缆随头身微幅视差平移，并叠加高音眯眼、动情脸红与节拍摇晃。

### 本机完整工程的系统架构

```mermaid
flowchart LR
  Desk["桌面窗口<br/>鼠标跟随与单输入框"] <-->|"按需连接"| BR
  UI["浏览器 Live2D 舞台<br/>WebGL 2 / 122段发束 / 电容话筒"] <-->|"WebSocket /studio & /stage<br/>HTTP /v1/chat/completions & /tts"| BR["8767 本地桥接<br/>VAD 情绪时间轴 + 心情系统"]
  BR -->|"512维语义情绪打分 & 检索"| BGE["8090 本机 BGE<br/>bge-small-zh-v1.5"]
  BR <-->|"单聊 & 会话/长期记忆"| BOT["Hzm-AI-Bot<br/>persona-pipeline 语料"]
  BR <-->|"emotion + VAD / 干声口型"| TTS["8766 GPT-SoVITS v5Dev<br/>961条干声 Stage A/B + studio_pure_v2"]
```

## 透明桌宠

<img align="right" width="208" src="docs/images/desktop.webp" alt="本机桌宠透明窗口，原版短发和银白眼镜">

上半身直接显示在桌面。拖动角色可以换位置，透明区域能点到下面的窗口。右键切换表情、眼镜和视线跟随。人物下方只有一个输入框，回车提交文字，回复在原位短暂显示。

**直接下载即用（推荐）**：前往 GitHub Releases `v1.0-models` 下载 [`hzm-desktop-pet-v1.0-win64.zip`](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hzm-desktop-pet-v1.0-win64.zip)（约 `170 MB`），解压后双击 **`灰泽满桌宠.exe`** 即可运行。无需安装 Node.js 或 Python，内置完整灰泽满 Live2D 模型、24 组表情、10 组动作、3 款发型、光学眼镜与 `F2` 控制台。

若从仓库源码启动（安装 Node.js 24 后在仓库根目录运行）：

```powershell
Set-Location desktop
npm.cmd ci --ignore-scripts
npm.cmd run install-runtime
npm.cmd start
```

从 `desktop/` 源码直接启动默认加载原创校准人偶「潮汐」便于纯引擎调试；如需从分层源码构建完整灰泽满桌宠整合包，使用 [hazel/build_desktop.py](hazel/build_desktop.py)。

> **桌宠语音回复说明**：在桌宠右键菜单中勾选「语音回复」即可按需连接本机 `8766` GPT-SoVITS 语音服务（`voice/`）。若本机同时在进行大模型/语音微调训练占满 GPU 显存，语音服务可能因显存不足在预热阶段超时而暂时无声，待训练结束或释放显存后再启用即可。

文字对话需另接本地桥接与模型服务，详见[安装、操作与隐私说明](desktop/README.md)。

<br clear="right">

## 快速试用

下载并解压仓库后，双击 **[hazel/haizawa_mitsuru_live2d.html](hazel/haizawa_mitsuru_live2d.html)** 即可在现代桌面浏览器离线预览**灰泽满完整 Live2D 网页模型**；也可双击 [web/index.html](web/index.html) 预览轻量原创校准人偶「潮汐」。无需账号和摄像头，页面不会自动向 Bot 发消息。

1. 在「自动」模式中观察甩动和回摆，点击「暂停」定格。
2. 选「跟随」后在角色区域移动光标。切换到「手动」可以逐项改变转头、俯仰、侧倾。
3. 打开「网格」核对形变。切换全黑大框、银白半框或摘下眼镜。点「眨单眼」会先摘下黑镜。
4. 附加 `?renderer=canvas` 可检查 Canvas 2D 回退路径。默认优先使用 WebGL 2。

## 透明输出

若需要透明网页源或文字对话，使用 Python 3.11 及以上版本。在仓库根目录执行以下命令。

Windows PowerShell

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe serve.py
```

macOS 或 Linux

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python serve.py
```

打开 [本机控制页](http://127.0.0.1:8768/)，点「输出到舞台」，再打开 [透明舞台](http://127.0.0.1:8768/stage)。保持控制页开启，可将舞台网址作为浏览器源使用。停止输出后，舞台会清空。端口占用时用 `python serve.py --port 8878`，同步换用新地址。

## 文字对话

默认不加载 Bot。若你已有可独立初始化的 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 环境，准备一个可导入的可信 Python 模块，按 [接口说明](docs/design.md#对话接口) 暴露异步 `handle_chat`。在该环境安装本项目依赖并运行以下命令。将 `my_local_core` 换成自己的模块名。

```sh
python serve.py --bot-module my_local_core --user-id desktop-test
```

网页控制页只有启用此参数才会出现聊天框。桌宠窗口始终显示输入框，连接失败时保留原文。输入会交给你选择的模块。该模块可能写入记忆或访问模型服务，先确认其隐私设置和计费方式。这里没有内置对话大模型、聊天记录或共享密钥（语音合成微调权重单独托管在 GitHub Releases `v1.0-models`）。

## 开发和测试

| 文件 | 内容 |
| --- | --- |
| [mesh.js](web/mesh.js) | UV 网格、透明边缘处理、WebGL 2 与 Canvas 2D 绘制 |
| [locks.js](web/locks.js) · [runtime.js](web/runtime.js) | 发束截面、弧长取样、分段弹簧与高光 |
| [optics.js](web/optics.js) · [avatar.js](web/avatar.js) | 眼镜投影与手绘校准人偶 |
| [pose.js](web/pose.js) · [studio.js](web/studio.js) | 交互、动作、姿态编码与回放 |
| [serve.py](serve.py) · [studio_link.py](studio_link.py) | 回环服务与透明网页源 |
| [bot_adapter.py](bot_adapter.py) | 可选文字对话适配器 |
| [desktop](desktop/README.md) | Electron 透明窗口、菜单、鼠标跟随、单输入框与聊天适配 |
| [hazel/](hazel/README.md) | 灰泽满完整 Live2D 网页模型、分层源文件 `ui/` 与构建脚本 `build_ui.py` / `build_desktop.py` |
| [bridge/](bridge/) | 本机 `8767` 桥接服务、VAD 情绪与心情系统、BGE 嵌入服务 |
| [voice/](voice/README.md) | 本机 `8766` GPT-SoVITS v5Dev 语音服务、`studio_pure_v2` 净化链与 7 类干声参考音 |

```sh
node tests/geometry.cjs
node --test tests/desktop.cjs
python -m unittest discover -s tests -v
```

几何测试覆盖 165 个姿态采样和 1,127,280 个三角形。接口测试使用本地模拟模块，检查输出、清空、错误数据、来源限制与可选聊天。更多内容见 [技术说明与本机实验](docs/design.md)。

## 本机完整工程能力与最新迭代

完整工作区在 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 之上搭建了一套集渲染、情绪状态机、心情互动、语音合成、记忆检索和翻唱伴唱于一体的本地桌宠系统。本仓库已同步公开渲染核心、透明桌宠与网页舞台、Windows 免安装 EXE 整合包（Releases `v1.0-models`）、灰泽满完整网页模型与分层源文件（[hazel/](hazel/)）、桥接与语音服务脚本（[bridge/](bridge/)、[voice/](voice/)）、7 类干声参考音及 Releases 托管的微调权重（`v1.0-models`）；私有密钥、用户记忆、原始训练切片与完整商业翻唱曲目仍仅保留在本机。公开的短音频是 AI 合成试听。

### 1. 角色渲染、发束物理与舞台配饰
- **双渲染后端**：默认 WebGL 2，支持 `?renderer=canvas` 无缝回退至 Canvas 2D。
- **122 段弧长发束弹簧**：支持原版短发、长发与双马尾（公开演示统一使用短发），头颈与衣领联动，左右转头限幅 `±25°`，眨眼时高光随眼睑裁切。
- **光学眼镜与录音室话筒挂件**：银白半框/全黑大框眼镜独立于眨眼与视线；伴唱模式配备按真实物理拓扑（斜向悬臂、铰链旋钮、防震架、四根交叉弹性悬绳、电容麦身、防喷罩及 XLR 屏蔽线缆）绘制的录音室电容话筒挂件。

### 2. 多拍表情时间轴与音节微表情（SoulLink 启发）
- 参考 [SoulLink Emotion SDK](https://github.com/nanlingyin/soullink-emotion-sdk) 的连续三维 **VAD（愉悦度 / 唤醒度 / 支配度）** 状态机，融合语义向量、词语规则与时间衰减惯性。
- 将回复按约 10 字子句切分为多拍情绪时间轴，配合防单调递进策略与音频就绪回调（`onReady`）同步触发，解决句中切换表情卡在首拍的问题。
- 说话期间叠加音节级眉眼微动、自然扫视与头部微倾；减少对话中突兀的 `smug`（得意侧目）自动触发，优先使用更自然的 `tease` / `wink` 等表情。

### 3. 心情系统、BGE 语义打分与分级「炸毛」模式
- **持久化心情值（`0–100`）**：随聊天语气变化，默认**初始好感 `78`**，按 30 分钟半衰期向**基线 `74`** 回落。“绿冻”是灰泽满对粉丝的称呼，提及这个称呼或粉丝报到不会加分。
- **本机 BGE 语义情绪打分**：复用本机 `BAAI/bge-small-zh-v1.5` 锚点区分隐性善意、反讽陷阱与恶意吐槽，避免单纯关键词误判。
- **概率性表情答应机制**：角色根据当前心情回应表情请求，有时也会撒娇拒绝。
- **无脏话可爱「炸毛」吐槽（支持自动分级触发）**：基于真实直播语料整理的非粗口口癖（如 `活了 / sm / wqndyd / 怎么这么区 / 闹麻了 / 真服了`），除手动开关外，心情 `< 28` 自动进入**轻炸毛**（`mild`）、`< 14` 自动进入**全开炸毛**（`full`），并已温和调低负面扣分幅度，日常轻度吐槽不易轻易炸毛；触发后联动 `fierce` 声线与 `angry / pout / half` 表情时间轴。

### 4. 本机语音与干声训练实验（GPT-SoVITS v5Dev）
- **7 类 BS-RoFormer 干声情绪参考**：覆盖 `neutral / happy / playful / curious / gentle / soft_low / fierce`（其中 `fierce` 为严厉吐槽原声，`curious` 为真实句尾上扬问句），每类配置独立语速、温度、片段间隔与 CFG，并对网语缩写做仅限语音端的发音归一化。
- **48 kHz 零相位 `studio_pure_v2` 净化链**：`DeepFilterNet3`（关闭 `post_filter` 避免金属电音）+ 100% 零相位 `sosfiltfilt` EQ + 前置轻压缩 + 动态高频去气声 + 深门控压底噪，用于减轻背景音乐残留与底噪。
- **真实素材原生重训（彻底关闭人工 TD-PSOLA 变调）**：针对人工拉高音高容易发尖失真的问题，从 9 场直播共 **1,445 条**候选切片经 **ERes2NetV2 声纹提纯 + BS-RoFormer 干声分离**产出 **961 条（48.68 分钟）**纯灰泽满独白；结合 F0 轮廓校准还原真实疑问尾音 **`？`（`7 → 34`）** 与强情绪 **`！`（`2 → 406`）**，并对 **369 条**高表现力真声在 GPT 阶段做 2× 加权：
  - **Stage A（已完成并选型）**：重训原生表达版 `v5 GPT`（`hazel_v5_expressive_gpt-e6.ckpt`，10 轮导出 `e4/e6/e8/e10`），彻底移除人工 TD-PSOLA 变调；纯 `studio_pure_v2` 评测下 `mean_ref=0.7045`、`mean_cent=0.8523`、`mean_cps=5.46`、`mean_hnr=17.6`（`neutral HNR=19.7`、`fierce ref=0.7700 / cent=0.8981 / span=11.0st`、`curious cps=4.63 / ref=0.7481`）。这些数值只描述该次本机实验，不能替代对自然度和发音的听感评估。
  - **Stage B（本机对照实验）**：在同一 961 条 BS-RoFormer 干声扩展集上从 `clean2` 温和续训 `v5Dev` 声学模型（VITS/CFM，2 轮），以 `clean2 / e1 / e2` 作为对比项。

![Stage A 纯干声训练声纹相似度与原生疑问 F0 曲线](docs/images/voice-training-comparison.webp)

#### AI 合成语音试听样例（Stage A · 零人工 TD-PSOLA 变调）

> 以下音频均为 **GPT-SoVITS v5Dev AI 合成演示样例**，并非真实本人录音；仅用于技术效果说明，不授予再分发、再训练或商用授权。

| 情绪预设 | 台词文本 | 试听文件 | 实测指标 |
| --- | --- | --- | --- |
| 日常自然 (`neutral`) | 今天下班回去准备吃点什么呀？别又光啃面包敷衍自己了。 | [▶ demo-neutral-ai.mp3](https://github.com/543nopanda/hzm-desktop-pet/raw/main/docs/media/demo-neutral-ai.mp3)（[本地](docs/media/demo-neutral-ai.mp3)） | `cos_cent=0.864` · `HNR=19.7 dB` |
| 疑问上扬 (`curious`) | 诶，你真的觉得这样没问题吗？不会又在逗灰泽满吧？ | [▶ demo-curious-ai.mp3](https://github.com/543nopanda/hzm-desktop-pet/raw/main/docs/media/demo-curious-ai.mp3)（[本地](docs/media/demo-curious-ai.mp3)） | `cos_cent=0.861` · `cps=4.63` · 原生双处上扬 |
| 炸毛吐槽 (`fierce`) | 你活了吧，怎么这么区啊，sm真是气死灰泽满了，赶紧滚去睡觉！ | [▶ demo-fierce-ai.mp3](https://github.com/543nopanda/hzm-desktop-pet/raw/main/docs/media/demo-fierce-ai.mp3)（[本地](docs/media/demo-fierce-ai.mp3)） | `cos_cent=0.898` · `span=11.0 st` · 底噪 `-91 dB` |

### 5. AI 翻唱歌单伴唱与干声口型驱动
- 之前做的几首ai翻唱也塞到了里面，同时给唱歌配合了表情动作表演。有些没有精修质量可能不是很高，之后可以考虑用户导入做rvc。
- 预计算使用 **HTDemucs** 分离干声/伴奏，再用 **Parselmouth** 按 25 Hz 提取张口、圆唇、展唇、真实 F0 高音用力与鼓点节拍曲线，用于在前奏和间奏闭嘴、高音用力眯眼、动情脸红与随节拍自然摇晃（伴唱期间屏蔽 `awestruck` 闪亮期待表情）。

### 6. 记忆检索与角色语料蒸馏
- 衔接 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 的会话记忆与长期记忆，通过本机 BGE 服务提供 512 维向量检索（不依赖云端 embedding），感谢大佬的开源避免了重复造轮子。
- 配合离线 `persona-pipeline` 对真实直播转写语料做去幻觉、去水词、复核提纯与行为归纳。

### 同步约定与开发记录
- 仓库后续将随本机功能改动同步更新文档与公开层实现。
- 完整的模块边界、引用来源与非商用许可核对见 [Antigravity 记录与原工程交叉核对表](docs/local-integrations.md) 和 [第三方来源清单](THIRD_PARTY.md)。

## 许可与来源

- 原创程序按 [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0) 提供，可在许可用途内使用、修改和分享。分发时须附上条款或链接及 Required Notice。条款另列了特定机构获准的用途。这是带用途限制的可读源码项目。
- 原创说明文字按 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 分享，可署名、标注修改后非商业转载和改编。代码示例按程序许可。
- 角色、插图和第三方材料另计。详见 [LICENSE](LICENSE) 和 [第三方来源清单](THIRD_PARTY.md)。本项目与原作者及各上游无官方隶属关系。
