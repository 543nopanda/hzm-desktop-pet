# 灰泽满语音 · GPT-SoVITS v5Dev

[返回桌宠安装](../README.md) · [中性试听](../docs/media/demo-neutral-ai.mp3) · [疑问句](../docs/media/demo-curious-ai.mp3) · [加强语气](../docs/media/demo-fierce-ai.mp3)

语音是可选的 AI 合成。请勿将其作为真人发言传播。角色与录音的权利不随程序许可证转移，仅限非商用学习与技术演示，异议处理见 [第三方说明](../THIRD_PARTY.md)。

## 从零开始

1. 安装 Python 3.11 x64 和 FFmpeg，将 ffmpeg 加入 PATH。使用 NVIDIA 显卡及支持 CUDA 12.8 的驱动。准备足够空间存放 PyTorch、模型、下载缓存与独立环境。脚本面向本项目 Windows CUDA 方案。
2. 双击根目录 **00-Voice-Setup.cmd**，首次会联网安装依赖并下载模型。等所有步骤完成，两条权重都显示 SHA256 OK。独立环境固定 NumPy 1.26.4，以兼容 TorchMetrics 1.5 和 DeepFilterNet 0.5.6。请勿把其他环境的 NumPy 2.x 锁定项直接复制过来。安装会建立 `local/voice-env`，与对话环境隔离。安装失败时可在根目录终端逐行检查 [脚本](../00-Voice-Setup.cmd)。
3. 启动 **03-Voice.cmd**，预热需要时间。等待 [8766 状态](http://127.0.0.1:8766/health) 返回 `ok`。保持窗口运行，再开启 **02-Chat.cmd**，在桌宠右键开启「语音回复」。可在 [网页控制台](http://127.0.0.1:8767/) 检测服务。
4. 日常只需开 02 和 03。首次运行 DeepFilterNet 可能下载模型。加载失败先查看控制台底部错误，排查依赖安装、下载、显存和端口占用。下载不全可重试，若已存在文件校验失败，请先移走报错文件。不要用陌生来源替换检查点。

**只听历史回复**　等 03 就绪后，点击[聊天记录](../README.md#聊天记录与头像)里小满的气泡或小喇叭即可。自动「语音回复」可保持关闭。点播会根据文字在本机重新合成，沿用语音服务的本地缓存。聊天记录里不保存音频。

已有环境可在 PowerShell 指定 `$env:HZM_VOICE_PY` 为 Python 可执行文件的完整路径，`$env:HZM_GSV_ROOT` 为含 GPT_SoVITS 子目录的上游源码根目录，随后运行 `.\03-Voice.cmd`。若使用现有 NLTK 缓存还可指定 `$env:NLTK_DATA`。请使用兼容 v5 的版本。

## 文件来自哪里

- [模型参数](model/sovits_info.json)、[情绪映射](model/emotion_refs.json)、默认参考音和七类情绪参考已入库。推理使用 clean2 e2 + expressive dry GPT e6，Midpoint RK2 8 步、CFG 1.30、stop 0.85、温度 0.80、48 kHz 后处理。语音、情绪和模型训练是不同环节，本包用于推理。
- [GPT 权重](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5_expressive_gpt-e6.ckpt) 和 [SoVITS 权重](https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5dev_lastmonth_clean2_e2_s1156.pth) 放在 `voice/model/weights/`，保持下载文件名。运行 `py -3.11 assistant_setup.py weights` 自动补齐并校验。
- [prepare.py](prepare.py) 获取 [GPT-SoVITS 04a44eb](https://github.com/RVC-Boss/GPT-SoVITS/tree/04a44eb977586645f33594b72af13a035a2056c6)、[中文 HuBERT、RoBERTa 与 v5 vocoder](https://huggingface.co/lj1995/GPT-SoVITS/tree/8f8857563c040d542de108a2c18b0425abd6c9c5)、[G2PW](https://huggingface.co/XXXXRT/GPT-SoVITS-Pretrained/tree/0c47645e02a7bc3688d7b263b0042c81e3cd82cd) 和 [fastText 语言识别](https://fasttext.cc/docs/en/language-identification.html)，默认位于 `local/GPT-SoVITS/`。下载按各上游条款使用。另需 PyTorch、PyPI 和 NLTK 服务可访问。
- 已在现有 Python 3.11、PyTorch 2.11.0+cu128 环境中用独立上游源码、本机底模和上述权重验证中文合成。全新电脑的驱动、网络、Python 包组合仍可能需要调整。

![训练对比记录](../docs/images/voice-training-comparison.webp)
