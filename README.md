![灰泽满桌宠 · 原版短发实机画面](docs/images/cover.webp)

# 灰泽满桌宠　~~桌泽满灰宠~~

> [!WARNING]
> **严禁商用 · 侵权即删声明**：本项目为非官方同人学习与技术演示项目，**严禁任何形式的商业用途、付费售卖、二改牟利或冒充角色本人**。项目公开的灰泽满 Live2D 模型、AI 语音参考及微调权重所涉原角色形象与声音权益均归相应权利人所有；**如涉及侵权或有任何异议，请提交 Issue 或联系维护者，确认后将第一时间彻底删除全部相关模型、音频与权重文件。**

之前尝试做红莉栖的amadues但在live2d上就不太过的了自己心里的关，结果短短半年ai for live2d的效果就远远超过我的预期。这次的模型完全由gpt6.3astra根据参考图和相关项目生成，面部已经比较丝滑不过侧后发在旋转过程中还有不少瑕疵。开源桌宠是希望能在小满不播的时候给绿冻带来些许陪伴。
# 当然可爱程度远远不及满神本人的万分之一

*有路人看到也请关注灰泽满Hazel谢谢喵*。

查看完整更新记录请见 [CHANGELOG.md](./CHANGELOG.md) 或 [Releases](https://github.com/543nopanda/hzm-desktop-pet/releases)。

**第一次来，想先把小满放在桌面上？** Windows 用下方轻量包，全部提取后双击 `灰泽满桌宠.exe`。Mac 先看[芯片和下载步骤](#mac-试用版)，再打开 `灰泽满桌宠.app`。等她出现在右下角，双击人物，去「动作」里点一次「娘摇」。到这一步不用装 Python，也不用填 API Key。

[透明桌宠](#透明桌宠) · [Mac 试用版](#mac-试用版) · [网页试用](#快速试用) · [透明输出](#透明输出) · [文字对话](#文字对话) · [语音回复](#语音回复) · [翻唱与口型](docs/music.md) · [常见问题](#常见问题) · [开发和测试](#开发和测试)

**Windows 正式版为 [v1.3.0](https://github.com/543nopanda/hzm-desktop-pet/releases/tag/v1.3.0)，Mac 试用版为 v1.4.0-beta.1。** 按系统选择一份下载即可。仓库另提供灰泽满完整网页模型与分层源文件、对话和记忆组件、干声情绪参考音及微调语音权重。

| 下载 | 适合谁 | 解压后有什么 |
| --- | --- | --- |
| [Windows 轻量包 · 213 MB](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.3.0/hzm-desktop-pet-v1.3.0-lite-win64.zip) | 想先玩桌宠、看动作或接入文字聊天 | EXE、网页、源码、Bot 人格与检索索引、语音安装器。以后装语音时自动补齐两份微调权重 |
| [Windows 完整包 · 1.13 GB](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.3.0/hzm-desktop-pet-v1.3.0-win64.zip) | 确定要用训练好的声音 | 轻量包全部内容，另附 GPT 和 SoVITS 微调权重。首次使用语音仍需安装依赖、下载第三方底模 |
| [Mac 试用包 · GitHub Actions](https://github.com/543nopanda/hzm-desktop-pet/actions?query=branch%3Afeat%2Fmacos-desktop) | Apple 芯片选 `arm64`，Intel 选 `x64` | 桌宠应用、离线网页、可选文字对话与歌单脚本。仅临时签名，未经 Apple 公证。下载需登录 GitHub |
| [源码 · main](https://github.com/543nopanda/hzm-desktop-pet/archive/refs/heads/main.zip) / [Mac 分支](https://github.com/543nopanda/hzm-desktop-pet/archive/refs/heads/feat/macos-desktop.zip) | 看网页、改模型或自己构建 | 源码 ZIP 不带桌宠程序。解压后先进入含 `README.md` 的目录 |

<details>
<summary>展开查看模型、语音权重和各部分源码</summary>

- **灰泽满完整 Live2D 网页模型与分层源文件**见 [单文件网页](hazel/haizawa_mitsuru_live2d.html)、[分层贴图和渲染代码](hazel/ui/)、[网页构建](hazel/build_ui.py) 和 [桌宠构建](hazel/build_desktop.py)。网页由本项目渲染，不能作为原生 `.moc3` 导入 VTube Studio。
- **对话、记忆与检索**见 [Hzm-AI-Bot 来源及本项目改动](vendor/Hzm-AI-Bot/UPSTREAM.md)、[配置工具](assistant_setup.py) 与 [本地桥接](bridge/)。已附人格和检索数据，聊天模型由使用者选择。
- **语音推理和 7 类干声参考音**见 [voice/](voice/README.md)、[推理参数](voice/model/sovits_info.json) 和 [情绪映射](voice/model/emotion_refs.json)。
- **单独补下载**时，下面两个文件仍取自 [v1.0-models](https://github.com/543nopanda/hzm-desktop-pet/releases/tag/v1.0-models)。放进 `voice/model/weights/` 并保留原文件名。已有 v1.1.1、v1.2.0 或 v1.3.0 完整包可跳过这一步。
  - GPT 语调权重（Stage A，155 MB）[hazel_v5_expressive_gpt-e6.ckpt](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5_expressive_gpt-e6.ckpt)
  - v5Dev 声学权重（clean2，766 MB）[hazel_v5dev_lastmonth_clean2_e2_s1156.pth](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5dev_lastmonth_clean2_e2_s1156.pth)
- **框架调试用原创校准人偶「潮汐」**位于 [web/index.html](web/index.html) 和 [desktop/](desktop/README.md)，可单独做引擎实验。
- 公开包不含私人记忆、聊天记录、密钥、原始训练切片和完整翻唱。试听区的短音频是 AI 合成样例。

</details>

[灰泽满完整模型](hazel/README.md) · [语音服务与权重](voice/README.md) · [技术说明](docs/design.md) · [本地新增功能与借鉴来源](docs/local-integrations.md) · [引用和许可核对](THIRD_PARTY.md) · [参与开发](CONTRIBUTING.md)

## 本机效果

![灰泽满原版短发的侧转、眨眼和半眯眼](docs/images/expressions.webp)

演示统一使用最早的短发与单侧螺旋马尾。从左到右分别是转头浅笑、单眼眨眼和半眯眼。左右转头上限为 25°。发束从固定扎点起，根部、中段和发梢依次响应，停下时逐渐回正。目前有的其他两种发型还比较粗糙仅修过一两轮，后续会考虑优化。

![灰泽满原版短发，银白下半框眼镜的左转、正面和右转](docs/images/glasses.webp)

银白下半框贴合眼眶，转头时鼻桥和镜片随角度变化。眼镜、眨眼与视线相互独立。想看同款效果，在桌宠按 `F2`，打开「装扮」，选「原版短发」和「银白半框」，再把鼠标从屏幕左侧缓慢移到右侧。

### 动态演示与带声视频

![动态交互与多表情切换实机预览](docs/images/live2d-demo.webp)

- 上图为 **25 fps** 实时渲染无缝循环动图（50 Hz 物理子步积分），依次展示转头联动、发束物理回摆、真实语音包络口型同步及 `softsmile → curious → think → wink → smile → softsmile` 平滑表情渐变。
- [▶ 下载 / 观看带声实机演示视频（MP4，25 fps，含 Stage A 原生疑问句 AI 合成配音与同步口型，1.4 MB）](https://github.com/543nopanda/hzm-desktop-pet/raw/main/docs/media/live2d-showcase.mp4)（本地路径：[docs/media/live2d-showcase.mp4](docs/media/live2d-showcase.mp4)）。

动图本身没有声音。想听配音可以直接播放上面的 MP4，或下载到本地打开。试听和观看演示都不用配置语音服务。

### 控制台界面与伴唱话筒

![灰泽满控制台、心情栏与 24 表情面板](docs/images/studio-ui.webp)

这张图是**网页控制台**。右侧能看音频波形、翻唱歌单、心情和表情面板。截图来自早期版本，图里的 68 分和 85% 是当时的状态。现在新用户从 78 分开始，连接服务后显示当前值。桌宠按 `F2` 打开的是精简控制台，包括表情、动作、装扮、唱歌和桌面设置。

![伴唱模式录音室电容话筒挂件](docs/images/singing-mic.webp)

打开「♪ 翻唱」，点「＋ 导入」选一首本地歌曲，勾选「演唱话筒」就能看到图中的挂件。斜向悬臂、铰链、防震架、弹性悬绳、防喷罩和 XLR 线缆会随头身动作轻微移动。还可以单独开关「伴唱切换表情」。

### 本机完整工程的系统架构

```mermaid
flowchart LR
  Desk["桌宠 .exe / .app<br/>鼠标跟随、快捷输入与聊天窗口"] <--> BR["8767 本地桥接<br/>心情与表情时间轴"]
  UI["网页控制台"] <-->|"聊天和语音"| BR
  UI -->|"数字姿态"| Link["本机 WebSocket"]
  Link --> Stage["透明舞台 /stage"]
  BR <--> BOT["Hzm-AI-Bot<br/>人格和个人记忆"]
  BOT <--> LLM["你选择的对话模型"]
  BOT --> BGE["8090 本机 BGE<br/>512 维检索"]
  BR --> BGE
  BR <-->|"文字与音频"| TTS["8766 GPT-SoVITS v5Dev"]
```

只切表情和动作时，桌宠可以独立运行。聊一句话时，Bot 会查找相关语料和记忆，把上下文交给你选择的模型。开启语音回复后，本地语音服务再把回复合成为音频，角色跟着音频做口型。

## 透明桌宠

<img align="right" width="208" src="docs/images/desktop.webp" alt="本机桌宠透明窗口，原版短发和银白眼镜">

上半身直接显示在桌面。拖动角色可以换位置，透明区域能点到下面的窗口。右键切换表情、眼镜和视线跟随。人物下方有一个快捷输入框，回车提交文字，回复在原位短暂显示。点输入框左侧的气泡可打开聊天窗口。

**第一次启动 · Windows 64 位**

1. 在 [Releases](https://github.com/543nopanda/hzm-desktop-pet/releases/tag/v1.3.0) 里选一个 `win64.zip`，解压到可写目录，例如 `D:\Hazel`。不要在压缩包里直接运行，也不要只把 EXE 拖出来。想放到桌面上，可以给 EXE 建一个快捷方式。
2. 双击 `灰泽满桌宠.exe`。看见人物和下方的单行输入框，就可以拖动她、换装和试动作。仅使用这些功能无需安装 Python 或 Node.js。
3. 双击人物，或单击人物后按 **F2** 调出控制台。按 **Esc** 收起，桌宠会继续留在屏幕上。要完全退出，右键人物，选择菜单最下方的退出项。

<br clear="right">

### Mac 试用版

1. 在苹果菜单的「关于本机」查看芯片。M 系列选 **arm64**，Intel 选 **x64**。桌宠要求 macOS 13 或更新系统。Apple 芯片上的可选文字对话环境建议用 macOS 14 或更新系统。
2. 登录 GitHub，打开[试用分支的运行记录](https://github.com/543nopanda/hzm-desktop-pet/actions?query=branch%3Afeat%2Fmacos-desktop)，选择最近一次带绿色对勾的 **macOS desktop**，在页面底部 **Artifacts** 下载文件名以 `macos-arm64.zip` 或 `macos-x64.zip` 结尾的包。构建产物保留 30 天，页面摘要列出了 SHA-256。
3. 完整解压，把 **灰泽满桌宠.app** 拖进「应用程序」后双击。包内使用临时签名，尚无 Apple 开发者签名或公证。请核对来源和摘要，遇到系统拦截时按 [Apple 的官方说明](https://support.apple.com/zh-cn/102445)判断。无法确认来源或提示已损坏时请停止打开。
4. 双击人物或按 **⌘ + 逗号** 打开控制台。按住人物拖动位置，双指点按打开右键菜单。应用处于前台时，在菜单栏「桌宠」里用 **⌘1** 打开聊天记录、**⌘2** 唱歌、**⌘3** 切换视线追踪，按 **⌘Q** 退出。

下方表格里的 F2 操作也可以从控制台进入。Mac 上用 ⌘ 滚动缩放，聚焦人物后按 ⌘0 恢复大小。想用文字对话或网页歌单，请保留整个解压目录，按 [Mac 使用说明](macos/README.md) 操作。升级前先退出程序并停止服务，备份 `~/Library/Application Support/HzmDesktopPet/`。Mac 包不含 Windows 的 NVIDIA 语音安装器和语音模型。

### 常用操作

| 想做什么 | 在哪里操作 |
| --- | --- |
| 换个表情 | 右键「切换表情」或「更多表情」，也可以在 F2 的「表情」页查看全部 25 个选项，含自然状态和「眼巴巴」 |
| 让小满摇一摇 | 「动作」里选一组演出，可暂停、继续、循环或调速。「停止」会恢复自然状态 |
| 换发型和眼镜 | 右键选「发型」，或在「装扮」里选原版短发、缎带长发或樱桃双马尾，再试银白半框、全黑墨镜或星星发夹 |
| 试戴帽子 | 在「装扮 → 帽子」或右键「帽子」里选夜蓝贝雷帽或浣熊贝雷帽。选「不戴帽」即可摘下。戴帽会收起猫耳，打开猫耳会摘帽 |
| 换奶油白裙 | 按 F2 进入「装扮 → 服装」，或右键人物选「服装」。穿白裙时可选「裙摆」和「全身」取景。切回原版制服会自动退出这两种取景 |
| 让小满唱歌 | 右键选「唱歌」，或按 F2 选「唱歌 → ＋ 导入」。也可输入 `/唱歌` 或 `/点歌`。支持多选、搜歌和连续播放，收起控制台后继续唱。导入歌曲后自动检测歌声，间奏时保留身体律动。见[本地歌单](docs/music.md) |
| 翻看聊天记录 | 点桌宠输入框左侧的气泡，或右键人物选「聊天记录」。桌宠窗口获得焦点时也可按 F4。点右侧绿冻即可换头像 |
| 关掉鼠标跟随 | 聚焦桌宠后按 **F3**，或点控制台右上角「视线追踪」。关掉后仍可呼吸、眨眼和播放动作 |
| 调整大小 | 按 F2，进入「桌面 → 微调大小」，拖动滑块选择 60% 到 200%，松开生效。人物上用 Ctrl + 滚轮每次调 5 个百分点，也可用右键「大小」。窗口获得焦点后按 Ctrl + 0 恢复 100%。会记住上次设置，实际大小受屏幕可用空间限制 |
| 调整位置与流畅度 | 「桌面」里可更改大小、保持置顶、移回右下角。卡顿时先选「轻量」，想看发丝细节再换「高清」 |
| 试一下她会不会笑 | 在输入框输入 `/笑` 按回车，立刻切换。输入 `/恢复` 回正。想让她自己决定，先[接入对话](#文字对话)，再输入“小满，笑一个” |

**桌宠语音回复** 需要本机对话与语音服务都已启动。服务就绪后，在人物右键菜单勾选「语音回复」。第一次合成需要预热，显存紧张时可先关掉正在占用 GPU 的训练任务。具体步骤见[语音回复](#语音回复)。

<details>
<summary>开发者选项 · 从分层源码启动灰泽满桌宠</summary>

Mac 见 [macOS 构建](hazel/README.md#macos-构建)。Windows 准备 Python 3.11 和 Node.js 24。在含 `README.md` 的仓库根目录打开 PowerShell，按顺序执行。

```powershell
py -3.11 hazel/build_ui.py
py -3.11 hazel/build_desktop.py
npm.cmd --prefix hazel/desktop ci
npm.cmd --prefix hazel/desktop run install-runtime
npm.cmd --prefix hazel/desktop start
```

前两条命令分别重建完整网页和桌宠使用的 `portrait.html`、`portrait.js`。直接进入根目录的 `desktop/` 会启动校准人偶「潮汐」。自己打包 EXE 的步骤见 [Windows 构建](hazel/README.md#windows-构建)。

</details>

## 快速试用

按[构建说明](hazel/README.md#试戴帽子)生成离线试戴页。打开后默认是原版短发和浣熊贝雷帽。点「暂停」再换帽或发型，可以比较同一角度的帽沿、刘海和发饰。通常的网页和桌宠首次启动仍然不戴帽。

在解压后的文件夹里双击 [hazel/haizawa_mitsuru_live2d.html](hazel/haizawa_mitsuru_live2d.html)。GitHub 上点击这个链接会进入文件页，完整下载并解压以后再用浏览器打开。网页可以离线预览，不需要摄像头。

1. **先看转头**　 选「半身」或「直播近景」，点「立体转头」。比较「±20° 小幅」和「±25° 标准」时，留意靠脸的短发、发尾回摆和眼睛的位置。点「回正复位」回到正面。
2. **再试一个动作**　 点「娘摇」或「动作展示」。要看换向瞬间，播放时点「暂停」，用「下一帧」逐帧看，也可以切到 0.5×。结束后可在「演出」里换发型和眼镜。
3. **想自己控制角度**　 在「参数」的「头部与身体」里点九宫格，试试左上、右下和回正。打开「变形网格」看整体形变，想检查单个部位可以查看「球面网格」「只看后脑」或「刘海网格」。
4. **只看效果**　 选择背景，打开「纯净预览」。想检查另一种渲染方式，在页面地址末尾加上 `?renderer=canvas` 并回车，去掉参数后刷新恢复默认模式。

需要联动聊天、个人记忆和透明舞台时，按下文启动服务，再从 [本机控制页](http://127.0.0.1:8767/) 打开。直接双击 HTML 时「开启输出」会置灰。

## 透明输出

**把灰泽满放进 OBS 或网页挂件**

1. 首次按[文字对话](#文字对话)完成环境配置，运行 Windows 的 `02-Chat.cmd` 或 Mac 的 `macos/02-Chat.command`，保留终端窗口。浏览器打开 [http://127.0.0.1:8767/](http://127.0.0.1:8767/)。
2. 在网页「演出」页向下找到「透明画面」，点 **开启输出**，再点「预览」检查人物是否出现。控制页出现“等待网页挂件”时，说明还没有接收端连接。
3. 点「复制地址」。在 OBS 新增「浏览器」来源，粘贴 [http://127.0.0.1:8767/stage](http://127.0.0.1:8767/stage)，宽高可先填 **1080 × 1200**。在 VTube Studio 中也可以将同一地址作为 Web Item 使用。
4. 保持控制页开启。在控制页点「娘摇」，确认输出画面跟着动。用完点「关闭输出」。如果提示“其他页面正在输出”，先去另一个控制页关闭输出。

`/stage` 显示网页控制台驱动的角色，不跟随桌宠窗口的状态。这里传递的是角色姿态，项目没有摄像头面捕入口。

<details>
<summary>开发者选项 · 单独运行「潮汐」校准舞台（8768）</summary>

以下命令为调试 [web/](web/) 使用，在仓库根目录执行。只用灰泽满可以跳过。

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

</details>

## 文字对话

已整合 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 的人格、对话核心和记忆模块，无需单独部署 QQ 机器人。你需要准备一个可用的对话模型，可以选云端接口，也可以用已运行的本机模型。**下载的两份声音权重只负责说话，生成文字需要单独配置。**

### 第一次配置

1. Windows 安装带 Python Launcher 的 [Python 3.11 x64](https://www.python.org/downloads/windows/)，在 PowerShell 输入 `py -3.11 --version`。Mac 安装 [Python 3.11](https://www.python.org/downloads/macos/)，在终端输入 `python3.11 --version`。显示 `Python 3.11.x` 就能继续。
2. Windows 双击解压目录里的 **`01-Setup.cmd`**，Mac 双击 **`macos/01-Setup.command`**。等它创建 `local/bot-env` 并装好依赖，再按提示填下面三项。首次需要联网，输入密钥时窗口不会显示字符。

| 提示 | 填什么 | 容易填错的地方 |
| --- | --- | --- |
| Base URL | 提供商给出的 OpenAI 兼容基础地址，或填 `gemini` 使用 Google 原生服务 | 地址通常以 `/v1` 结尾，不要再拼 `/chat/completions`。本机示例为 `http://127.0.0.1:1234/v1`，端口以自己的服务为准 |
| 模型 ID | 服务提供的准确模型名 | 本机需先加载模型，并确保服务支持查询 `/v1/models`。这里不填声音权重的文件名 |
| API Key | 上面所选服务签发的密钥 | 本机未启用鉴权时可留空。密钥保存在 `local/settings.json`，请勿截图或把文件发给别人 |

3. Windows 双击 **`02-Chat.cmd`**，Mac 双击 **`macos/02-Chat.command`**，保持终端窗口开启。首次会下载本机 BGE 检索模型，已经附带配套索引，无需再申请额外的向量接口。
4. 打开 [对话状态](http://127.0.0.1:8767/health)。若连接异常，可在[详细状态](http://127.0.0.1:8767/v1/health)查看 `error`。看到 `"chat_ready": true` 后，在桌宠下方输入框或 [网页控制台](http://127.0.0.1:8767/) 的「对话」里发一句“今天过得怎么样？”。收到正常回复，才能确认云端密钥、模型权限和额度也可用。
5. 再试试“小满，笑一个”。这是聊天里的请求，她有可能拒绝。想直接看笑容，就在桌宠输入 `/笑` 或用 F2 选择表情。`/微笑`、`/眨眼` 和 `/恢复` 也能离线使用。

### 聊天记录与头像

启动对应系统的 02 对话脚本，在桌宠点输入框左侧的气泡，或在网页选择「对话 → 聊天记录」。也可直接打开[本机聊天页](http://127.0.0.1:8767/#chat)。灰泽满在左侧，右侧默认是头顶樱桃和奶油、会轻轻摇晃的绿冻。点绿冻或输入栏里的头像，可选 JPG、PNG、WebP 图片，拖动和缩放后保存。右上角「…」可以恢复绿冻。

- **查看和搜索**　向上翻看更早的消息，点放大镜或按 `Ctrl+F`（Mac 用 `⌘F`）搜索。按回车发送，`Shift+Enter` 换行。点输入框上方的笑脸可在光标处插入表情，第一排第四个是 😅「流汗黄豆」。桌宠和本机网页共用聊天记录及头像。已经使用过新版服务后，即使关闭 02，桌宠仍可只读查看该目录的记录。
- **关闭网页再打开**　不用开启日志。网页自动用 `localStorage` 保存最近最多 200 轮对话、草稿和头像。重新打开同一浏览器里的同一地址或同一文件即可恢复。双击打开的 HTML 只显示该文件的浏览器记录。无痕窗口关闭、清理网站数据或浏览器禁用存储时，浏览器副本可能丢失。已被旧版覆盖的对话无法补回。
- **清空记录**　右上角「… → 清空聊天记录」需要确认。在本机聊天页或桌宠中清空会同步移除共享记录。单独文件页只能清空该浏览器副本。更换电脑前请关闭服务，备份下方的记忆目录。新记录保存在其中的 `chat_history.sqlite3`，首次会接回旧目录仍保留的完整问答。翻阅记录不会重新发给模型，清空记录也不会删除单独保存的偏好和短期上下文。

### 以后怎么开

- **只想让她陪在桌面上**，直接双击桌宠应用。
- **想聊天**，启动对应系统的 02 对话脚本和桌宠。也可以只开 02 和网页控制台。
- **Windows 想听语音**，按下节安装一次，以后再开 `03-Voice.cmd`。关闭桌宠后若要停止后台服务，在对应窗口按 `Ctrl+C`。
- **想换模型**，停止旧服务，重跑 01 再开 02。默认主回复和辅助任务共用同一模型，使用同一服务的不同模型时，可在配置文件里另填 `reply_model` 和 `aux_model`。

**记忆与隐私**　Windows 的数据目录是解压目录，Mac 的数据目录为 `~/Library/Application Support/HzmDesktopPet/`。下列路径相对于数据目录。`local/settings.json` 以明文保存接口密钥，请勿分享。首次使用会建立你自己的记忆。使用云端接口时，消息、相关记忆和人格上下文会交给你选的服务商，可能产生费用。迁移前关闭服务，按需备份 `vendor/Hzm-AI-Bot/user_memory/` 和 `bridge/mood_state.json`。换电脑后重新配置密钥。请勿分享已经使用过的整个文件夹。

<details>
<summary>开发者选项 · 为「潮汐」校准示例接入自定义聊天模块</summary>

根目录 `serve.py` 使用另一套 [对话接口](docs/design.md#对话接口)。在准备好依赖的环境里，将 `my_local_core` 换成提供异步 `handle_chat` 的可信模块名。

```sh
python serve.py --bot-module my_local_core --user-id desktop-test
```

该参数只影响 8768 的校准示例。灰泽满桌宠走上面的 02 启动流程。

</details>

### 语音回复

以下安装步骤适用于 Windows。Mac 可连接自行准备的兼容本机语音服务（8766），无需语音也可使用文字聊天、动作和本地歌曲播放。

1. 先让文字对话跑通。当前安装脚本面向 Windows、Python 3.11 x64 和支持 CUDA 12.8 的 NVIDIA 驱动。准备好 FFmpeg，在终端用 `ffmpeg -version` 检查它能否被找到。
2. **首次**双击 `00-Voice-Setup.cmd`。它会建立独立的 `local/voice-env`，安装 PyTorch、GPT-SoVITS 及依赖，下载底模并检查两份微调权重。等两个文件都显示 `SHA256 OK`。若已经下载完整包，脚本会复用已有的微调权重。
3. **日常**保留 `02-Chat.cmd` 运行，再双击 `03-Voice.cmd`。等 [语音状态](http://127.0.0.1:8766/health) 显示 `"ok": true`，在桌宠右键勾选「语音回复」，或到网页「对话」里检测语音。
4. 发一句“今天心情怎么样？”，听回复并观察口型。想先听声音再决定要不要装，可以直接试听 [日常](docs/media/demo-neutral-ai.mp3)、[疑问](docs/media/demo-curious-ai.mp3) 和 [炸毛](docs/media/demo-fierce-ai.mp3)。

已有 GPT-SoVITS 环境、需要指定 Python 路径或手动校验权重时，见 [语音安装与文件来源](voice/README.md)。请把语音和对话环境分开，避免 NumPy 等依赖版本互相影响。

### 常见问题

| 现象 | 按顺序检查 |
| --- | --- |
| 找不到 EXE，或看见的是「潮汐」 | 从发布页选 `win64.zip` 并完整解压。灰泽满的网页在 `hazel/`，桌宠源码在 `hazel/desktop/` |
| 没有 01、02 等脚本 | Mac 在解压目录的 `macos/` 中找 `.command` 文件。Windows 在解压目录找 `.cmd`，若是旧版 v1.0，请备份记忆再换新版 |
| 双击脚本提示找不到 `py` | 检查 Python Launcher 和 3.11 是否已安装，重新打开终端运行 `py -3.11 --version` |
| 下载依赖时报 TLS 或连接中断 | 确认可以访问 PyPI 和模型下载源，重试对应安装脚本。请保留证书校验 |
| 文字一直没回复 | 先看 [8090 检索](http://127.0.0.1:8090/health)，再看 [8767 对话](http://127.0.0.1:8767/v1/health) 中的 `error`。401 常见于密钥有误，404 先查接口地址和模型名 |
| 有文字，没声音 | 查看 [8766 语音](http://127.0.0.1:8766/health)，确认预热完成、语音回复已开启。显存不足时先释放显存，再重启 03 |
| 提示 8767 已占用 | 02 对话和 04 歌单脚本共用此端口，二选一。02 已带歌单功能 |
| 输出画面空白 | 使用 8767 的控制页点「开启输出」，保持页面打开。先用「预览」确认画面，再核对浏览器源地址末尾有 `/stage` |

## 开发和测试

| 文件 | 内容 |
| --- | --- |
| [mesh.js](web/mesh.js) | UV 网格、透明边缘处理、WebGL 2 与 Canvas 2D 绘制 |
| [locks.js](web/locks.js) · [runtime.js](web/runtime.js) | 发束截面、弧长取样、分段弹簧与高光 |
| [optics.js](web/optics.js) · [avatar.js](web/avatar.js) | 眼镜投影与手绘校准人偶 |
| [pose.js](web/pose.js) · [studio.js](web/studio.js) | 交互、动作、姿态编码与回放 |
| [serve.py](serve.py) · [studio_link.py](studio_link.py) | 回环服务与透明网页源 |
| [bot_adapter.py](bot_adapter.py) | 可选文字对话适配器 |
| [desktop](desktop/README.md) | 「潮汐」校准示例，使用 8768 |
| [hazel/desktop/](hazel/desktop/) | 灰泽满 Electron 桌宠、单行输入、快捷指令、F2 控制台、聊天窗口与本地歌单 |
| [assistant_setup.py](assistant_setup.py) · [package_windows.py](package_windows.py) | 配置聊天、启动检索或歌单、校验权重与制作 Windows 包 |
| [Mac 使用说明](macos/README.md) · [package_macos.py](package_macos.py) · [Mac 检查](.github/workflows/macos.yml) | 在 Apple 芯片与 Intel Mac 上分别构建和验证试用包 |
| [Hzm-AI-Bot](vendor/Hzm-AI-Bot/UPSTREAM.md) | 对话核心、人格、语料和本地向量索引的版本及改动记录 |
| [hazel/](hazel/README.md) | 灰泽满完整 Live2D 网页模型、分层源文件 `ui/` 与构建脚本 `build_ui.py` / `build_desktop.py` |
| [bridge/](bridge/) | 本机 `8767` 桥接服务、VAD 情绪与心情系统、BGE 嵌入服务 |
| [voice/](voice/README.md) | 本机 `8766` GPT-SoVITS v5Dev 语音服务、`studio_pure_v2` 净化链与 7 类干声参考音 |

修改 `hazel/ui/` 后先按[构建指南](hazel/README.md)重新生成网页和桌宠资源。下面的检查在仓库根目录运行，Python 测试需要安装仓库根目录 `requirements.txt` 中的依赖，或直接使用 01 创建的对话环境。

```sh
python hazel/build_ui.py --check
python hazel/build_desktop.py
python hazel/build_desktop.py --check
node tests/geometry.cjs
node tests/hat-geometry.cjs
node tests/cream-geometry.cjs
node --test tests/desktop.cjs tests/window-layout.cjs tests/studio-history.cjs tests/chat-history.cjs tests/music-library.cjs tests/singer.cjs
python -m unittest discover -s tests -v
```

`tests/geometry.cjs` 针对校准示例，覆盖 165 个姿态采样和 1,127,280 个三角形。接口测试使用本地模拟模块，检查输出、清空、错误数据、来源限制与可选聊天。灰泽满的心情回归测试见 [test_fan_mood.py](tests/test_fan_mood.py)。改动后可断开对话服务试 `/笑`，再复测低心情聊天拒绝与手动选择，避免两条路径混用。更多内容见 [技术说明与本机实验](docs/design.md)。

## 本机完整工程能力与最新迭代

完整工作区在 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 之上搭建了渲染、情绪状态、心情互动、语音合成、记忆检索和翻唱伴唱功能。下面保留本机制作和训练记录。公开的 [v1.3.0](https://github.com/543nopanda/hzm-desktop-pet/releases/tag/v1.3.0) 提供桌宠、网页和推理工具，训练切片、私人聊天和完整翻唱仅留在本机。

### 1. 角色渲染、发束物理与舞台配饰

- **双渲染后端** 默认优先使用 WebGL 2，也可以用 `?renderer=canvas` 检查 Canvas 2D 路径。
- **发束物理** 支持原版短发、缎带长发和樱桃双马尾。头颈与衣领联动，左右转头最大 `±25°`，眨眼时高光随眼睑裁切。想看后脑与外侧发根怎么一起转动，可以在网页里打开「只看后脑」，再用「试转刘海」对比前后发的运动。技术说明里的 122 段弧长发束是「潮汐」的校准示例。
- **光学眼镜与录音室话筒挂件** 银白下半框和全黑墨镜独立于视线控制。演唱话筒的悬臂、铰链、防震架、四根交叉弹性悬绳、电容麦身、防喷罩及 XLR 线缆随画面联动。

### 2. 多拍表情时间轴与音节微表情（SoulLink 启发）

- 参考 [SoulLink Emotion SDK](https://github.com/nanlingyin/soullink-emotion-sdk) 的连续三维 **VAD（愉悦度 / 唤醒度 / 支配度）** 状态机，融合语义向量、词语规则与时间衰减惯性。
- 将回复按约 10 字子句切分为多拍情绪时间轴，配合防单调递进策略与音频就绪回调（`onReady`）同步触发，解决句中切换表情卡在首拍的问题。
- 说话期间叠加音节级眉眼微动、自然扫视与头部微倾；减少对话中突兀的 `smug`（得意侧目）自动触发，优先使用更自然的 `tease` / `wink` 等表情。

在网页端试一条包含转折和问句的回复，观察她说到下一句时的眉眼变化。语音开启后，表情时间轴从音频准备好时开始播放。实现见 [情绪分析](bridge/vad_emotion.py) 和 [播放联动](hazel/ui/amadeus.js)。

### 3. 心情系统、BGE 语义打分与分级「炸毛」模式

- **持久化心情值（`0–100`）** 随聊天语气变化，默认 **初始心情 `78`**，按 30 分钟半衰期向**基线 `74`** 回落。“绿冻”是灰泽满对粉丝的称呼，提及这个称呼或粉丝报到不会加分。
- **本机 BGE 语义情绪打分** 复用本机 `BAAI/bge-small-zh-v1.5` 锚点区分隐性善意、反讽陷阱与恶意吐槽，避免单纯关键词误判。
- **概率性表情答应机制** 只对聊天里识别出的表情请求判断一次。右键、控制台、演出和斜杠快捷指令直接执行，不读写心情。
- **无脏话可爱「炸毛」吐槽（支持自动分级触发）**：基于真实直播语料整理的非粗口口癖（如 `活了 / sm / wqndyd / 怎么这么区 / 闹麻了 / 真服了`），除手动开关外，心情 `< 28` 自动进入**轻炸毛**（`mild`）、`< 14` 自动进入**全开炸毛**（`full`），并已温和调低负面扣分幅度，日常轻度吐槽不易触发炸毛；触发后联动 `fierce` 声线与 `angry / pout / half` 表情时间轴。

网页的「聊天答应率」以微笑为例。低于 28 分时，她会拒绝指定表情。28 分时答应微笑的概率是 38%，52 分时是 78%，76 分及以上是 100%。部分害羞或俏皮表情在 82 分以下会再减 10 个百分点。这也是新装时说“笑一个”通常能成功的原因。

### 4. 本机语音与干声训练实验（GPT-SoVITS v5Dev）

- **7 类 BS-RoFormer 干声情绪参考** 覆盖 `neutral / happy / playful / curious / gentle / soft_low / fierce`（其中 `fierce` 为严厉吐槽原声，`curious` 为真实句尾上扬问句），每类配置独立语速、温度、片段间隔与 CFG，并对网语缩写做仅限语音端的发音归一化。
- **48 kHz 零相位 `studio_pure_v2` 净化链** `DeepFilterNet3`（关闭 `post_filter` 避免金属电音）+ 100% 零相位 `sosfiltfilt` EQ + 前置轻压缩 + 动态高频去气声 + 深门控压底噪，用于减轻背景音乐残留与底噪。
- **真实素材原生重训（彻底关闭人工 TD-PSOLA 变调）**：针对人工拉高音高容易发尖失真的问题，从 9 场直播共 **1,445 条**候选切片经 **ERes2NetV2 声纹提纯 + BS-RoFormer 干声分离**产出 **961 条（48.68 分钟）**纯灰泽满独白；结合 F0 轮廓校准还原真实疑问尾音 **`？`（`7 → 34`）** 与强情绪 **`！`（`2 → 406`）**，并对 **369 条**高表现力真声在 GPT 阶段做 2× 加权：
  - **Stage A（已完成并选型）**：重训原生表达版 `v5 GPT`（`hazel_v5_expressive_gpt-e6.ckpt`，10 轮导出 `e4/e6/e8/e10`），彻底移除人工 TD-PSOLA 变调；纯 `studio_pure_v2` 评测下 `mean_ref=0.7045`、`mean_cent=0.8523`、`mean_cps=5.46`、`mean_hnr=17.6`（`neutral HNR=19.7`、`fierce ref=0.7700 / cent=0.8981 / span=11.0st`、`curious cps=4.63 / ref=0.7481`）。这些数值只描述该次本机实验，不能替代对自然度和发音的听感评估。
  - **Stage B（本机对照实验）**：在同一 961 条 BS-RoFormer 干声扩展集上从 `clean2` 温和续训 `v5Dev` 声学模型（VITS/CFM，2 轮），以 `clean2 / e1 / e2` 作为对比项。

**现在使用哪一版？** [默认配置](voice/model/sovits_info.json) 选用 expressive dry GPT e6 搭配 clean2 e2，采用 8 步 Midpoint RK2 和 `studio_pure_v2` 后处理。上面的 Stage B 是对照实验。只想听当前版本时，按[语音回复](#语音回复)启动即可，无需重训。

![Stage A 纯干声训练声纹相似度与原生疑问 F0 曲线](docs/images/voice-training-comparison.webp)

#### AI 合成语音试听样例（Stage A · 零人工 TD-PSOLA 变调）

> 以下均为 **GPT-SoVITS v5Dev AI 合成试听**，仅用于技术效果说明。请勿当作本人录音传播。试听不授予再分发、再训练或商用授权。

| 情绪预设 | 台词文本 | 试听文件 | 实测指标 |
| --- | --- | --- | --- |
| 日常自然 (`neutral`) | 今天下班回去准备吃点什么呀？别又光啃面包敷衍自己了。 | [▶ demo-neutral-ai.mp3](https://github.com/543nopanda/hzm-desktop-pet/raw/main/docs/media/demo-neutral-ai.mp3)（[本地](docs/media/demo-neutral-ai.mp3)） | `cos_cent=0.864` · `HNR=19.7 dB` |
| 疑问上扬 (`curious`) | 诶，你真的觉得这样没问题吗？不会又在逗灰泽满吧？ | [▶ demo-curious-ai.mp3](https://github.com/543nopanda/hzm-desktop-pet/raw/main/docs/media/demo-curious-ai.mp3)（[本地](docs/media/demo-curious-ai.mp3)） | `cos_cent=0.861` · `cps=4.63` · 原生双处上扬 |
| 炸毛吐槽 (`fierce`) | 你活了吧，怎么这么区啊，sm真是气死灰泽满了，赶紧滚去睡觉！ | [▶ demo-fierce-ai.mp3](https://github.com/543nopanda/hzm-desktop-pet/raw/main/docs/media/demo-fierce-ai.mp3)（[本地](docs/media/demo-fierce-ai.mp3)） | `cos_cent=0.898` · `span=11.0 st` · 底噪 `-91 dB` |

### 5. AI 翻唱歌单伴唱与干声口型驱动

- 之前做的 AI 翻唱放在本机版里，也给唱歌配了表情动作。有些还没有精修。公开版可以导入自己的音频，当前导入功能负责播放和口型联动，不会自动做 RVC 换声。
- 预计算使用 **HTDemucs** 分离干声/伴奏，再用 **Parselmouth** 按 25 Hz 提取张口、圆唇、展唇、真实 F0 高音用力与鼓点节拍曲线，用于在前奏和间奏闭嘴、高音用力眯眼、动情脸红与随节拍自然摇晃（伴唱期间屏蔽 `awestruck` 闪亮期待表情）。

**桌宠唱歌**　按 F2，在「唱歌」页点歌。可以切换话筒、自动表情和自动下一首。换装不中断，右键人物就能暂停或切歌。演唱和暂停时只显示文字回复，停止后恢复原来的语音设置。听歌不用开 02、04 或语音服务。

**临时听一首**，在网页点「♪ 翻唱」→「＋ 导入」选择本地音频。浏览器直接播放并驱动口型，重新打开页面后需要重新选择。

**保存常用歌单**，在上文的[数据目录](#以后怎么开)里，把音频放进 `bridge/music/`，按 [歌单格式](docs/music.md) 写好 `bridge/covers_playlist.json`。桌宠在「唱歌」页点刷新就能看到。网页已启动 02 时，直接刷新 [网页控制台](http://127.0.0.1:8767/)。只想听歌，Windows 单独开 `04-Music.cmd`，Mac 开 `macos/04-Music.command`。访问 [已识别曲目](http://127.0.0.1:8767/covers) 检查导入结果。预计算口型按曲目 ID 从 `bridge/covers_lipsync/` 读取。

### 6. 记忆检索与角色语料蒸馏

- 衔接 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 的会话记忆与长期记忆，通过本机 BGE 服务提供 512 维向量检索（不依赖云端 embedding），感谢大佬的开源避免了重复造轮子。
- 配合离线 `persona-pipeline` 对真实直播转写语料做去幻觉、去水词、复核提纯与行为归纳。

随仓附带的是角色背景与检索资料，包括 422 条语料、38 个词条和 5 则核心故事。你和她聊过的内容会另存在本机。想了解哪些来自上游、哪些是后来加的，见 [版本与更改清单](vendor/Hzm-AI-Bot/UPSTREAM.md) 和 [上游 MIT 许可](vendor/Hzm-AI-Bot/LICENSE)。

### 同步约定与开发记录

- 每次修改都会核对 README，在原有章节里更新入口、版本、依赖、使用步骤和验证范围。安装前请确认下载的是同一个版本的程序和说明。
- 完整的模块边界、引用来源与非商用许可核对见 [Antigravity 记录与原工程交叉核对表](docs/local-integrations.md) 和 [第三方来源清单](THIRD_PARTY.md)。

## 许可与来源

复用代码前先看 [LICENSE](LICENSE)。引用第三方代码时还需保留各自要求的署名和许可。角色、声音、音乐与截图的权利单独核对。

- 原创程序按 [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0) 提供，可在许可用途内使用、修改和分享。分发时须附上条款或链接及 Required Notice。条款另列了特定机构获准的用途。这是带用途限制的可读源码项目。
- 原创说明文字按 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 分享，可署名、标注修改后非商业转载和改编。代码示例按程序许可。
- 角色、插图和第三方材料另计。详见 [LICENSE](LICENSE) 和 [第三方来源清单](THIRD_PARTY.md)。本项目与原作者及各上游无官方隶属关系。
