# 灰泽满语音 · GPT-SoVITS v5Dev

[返回桌宠安装](../README.md) · 经典版试听 [日常](../docs/media/demo-neutral-ai.mp3) · [疑问](../docs/media/demo-curious-ai.mp3) · [加强语气](../docs/media/demo-fierce-ai.mp3)

语音是可选的 AI 合成。请勿将其作为真人发言传播。角色与录音的权利不随程序许可证转移，仅限非商用学习与技术演示，异议处理见 [第三方说明](../THIRD_PARTY.md)。

## 从零开始

1. 安装 Python 3.11 x64 和 FFmpeg，将 ffmpeg 加入 PATH。使用 NVIDIA 显卡及支持 CUDA 12.8 的驱动。准备足够空间存放 PyTorch、模型、下载缓存与独立环境。脚本面向本项目 Windows CUDA 方案。
2. 双击根目录 **00-Voice-Setup.cmd**，首次会联网安装依赖并下载模型。等所有步骤完成，两条权重都显示 SHA256 OK。独立环境固定 NumPy 1.26.4，以兼容 TorchMetrics 1.5 和 DeepFilterNet 0.5.6。请勿把其他环境的 NumPy 2.x 锁定项直接复制过来。安装会建立 `local/voice-env`，与对话环境隔离。安装失败时可在根目录终端逐行检查 [脚本](../00-Voice-Setup.cmd)。
3. 启动 **03-Voice.cmd**，预热需要时间。等待 [8766 状态](http://127.0.0.1:8766/health) 返回 `ok`。保持窗口运行，再开启 **02-Chat.cmd**，在桌宠右键开启「语音回复」。可在 [网页控制台](http://127.0.0.1:8767/) 检测服务。
4. 日常只需开 02 和 03。经典版首次运行 DeepFilterNet 可能下载模型。加载失败先查看控制台底部错误，排查依赖安装、下载、显存和端口占用。下载不全可重试，若已存在文件校验失败，请先移走报错文件。不要用陌生来源替换检查点。

已有环境可在 PowerShell 指定 `$env:HZM_VOICE_PY` 为 Python 可执行文件的完整路径，`$env:HZM_GSV_ROOT` 为含 GPT_SoVITS 子目录的上游源码根目录，随后运行 `.\03-Voice.cmd`。若使用现有 NLTK 缓存还可指定 `$env:NLTK_DATA`。请使用兼容 v5 的版本。

## 切换声线与试听

本分支的 `03-Voice.cmd` 默认使用自然对话版。旧版 v1.3.0 安装包仍使用经典版。已有能正常运行的 v1.3.0 环境时，备份后同步本分支的 `03-Voice.cmd` 和整个 `voice/` 目录，保留原来的 `voice/model/weights/`。两份基础权重和环境均可复用。

| 在项目根目录的 PowerShell 运行 | 状态页的 `profile` | 使用的声音 |
| --- | --- | --- |
| `.\03-Voice.cmd` | `natural` | GPT e6 加 s164 微调，按句子选择参考音，使用 `dialogue_plus` |
| `.\03-Voice.cmd classic` | `classic` | 原 GPT e6、七类干声参考和 `studio_pure_v2` |

切换前关闭旧语音服务，避免两个服务抢占 8766。手动启动 Python 服务可用 `--profile natural` 或 `--profile classic`。两版按模型、音色与语气分别缓存。可以各读一遍“我是灰泽满。你刚才是不是叫我来着？”、“大家晚上好，我是灰泽满。”和“今天辛苦啦，早点休息吧。”，分别比较名字后接话、句尾收音和日常语气。语音合成时只调整朗读用的停顿，聊天文字不变。

### 自然对话版

在 e6 上继续训练了 164 步。新一轮使用 56 段短句，其中 24 段含名字，另混入 160 段旧对话以保留日常表达。沿用 clean2 e2 声学模型。名字单独出现、自我介绍后接话和句尾提名分别选音。部分句子用另一段录音为声学解码提供音色，语调仍由主参考音引导。48 kHz 后处理保留轻压缩与高频控制，无人工移调。

- [权重增量](model/natural/gpt-e6-s164.xz) 随源码提供。启动时按[参数清单](model/natural/weights.json)校验基础参数、增量 SHA-256 和还原结果，只在内存中更新 119 组 FP16 参数，保留 e6 文件。无需手动解压，无需另下完整 GPT。增量损坏时请从同一提交补齐 `voice/model/natural/`，或先用经典版。
- [八段短参考音及校验值](model/natural/references.json) 合计约 34 秒。还复用已有的电台短句和疑问句。录音来源和使用范围见[第三方说明](../THIRD_PARTY.md)。
- 在 8 句留出的同文录音上，ERes2NetV2 的平均余弦相似度从 0.781 升到 0.819，CAM++ 从 0.686 升到 0.725。数值只反映这组录音和评估模型。句尾音高变化的平均绝对误差从 1.84 增至 2.89 个半音，仍有部分问句的尾音需要改进。短样本无法代表所有台词，也不能据此推断速度。

## 文件来自哪里

- [基础参数](model/sovits_info.json)、[情绪映射](model/emotion_refs.json)、默认参考音和七类情绪参考已入库。两版共用 clean2 e2 和 expressive dry GPT e6，使用 Midpoint RK2 8 步、基础 CFG 1.30、stop 0.85、噪声温度 0.80 和 48 kHz 后处理。
- [GPT 权重](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5_expressive_gpt-e6.ckpt) 和 [SoVITS 权重](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5dev_lastmonth_clean2_e2_s1156.pth) 放在 `voice/model/weights/`，保持下载文件名。运行 `py -3.11 assistant_setup.py weights` 自动补齐并校验。
- [prepare.py](prepare.py) 获取 [GPT-SoVITS 04a44eb](https://github.com/RVC-Boss/GPT-SoVITS/tree/04a44eb977586645f33594b72af13a035a2056c6)、[中文 HuBERT、RoBERTa 与 v5 vocoder](https://huggingface.co/lj1995/GPT-SoVITS/tree/8f8857563c040d542de108a2c18b0425abd6c9c5)、[G2PW](https://huggingface.co/XXXXRT/GPT-SoVITS-Pretrained/tree/0c47645e02a7bc3688d7b263b0042c81e3cd82cd) 和 [fastText 语言识别](https://fasttext.cc/docs/en/language-identification.html)，默认位于 `local/GPT-SoVITS/`。下载按各上游条款使用。另需 PyTorch、PyPI 和 NLTK 服务可访问。
- 已在现有 Python 3.11、PyTorch 2.11.0+cu128 环境中用独立上游源码、本机底模和上述权重验证中文合成。全新电脑的驱动、网络、Python 包组合仍可能需要调整。

![训练对比记录](../docs/images/voice-training-comparison.webp)
