# 灰泽满桌宠 · Mac 试用版

在苹果菜单的「关于本机」查看芯片。M 系列用 arm64，Intel 用 x64。桌宠要求 macOS 13 或更新系统，Apple 芯片上的文字对话建议使用 macOS 14 或更新系统。

## 先打开桌宠

1. 完整解压 ZIP，拖动「灰泽满桌宠.app」到「应用程序」，再双击启动。只玩桌宠不用安装 Python 或 Node.js。
2. 试用包使用本机临时签名，未经 Apple 公证。请从项目的 GitHub Actions 下载并核对摘要。遇到系统提示时参阅 [Apple 的说明](https://support.apple.com/zh-cn/102445)。无法确认来源或系统提示已损坏时请停止打开。
3. 双击人物或按 ⌘ + 逗号打开控制台。右键或双指点按可切换装扮和表情。按住人物拖动，按住 ⌘ 滚动可缩放，聚焦人物后按 ⌘ + 0 复位。
4. 菜单栏「桌宠」可以打开聊天记录（⌘1）、唱歌（⌘2）、切换视线追踪（⌘3）或移回右下角。⌘Q 退出。唱歌可直接导入本机音频，无需运行其他服务。

## 可选的文字对话和网页歌单

保留解压后的整个目录，可以移动到自己的主目录。安装 [Python 3.11](https://www.python.org/downloads/macos/) 后，打开这个目录下的 macos 文件夹。

- 第一次用 `01-Setup.command` 安装对话依赖，配置模型地址、模型 ID 和密钥。未启用鉴权的本机接口可以留空密钥。不要把密钥写进地址。
- 日常运行 `02-Chat.command` 并保留终端。首次会下载本机 BGE 检索模型。打开 [对话状态](http://127.0.0.1:8767/v1/health)，确认 ok 为 true 后，在桌宠或[本机网页](http://127.0.0.1:8767/)发送消息。聊天页按 ⌘F 搜索。
- 只为网页提供固定歌单时运行 `04-Music.command`。02 和 04 共用 8767 端口，任选其一。用 Control + C 停止终端中的服务。桌宠退出后服务不会自动关闭。
- 没有服务时可直接打开 `hazel/haizawa_mitsuru_live2d.html` 预览。Mac 包不含 Windows 的 NVIDIA 语音安装器和语音模型。只有已自行配置兼容的本机 8766 服务时才能使用语音回复。

## 隐私和换版本

设置、歌单和记忆在 `~/Library/Application Support/HzmDesktopPet/`。在 Finder 按 ⇧⌘G，粘贴这个路径即可打开。常用歌单为 `bridge/covers_playlist.json`，音频放进 `bridge/music/`。

`local/settings.json` 明文保存密钥。消息、头像和记忆在 `vendor/Hzm-AI-Bot/user_memory/`，心情在 `bridge/mood_state.json`。云端对话会向所选服务商提交消息和相关上下文，可能产生费用。不要分享用户数据目录。升级前退出桌宠、停止服务并备份个人资料，再更换应用和配套目录。

本项目仅供非商业学习交流。原角色权益归相应权利人所有。详见包内的 LICENSE、THIRD_PARTY.md 和 [项目说明](https://github.com/543nopanda/hzm-desktop-pet)。
