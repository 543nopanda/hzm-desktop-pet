# 本机扩展、参考实现与功能沿革

维护记录来自本机工程、Antigravity 开发记录和上游仓库。使用方法见 [安装指南](../README.md)。各实验依赖与本次实际分发内容分列如下。

## 功能清单

| 部分 | 本机实现或实验 | 公开版边界 |
| --- | --- | --- |
| 角色与交互 | 原版短发、长发和樱桃双马尾。演示统一使用短发。头颈与衣领联动，眨眼时高光随眼睑裁切。银白半框、星夹和可选墨镜分开控制。伴唱时显示按悬臂/铰链/防震架/交叉悬绳/XLR 线缆真实物理拓扑绘制的录音室电容话筒。支持鼠标跟随、限幅转头、动作回放与定格检查。 | 见 [分层源文件](../hazel/README.md)。 |
| 桌宠与网页换装 | 夜蓝贝雷帽、浣熊贝雷帽与奶油白裙可和三款发型搭配，服装支持暂停换装与透明舞台同步。白裙增加「裙摆」「全身」取景。 | 见[试装入口](../hazel/README.md#试戴帽子)。v1.3.0 起普通桌宠也可直接换装。 |
| 桌宠窗口 | 透明上半身、单输入框、右键表情、眼镜、置顶、鼠标跟随、四档大小、透明区域点击穿透和可选语音。沿用最初的短发形象。 | 正式窗口使用 hazel/desktop，附源码和构建脚本。 |
| 造型与帽子 | 原版短发、缎带长发、樱桃双马尾可搭配夜蓝或浣熊贝雷帽，支持暂停比较、透明舞台同步。 | 见[离线试戴](../hazel/README.md#试戴帽子)。 |
| 聊天与歌单 | 桌宠和同源网页共用聊天记录，网页另存本地副本。桌宠支持导入本地歌曲并跟随口型。 | 不随仓库提供个人记录和完整歌曲。见[歌单说明](music.md)。 |
| 表情演出 | 25 个表情选项，包括浅笑、眼巴巴、左右眨眼、惊讶、害羞、思索、轻叹和倾听。10 个动作入口涵盖转头、摇摆、刘海、俯仰、扭身、组合、静息、前倾、检查和返场。对话中减少 `smug` 自动触发，优先自然过渡。 | 25 个选项和 10 组演出手动可直接切换。 |
| 对话与检索 | 以 Hzm-AI-Bot 单聊为入口，调用上游会话与长期记忆。可检查依赖、向量索引与就绪状态。检索语料和核心故事采用本地 BGE 512 维向量，并完成离线 `persona-pipeline` 直播语料蒸馏与复核。 | 附 Bot 子集及本地 BGE 索引。需要配置聊天服务。 |
| 情绪与动作 | 借鉴 SoulLink 的连续三维情绪（VAD）和锚点匹配。按约 10 字子句切分多拍表情时间轴并防单调递进，结合音频 `onReady` 回调同步播放（修复句中切换卡死首拍）。表情、视线、眉眼微动、姿态与语音情绪同步变化。 | 含情绪和时间轴逻辑。个人状态不随包提供。 |
| 心情交互 | 持久化心情值（`0–100`，30 分钟半衰回落至 74，初始 78），接入本机 BGE 锚点语义情绪打分（识别隐性善意、反讽陷阱与恶意吐槽）。绿冻是灰泽满的粉丝。粉丝身份不加分，主动请求表情可按心情答应或拒绝。内置无脏话可爱「炸毛」吐槽，除手动开关外，心情 `< 28` 自动轻炸毛（`mild`）、`< 14` 自动全开炸毛（`full`）。 | 仅聊天中的请求判断心情，低于 28 拒绝，手动控制直接执行。 |
| 语音合成 | 提供 v2、v5Turbo、v5Dev 与 RVC 对照研究。线上主路径为 v5Dev + 7 类 BS-RoFormer 干声情绪参考（含严厉 `fierce` 与真实上扬问句 `curious`），各情绪独立语速/温度/CFG 标定与网语发音映射；已从 9 场直播 1,445 条切片提纯出 **961 条（48.68 分钟）**干声集，结合 F0 校准还原 `？`（`7→34`）与 `！`（`2→406`），完成 **Stage A** 原生表达 GPT 重训（`e6`），**Stage B** 以两轮 v5Dev 声学模型续训作对照。 | 附推理代码、参考音与权重下载入口。底模按需下载。 |
| 情绪参考 | 当前的 25 种表情映射到七类语音参考，包括中性、开心、俏皮、好奇、温柔、低声和加强语气。按句意和可用参考选择，缺少资料时回到默认设置。 | 见 [情绪映射](../voice/model/emotion_refs.json)。 |
| 干声语料实验 | 先按时长和说话人相似度筛选，分离干声后裁掉片尾静音，再结合基频、语调和文本修订问句与感叹句标点。准备文本、语义和声学特征，测试不同检查点组合。 | 仅提供推理成果与说明，不提供训练原始录播。 |
| 推理与音质 | 默认采用 Midpoint 8 步 RK2、`cut0` 平衡切句、参考条件缓存与批量 CFG，配合 48 kHz 零相位 `studio_pure_v2` 净化链（`DeepFilterNet3` 无 `post_filter` + 零相位 EQ + 前置轻压缩 + 动态高频去气声 + 深门控压底噪）。已彻底关闭人工 TD-PSOLA 掰音高，改由 Stage A/B 原生干声训练学习真实语调与尾音上扬，避免尖锐失真。 | 见 [依赖及复现方式](../voice/README.md)。 |
| 唱歌与口型 | 本机精简保留 **35 首**最终成片版翻唱（13 首精选单曲 + 22 首全专）。使用 HTDemucs 分离干声/伴奏，Parselmouth 以 25 Hz 预计算张口、圆唇、展唇、真实 F0 高音用力与节拍曲线；实现间奏精确闭嘴、高音用力眯眼、动情脸红与随节拍摇晃，伴唱期间屏蔽 `awestruck`。 | 公开版允许本地导入，完整翻唱和口型曲线保留在本机包。 |
| 输出与隐私 | 高分辨率浏览器演出，透明网页源，按需本机桥接。面捕入口和采集逻辑已移除。 | 不采集摄像头。 |

## 哪些项目提供了哪些方法

授权判断针对链接所指版本及材料。标为可非商用不等于可随意打包。没有独立许可证据的项目只保留来源链接，不复制源码。

### 对话、检索和情绪

- [MureasAm/Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 提供单聊、会话记忆及检索入口。项目适配器不改写上游许可证。完整的许可核对见 [第三方清单](../THIRD_PARTY.md)。
- [nanlingyin/soullink-emotion-sdk](https://github.com/nanlingyin/soullink-emotion-sdk/blob/02cd75ac0a085a87d84d1a885f1b33eca8742d53/LICENSE) 是本地情绪引擎明确标注的思路来源，Apache-2.0。这里的 VAD 指愉悦度、唤醒度和支配度。另行研究的 [SoulLink_Live2D](https://github.com/nanlingyin/SoulLink_Live2D) 未确认同样授权。
- [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/6a72ead8115d17ffe8d37bd32d49cd1135548f96/LICENSE) 与 [ggml](https://github.com/ggml-org/ggml/blob/1b7fc2e968acd728a254926a97e673ce375e0942/LICENSE) 为 MIT，可以非商用。本地模型选项包括 [Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)，原模型卡标注 Apache-2.0。量化文件需逐一核对来源。
- [FastEmbed](https://github.com/qdrant/fastembed/blob/main/LICENSE) 为 Apache-2.0，[ONNX Runtime](https://github.com/microsoft/onnxruntime/blob/main/LICENSE) 为 MIT。用于本地语义检索。原 [BAAI BGE](https://huggingface.co/BAAI/bge-small-zh-v1.5) 和 [Qdrant 版本](https://huggingface.co/Qdrant/bge-small-zh-v1.5) 的模型卡均标注 MIT。
- [Loguru](https://github.com/Delgan/loguru/blob/master/LICENSE) 为 MIT，本机桥接用到日志支持。模型服务的接口兼容性不会授予对外部服务、训练数据或商业 API 的使用权。

### 语音、推理与评估

| 上游 | 用途和许可边界 |
| --- | --- |
| [RVC-Boss/GPT-SoVITS 04a44eb](https://github.com/RVC-Boss/GPT-SoVITS/blob/04a44eb977586645f33594b72af13a035a2056c6/LICENSE) · [AI-Hobbyist 分支](https://github.com/AI-Hobbyist/GPT-SoVITS/commit/04a44eb977586645f33594b72af13a035a2056c6) | v5 实验目录的许可、SV、ERes2NetV2、TTS 推理和模型定义五份文件与链接提交一致。主仓项目 MIT，部分内含代码有独立标注。两个仓库有同一提交，不能据此推断下载来源。 |
| [3D-Speaker](https://github.com/modelscope/3D-Speaker/blob/main/LICENSE) · [GPT-SoVITS 所带的 ERes2NetV2](https://github.com/RVC-Boss/GPT-SoVITS/blob/04a44eb977586645f33594b72af13a035a2056c6/GPT_SoVITS/eres2net/ERes2NetV2.py) | 本机通过 SV 接口比较说话人嵌入，筛选候选语段和评估生成结果。该文件明确标为 Apache-2.0，可非商用。未核清本机检查点的再分发许可。 |
| [PyMSS](https://github.com/pymss-project/pymss/blob/main/LICENSE) · [RVC 内的 PyMSS](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI/blob/main/tools/pymss/LICENSE) · [PyMSS Core](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI/blob/main/tools/pymss_core/LICENSE) | 调用 MSSeparator 配合 BS-RoFormer 分离干声。两份本机许可均为 KitsuneX07 的 MIT 声明，可非商用。[权重目录](https://huggingface.co/lj1995/VoiceConversionWebUI/tree/main/pymss_weights)的仓库标记无法单独证明本机 317 检查点的上游权利。 |
| [PyTorch Lightning](https://github.com/Lightning-AI/pytorch-lightning/blob/master/LICENSE) | 训练实验中调整单卡数据加载、学习率与检查点导出。项目 Apache-2.0，可非商用。 |
| [SWivid/F5-TTS](https://github.com/SWivid/F5-TTS/blob/main/LICENSE) | 本地引擎包含 DiT 相关导入和 Sway 时间步试验。代码 MIT，另有 [CC BY-NC 4.0 的模型卡](https://huggingface.co/SWivid/F5-TTS)。代码授权与模型分开判断。 |
| [Hiruynk/AnifLive-TTS](https://github.com/Hiruynk/AnifLive-TTS/blob/main/LICENSE) | 本地优化脚本提到其流式窗口模式。PolyForm Noncommercial 1.0.0 允许许可范围内的非商业用途。这里只引用，不附实现或推理文件。 |
| [DeepFilterNet](https://github.com/Rikorose/DeepFilterNet/blob/main/LICENSE-MIT) | 本机降噪路径可调用 DeepFilterNet 3，出错可回到传统处理。链接为代码 MIT 条款。权重独立核查。 |
| [Praat](https://www.fon.hum.uva.nl/praat/) · [Parselmouth](https://github.com/YannickJadoul/Parselmouth/blob/20480a3f1783f969e56137bab2711e9e0b391c38/LICENSE) | 用于语调、音高和元音分析。Parselmouth 采用 GPL-3.0，允许非商用，不合并到本仓库的非商用程序。 |
| [Demucs](https://github.com/facebookresearch/demucs/blob/e976d93ecc3865e5757426930257e200846a520a/LICENSE) · [RVC](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI/blob/81eed5e8f68b6bed1789f682fe78cdd324495afc/LICENSE) | 声部分离与早期音色试验。两者仓库代码为 MIT，不涵盖待处理的歌曲、人物声音或其他模型。 |
| [BS-RoFormer / Music-Source-Separation-Training](https://github.com/ZFTurbo/Music-Source-Separation-Training/blob/main/LICENSE) | 本机语音训练集与情绪参考音的干声去 BGM 分离。仓库代码 MIT，不含预训练分离权重与待处理录音。 |
| [Whisper](https://github.com/openai/whisper/blob/86098128c0b4f24f0e2aa2994de830614b474227/LICENSE) · [faster-whisper](https://github.com/SYSTRAN/faster-whisper/blob/a2c9cae2717c23cc62daf01c0975b9b8e4ce4445/LICENSE) | 转写与发音评估相关工具，代码 MIT。核对转写正确率和说话人相似度是两个独立步骤。 |
| [PyTorch](https://github.com/pytorch/pytorch/blob/main/LICENSE) · [torchaudio](https://github.com/pytorch/audio/blob/main/LICENSE) · [Transformers](https://github.com/huggingface/transformers/blob/main/LICENSE) | 本机推理、音频重采样或模型工具。PyTorch 与 torchaudio 为 BSD 系，Transformers 为 Apache-2.0，均允许非商用。打包二进制还须检查各自第三方声明。 |
| [NumPy](https://github.com/numpy/numpy/blob/main/LICENSE.txt) · [SciPy](https://github.com/scipy/scipy/blob/main/LICENSE.txt) · [SoundFile](https://github.com/bastibe/python-soundfile/blob/master/LICENSE) · [librosa](https://github.com/librosa/librosa/blob/main/LICENSE.md) | 数值运算、滤波与音频分析。前三者的项目许可属 BSD 系，librosa 为 ISC，可非商用。SoundFile 所依赖的原生音频库另计。 |

### 曾比较或查阅的候选方案

以下是调研和对照项，不能据此判断已安装、使用了权重或成为运行依赖。

- [Breeze-TTS 代码](https://github.com/breezeblue-ai/breeze-tts/blob/main/LICENSE) 是 Apache-2.0。[Breeze-TTS-2 模型](https://huggingface.co/BreezeBlue/Breeze-TTS-2/blob/main/LICENSE) 采用自己的研究与非商用协议。另查阅 [Breeze-TTS-2.cpp](https://github.com/HoppouAI/Breeze-TTS-2.cpp) 和 [audio.cpp](https://github.com/0xShug0/audio.cpp)，项目代码列出 Apache-2.0。量化和转换版不能替代原模型许可。
- [VoxCPM](https://github.com/OpenBMB/VoxCPM)、[CosyVoice](https://github.com/FunAudioLLM/CosyVoice) 和 [BreezyVoice](https://github.com/mtkresearch/BreezyVoice) 的仓库代码采用 Apache-2.0。[IndexTTS](https://github.com/index-tts/index-tts/blob/main/LICENSE) 使用专门协议。[PilotTTS](https://github.com/AMAPVOICE/PilotTTS) 未核清可用条款。上述模型均不随项目发布。
- [noisereduce](https://github.com/timsainb/noisereduce) 为 MIT，[OpenCC](https://github.com/BYVoid/OpenCC) 为 Apache-2.0。[edge-tts](https://github.com/rany2/edge-tts/blob/master/LICENSE) 按文件分别适用 LGPL 与 MIT，其访问的网络服务另有条件。
- 上游资料中还出现 [ConvNeXt V2](https://github.com/facebookresearch/ConvNeXt-V2)、[rotary-embedding-torch](https://github.com/lucidrains/rotary-embedding-torch)、[E2-TTS](https://github.com/bfs18/e2_tts)、[fast-DiT](https://github.com/chuanyangjin/fast-DiT)、[RSSHub](https://github.com/DIYgod/RSSHub) 和 [NapCatQQ](https://github.com/NapNeko/NapCatQQ)。这些链接仅供追溯。这里没有引入这些项目的源码或分发授权，也无需为桌宠安装即时通讯框架。

## 作品与数据（严禁商用 · 侵权即删）

角色模型（`hazel/`）、7 类干声参考音（`voice/model/`）、Releases `v1.0-models` 微调权重及 `docs/images/`、`docs/media/` 中的演示媒体仅供非官方同人学习交流与技术演示，**严禁商用、付费售卖或冒充角色本人**。原始直播录播、完整商业翻唱、私人聊天和用户记忆未随仓库发布。不得把本项目的代码许可用于原角色形象与声音权益。**如涉及侵权或有任何异议，请提交 Issue 或联系维护者，确认后将第一时间彻底删除。**
