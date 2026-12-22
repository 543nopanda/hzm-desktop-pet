# 更新日志 (Changelog)

本页按时间倒序记录重要变更。早期没有标签的提交按开发阶段归档。下载见 [GitHub Releases](https://github.com/543nopanda/hzm-desktop-pet/releases)。

## [v1.2.0](https://github.com/543nopanda/hzm-desktop-pet/releases/tag/v1.2.0) - 2026-12-22

### 新增 (Added)

- 双击人物或按 **F2**，进入「桌面 → 微调大小」，从 60% 到 200% 每次可调 1 个百分点，松开滑块生效。保留 80%、100%、120%、145% 四个快捷档位。
- 鼠标放在人物上，按住 **Ctrl** 滚动滚轮，每次调整 5 个百分点。桌宠获得焦点时，**Ctrl + 加号**、**Ctrl + 减号** 也可调节，**Ctrl + 0** 恢复 100%。右键「大小」也可调整。设置会保留，窗口会适应屏幕可用空间。

### 修复 (Fixed)

- 修复 Windows 分数显示缩放下长时间拖动时人物闪烁、窗口不断变大、输入框跟着变长的问题。原先在 80% 档尤为明显。见 [#1](https://github.com/543nopanda/hzm-desktop-pet/issues/1)。
- 统一启动与切换大小时的尺寸计算，减少反复缩放造成的位置偏移。拖动和缩放时保留输入草稿。

### 变更 (Changed)

- 固定桌宠和对话环境已验证的直接依赖版本，增加窗口拖动、缩放和跨屏布局回归测试。语音权重与模型配置沿用上一版。

### 如何升级

- **已装 v1.1.1 且对话、语音正常**，退出桌宠并备份原目录。将新版轻量包解压到临时目录，用其中的整个 `resources/app/` 替换原目录同名文件夹，再启动原目录的 `灰泽满桌宠.exe`。两版使用同一 Electron 运行时。只更新桌宠无需重跑 `00-Voice-Setup.cmd` 或 `01-Setup.cmd`。源码开发者请同步更新源码。
- **首次安装或换到全新目录**，下载轻量包或完整包中的一个，完整解压后双击 `灰泽满桌宠.exe`。只用角色和动作无需配置。要聊天先运行 `01-Setup.cmd`，以后用 `02-Chat.cmd`。要语音再运行 `00-Voice-Setup.cmd`，以后用 `03-Voice.cmd`。完整包附两份微调权重，仍需另装底模和依赖。
- 迁移前保留 `local/`、`vendor/Hzm-AI-Bot/user_memory/`、`bridge/mood_state.json` 及自行导入的歌单与音频。不要公开个人配置或聊天记录。详见[安装与使用说明](https://github.com/543nopanda/hzm-desktop-pet/blob/v1.2.0/README.md)。

## [v1.1.1](https://github.com/543nopanda/hzm-desktop-pet/releases/tag/v1.1.1) - 2026-12-21

### 新增 (Added)

- 提供 Windows 轻量包和含微调权重的完整包。桌宠控制台整合表情、十组动作、三套发型、画质、视线追踪等选项，支持斜杠指令。
- 整合 Hzm-AI-Bot 人格资料、检索索引、用户记忆、情绪语音和本地导歌。增加配置与运行脚本，区分桌宠、完整网页与校准示例。

### 修复 (Fixed)

- 调整语音安装器的 NumPy 版本，兼容 DeepFilterNet 及 TorchMetrics。
- 同日更新的 Windows 附件加入[窗口置顶修复](https://github.com/543nopanda/hzm-desktop-pet/commit/d4c0967f9e8d03855e1a785355d9ab13204cc807)，恢复显示时重新应用桌宠和控制台的置顶状态。原标签仍指向 [3c81eb4](https://github.com/543nopanda/hzm-desktop-pet/commit/3c81eb43cdc7dad8807851074e8ede3f9544e4d2)。

### 变更 (Changed)

- 补齐角色分层源文件和使用指南。新用户默认心情调至 78 分，降低误触发严厉语气的概率。自然语言请求保留心情判断，手动切换直接生效。

## [v1.0-models](https://github.com/543nopanda/hzm-desktop-pet/releases/tag/v1.0-models) - 2026-12-21

### 新增 (Added)

- 发布灰泽满完整网页模型、桥接和语音源码、干声参考及两份微调权重。保留原有权重下载入口。
- 补充非商用说明、角色权益声明和第三方来源。该标签用于模型分发，不包含后来的桌宠整合安装步骤。

## 早期开发记录（未打标签） - 2026-12-21

### 新增 (Added)

- [首个公开提交](https://github.com/543nopanda/hzm-desktop-pet/commit/60762cd) 提供人偶渲染实验、透明舞台、Bot 适配器与许可说明。
- [透明桌面窗口](https://github.com/543nopanda/hzm-desktop-pet/commit/91b7557) 加入拖动、输入和角色控制，明确绿冻是粉丝称呼，补充上游引用。
- 增加原版短发与银白半框眼镜示例、实机预览、AI 合成语音试听、演示视频、架构图以及记忆和口型说明。
