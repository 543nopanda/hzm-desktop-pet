![灰泽满桌宠 · 原版短发实机画面](docs/images/cover.webp)

# 灰泽满桌宠

之前尝试做红莉栖的amadues但在live2d上就不太过的了自己心里的关，结果短短半年ai for live2d的效果就远远超过我的预期。这次的模型完全由gpt6.3astra根据参考图和相关项目生成，面部已经比较丝滑不过侧后发在旋转过程中还有不少瑕疵。开源桌宠是希望能在小满不播的时候给绿冻带来些许陪伴。
# 当然可爱程度远远不及满神本人的万分之一

> 非官方同人项目，仅供非商业学习和技术演示。语音为 AI 合成，不能当作本人录音。请勿冒充、售卖或用于商业服务。角色、音乐、声音与第三方作品的权益归各权利人。详见 [许可范围](LICENSE) 和 [来源与异议处理](THIRD_PARTY.md)。

## 先选一个入口

| 想做什么 | 第一步 | 还需要什么 |
| --- | --- | --- |
| 在 Windows 桌面上玩 | 从 [Releases](https://github.com/543nopanda/hzm-desktop-pet/releases) 下载最新版 **win64.zip**，完整解压，双击 **灰泽满桌宠.exe** | 64 位 Windows。手动操作不需要 Python、账号或摄像头 |
| 先看网页、切换表情和动作 | 下载 [源码 ZIP](https://github.com/543nopanda/hzm-desktop-pet/archive/refs/heads/main.zip)，解压后双击 [hazel/haizawa_mitsuru_live2d.html](hazel/haizawa_mitsuru_live2d.html) | 现代桌面浏览器。GitHub 文件页只展示源码 |
| 让她聊天、记住对话 | 在新包或源码根目录依次运行 **01-Setup.cmd**、**02-Chat.cmd** | Python 3.11 x64、可用的对话模型，首次安装和下载检索模型需要联网 |
| 听她用训练好的声音回复 | 另按 [语音安装](voice/README.md) 准备环境，启动 **03-Voice.cmd** | 支持 CUDA 的 NVIDIA 显卡、驱动、FFmpeg 与模型文件 |
| 唱歌与口型 | 网页「翻唱」面板导入自己的音频，或用 **04-Music.cmd** 读取本机歌单 | 导入音频无需模型服务。歌单模式需要 Python 3.11 |

**下载区别**　源码 ZIP 没有 EXE。新版 Windows 包包含桌宠、完整网页、分层源文件、Bot 组件、语音参考和配置工具。完整包附带两份微调权重。源码版和精简包在安装语音时自动从本仓库补齐，无需另外找模型。保持对话和语音两个 Python 环境独立。[旧版 v1.0-models](https://github.com/543nopanda/hzm-desktop-pet/releases/tag/v1.0-models) 的桌宠包没有本次新增的配置入口，两个权重附件仍然有效。

## 桌面上怎么用

<img align="right" width="194" src="docs/images/desktop.webp" alt="透明桌宠与单行输入框">

1. 解压到可写的短路径，例如 `D:\Hazel`。保留 EXE 旁边的资源、DLL 和目录。升级时先退出旧桌宠，解压到新目录。
2. 拖动人物换位置。双击人物或聚焦桌宠后按 **F2** 打开控制台，**Esc** 收起。右键可选表情、调整大小、置顶或退出。
3. **F3** 或右键开关视线追踪。关闭后仍有呼吸、眨眼和动作。卡顿时去控制台「桌面」选择轻量画质。
4. 「表情」有 24 个选项，含自然状态。「动作」有 10 组演出，可暂停、继续或停止。「装扮」里可以换原版短发、缎带长发、樱桃双马尾和眼镜。
5. 在下方输入文字后回车。聊天未启动时可以先用 `/笑`、`/微笑`、`/眨眼`、`/恢复`。语音服务就绪后在右键菜单开启「语音回复」。

<br clear="right">

### 为什么她有时不肯笑

| 操作 | 结果 |
| --- | --- |
| 点选表情、右键、切动作、输入 `/笑` | 立即执行。支持离线，不读取或消耗心情 |
| 在聊天里说“笑一个”“可以眨个眼吗” | 识别出请求后，根据这一刻的心情和表情种类判断一次。拒绝时不会再闪出指定表情 |
| 正常聊天 | 语气影响心情。绿冻是粉丝称呼，报到和投喂不加分 |

新用户初始心情 **78**，随时间向 **74** 回落，半衰期约 30 分钟。低于 **28** 时拒绝指定表情，14 至不足 28 分轻度炸毛，低于 14 分进入完整炸毛。网页的“聊天答应率”以微笑为例，28 分时约 38%，52 分时约 78%，76 分及以上为 100%。部分俏皮、害羞表情在 82 分以下再减 10 个百分点。所以刚安装就请她笑，通常会答应。规则见 [vad_emotion.py](bridge/vad_emotion.py)。

## 让她开口聊天

**不用再单独部署 QQ 机器人。** 已整合 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 的对话核心、人格、记忆逻辑和检索数据。桌宠的调整包括 422 条语料、38 个词条、5 则核心故事的本地检索、情绪时间轴、心情决定和七类语音参考。详见 [上游版本与修改](vendor/Hzm-AI-Bot/UPSTREAM.md)。

1. 安装含 Python Launcher 的 [Python 3.11](https://www.python.org/downloads/windows/)，在终端输入 `py -3.11 --version` 确认版本。
2. 双击 `01-Setup.cmd`，它会创建独立的 `local/bot-env` 并安装依赖。根据实际服务填写以下三项。输入密钥时屏幕不回显。
   - **Base URL** 填提供商给出的 OpenAI 兼容基础地址，通常以 `/v1` 结尾，去掉 `/chat/completions`。使用 Google 原生服务可直接填 `gemini`。本机兼容服务可填例如 `http://127.0.0.1:1234/v1`，须已载入模型并支持 `/models`。
   - **模型 ID** 填该服务实际可用的模型名。默认主回复和辅助任务共用此模型。同一服务想分开使用时，可在设置文件添加 `reply_model` 和 `aux_model`。
   - **API Key** 只填对应服务的密钥。本机无鉴权服务可留空。配置保存在 `local/settings.json`，请勿共享。
3. 双击 `02-Chat.cmd` 并保持窗口开启。首次由 FastEmbed 下载中文 BGE 模型。语义检索运行在本机，已附 512 维索引，无需另买智谱嵌入接口。
4. 打开 [状态页](http://127.0.0.1:8767/health) 检查 `chat_ready`，然后在 EXE 输入框或 [完整网页控制台](http://127.0.0.1:8767/) 发一句“今天过得怎么样”。云端密钥、模型权限和额度只有实际回复后才能确认。
5. 以后只运行 `02-Chat.cmd` 即可，想听声音再启 `03-Voice.cmd`。切换模型可重跑配置，关闭原服务窗口后重启。终端按 Ctrl+C 停止。

使用云端服务时，对话及相关记忆、人格上下文会发给你选的服务商，可能产生费用。模型、随机性和历史不同，回复不会逐字相同。没有预装任何人的真实聊天记录。迁移前关闭服务，按需自行备份 `vendor/Hzm-AI-Bot/user_memory/` 和 `bridge/mood_state.json`，新电脑重新配置密钥。请勿直接分享已运行过的整个目录。

## 歌单、透明舞台和排障

- 网页「翻唱」中的「导入」可选本地音频。需要保存歌单时参考 [歌单格式](docs/music.md)。完整翻唱未随公开包提供。若已经启动聊天，用同一网页即可，无需再开音乐服务。
- 从 [控制台](http://127.0.0.1:8767/) 点「输出到舞台」，将 [透明舞台](http://127.0.0.1:8767/stage) 作为浏览器源。保留控制页。桌宠使用鼠标视线追踪，未接入摄像头面捕。
- 看到“潮汐”说明进入了开发用 [校准样例](desktop/README.md)。它使用 `web/`、`desktop/` 和端口 8768。灰泽满用 [hazel/](hazel/README.md) 和 8767，自研网页渲染，不含可直接导入 VTube Studio 的 moc3。
- 端口占用时先退出上一份服务。检索异常查 [8090](http://127.0.0.1:8090/health)，聊天查 [8767](http://127.0.0.1:8767/v1/health)，无声查 [8766](http://127.0.0.1:8766/health)。遇到 401 核对密钥，404 核对地址与模型 ID。网络下载被中断时重跑对应安装器。服务只应在本机使用。
- 更多细节见 [源码构建](hazel/README.md)、[语音与试听](voice/README.md)、[技术说明](docs/design.md)、[实验与引用](docs/local-integrations.md)、[隐私](SECURITY.md) 和 [参与开发](CONTRIBUTING.md)。

## 实机预览

![原版短发侧转、眨眼和半眯眼](docs/images/expressions.webp)
![原版短发与银白半框眼镜](docs/images/glasses.webp)
![实机动作与表情切换](docs/images/live2d-demo.webp)

[下载带声演示 MP4](docs/media/live2d-showcase.mp4) · [中性](docs/media/demo-neutral-ai.mp3) · [好奇](docs/media/demo-curious-ai.mp3) · [加强语气](docs/media/demo-fierce-ai.mp3)

![控制台和表情面板](docs/images/studio-ui.webp)
![伴唱话筒](docs/images/singing-mic.webp)

## 许可与来源



- 原创程序按 [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0) 提供，可在许可用途内使用、修改和分享。分发时须附上条款或链接及 Required Notice。条款另列了特定机构获准的用途。这是带用途限制的可读源码项目。
- 原创说明文字按 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 分享，可署名、标注修改后非商业转载和改编。代码示例按程序许可。
- 角色、插图和第三方材料另计。详见 [LICENSE](LICENSE) 和 [第三方来源清单](THIRD_PARTY.md)。本项目与原作者及各上游无官方隶属关系。
