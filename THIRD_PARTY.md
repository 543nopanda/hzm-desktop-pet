# 上游项目、参考与非商用范围

下表分别说明公开仓库、个人本地工程和早期实验。链接尽量固定到检查的提交。非商业使用和重新分发是两个问题。代码许可不自动覆盖模型权重、角色、画师作品、歌曲、声音、聊天数据、训练集或商标。

## 聊天头像与帽饰

聊天窗口的默认用户头像使用项目维护者提供的樱桃奶油绿冻动图 `lvdong_wobble_transparent.webp`，在仓库中原样保存为 `hazel/desktop/lvdong.webp`。单文件网页内嵌同一份动图。小满的头像来自原版模型。浣熊帽头部参照用户提供的动物照片绘制，详见[素材说明](hazel/README.md#试戴帽子)。素材保留原作者的权利，另行分发前请核对许可。

## 奶油白裙

奶油白裙来自维护者提供的灰泽满「官设 1.5 · 樱桃奶油小蛋糕」透明立绘。网页、桌宠和分层源码使用领口以下的衣装与四肢贴图（`hazel/ui/wear/cream.png`），保留原角色和绘制者的权利。仅供本项目非商业同人交流，其他用途请另行确认权利人的许可。未附原始全身立绘或演示配乐。

## 公开版

自有网格、发束曲面、光学配饰、校准人偶、浏览器界面、桌宠窗口和本地桥接按 [LICENSE](LICENSE) 提供。浏览器预览使用原生 Canvas 2D 和 WebGL 2。随仓包含灰泽满网页模型和 Hzm-AI-Bot 子集。没有捆绑 Cubism SDK 或原生 Cubism 模型。

| 项目 | 用在哪里 | 非商业使用与分发条件 |
| --- | --- | --- |
| [python-websockets/websockets](https://github.com/python-websockets/websockets/blob/52b100c233e58fd063a744d3eb0ad642ed2c10cc/LICENSE) | 用户安装的可选回环通信库 | BSD-3-Clause 允许非商用。再分发时保留声明与免责声明，未经许可不得以作者名义背书。 |
| [MureasAm/Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot/tree/fd1ff932c6f31a272e8174e6d1ae1f027d4c3707) | 含 chatbot 和 persona 的适配版本，详见 [变更](vendor/Hzm-AI-Bot/UPSTREAM.md) | 保留 [MIT 版权与许可](vendor/Hzm-AI-Bot/LICENSE)，不附用户历史。 |
| [Electron 45.8.2](https://github.com/electron/electron/blob/v45.8.2/LICENSE) | 透明桌宠、托管本地页面、原生菜单和鼠标坐标。Windows 整合包附带运行时和原许可文件。 | MIT 允许非商用。版权归 Electron contributors 和 GitHub Inc.。若分发运行时，应保留其 LICENSE，另核对随附的 LICENSES.chromium.html、编解码器等第三方条款。Git 源码不包含运行时。 |
| [Playwright](https://github.com/microsoft/playwright/blob/ba4fc3602541909f603dd18c3eef8d82c4935b81/LICENSE) | 开发期间驱动浏览器检查界面与采集截图 | Apache-2.0 允许非商用。未打包浏览器或驱动，分发依赖时另查 NOTICE 和对应条款。 |

### 桌面安装依赖

[包清单](desktop/package.json) 和 [锁文件](desktop/package-lock.json) 固定安装版本、下载来源和完整性摘要。以下是对锁定版本的归类。浏览器预览无需这些包。分发安装好的副本时仍须检查实际安装包所带的许可、版权文本、上游 NOTICE 及原生依赖。

| 包 | 用途 | 许可 |
| --- | --- | --- |
| [@electron/get](https://github.com/electron/get/blob/main/LICENSE)、`@electron-internal/extract-zip`、`env-paths`、`debug`、`ms`、`progress`、`undici`、`undici-types`、`@types/node` | 下载、解压、网络访问、诊断及类型支持 | MIT。允许非商用，再分发时保留相应版权及许可。 |
| `graceful-fs` | 缓存文件访问 | [Blue Oak 1.0.0](https://blueoakcouncil.org/license/1.0.0)。允许非商用，转交副本应附条款或链接。 |
| `semver` | 版本解析 | [ISC](https://opensource.org/license/isc-license-txt)。允许非商用，保留版权与许可声明。 |
| `sumchecker` | 校验下载内容 | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)。允许非商用，分发时按条款保留声明及适用的 NOTICE，并标明修改。 |

### 形变、投影与制作参考

| 项目 | 实际关系 | 许可核查 |
| --- | --- | --- |
| [InariNGT-Ofiicial/Live2D-AutoRig](https://github.com/InariNGT-Ofiicial/Live2D-AutoRig/blob/8071277613d6ec977ab408c37d2af8df3c949290/LICENSE) | 参考分束、九向转头、发根约束和发梢滞后。本项目在运行时计算截面和弹簧 | 链接版本 MIT，允许非商业使用。[早期参考提交](https://github.com/InariNGT-Ofiicial/Live2D-AutoRig/commit/6965e9813f7a0f0501b0d70deb44caebd8fe0dfd) 未核实独立许可，未复制该版本源码。 |
| [Talking Head Anime 4 demo](https://github.com/pkhungurn/talking-head-anime-4-demo/blob/320640116abd604de22d7b56faec85b4d95770e0/LICENSE) | 姿态联动概念参考 | 示例代码 MIT，可非商用。未使用或发布预训练模型。 |
| [psd2live](https://github.com/tsunehimatoi/psd2live/blob/bfadd8343774d5b6208146060c4fa175d84a0f4f/LICENSE) | 本地分层与导出工具研究 | GPL-3.0 允许非商用。未将其代码或衍生版本并入本仓库。 |
| [langcore-live2d-studio](https://github.com/Misakago/langcore-live2d-studio/blob/36eaabf35673c76fad0c324110a6d3ad906b1af7/LICENSE) | 早期制作方案对照 | AGPL-3.0 允许非商用。修改版网络服务还有对应源码义务。未集成。 |
| `Ariakage/live2d-agent-kit` | 早期前倾算法对照，保留原项目名供追溯 | 原仓库和许可证地址核查时均返回 404。授权未核实，未收录其实现。 |
| [VTube Studio Public API](https://github.com/DenchiSoft/VTubeStudio/blob/edc695a39ebc99b740c5898b519bb529a7cff6eb/LICENSE) | 历史互操作实验。当前保留通用透明网页输出 | API 仓库 MIT 允许非商用，仅限其覆盖的内容。本仓库没有捕捉入口，不包含 VTube Studio 应用。 |
| [Live2D Cubism](https://www.live2d.com/en/sdk/license/) | 了解制作流程与概念 | 软件、SDK 和内容各自适用相应协议。未使用 SDK 驱动公开演示，不提供可导入的原生模型。 |

GPL 与 AGPL 代码可用于非商业用途，但受其管辖的再分发不能随意附加非商业限制。请分别查阅 [GPLv3](https://spdx.org/licenses/GPL-3.0-only.html) 与 [AGPLv3](https://spdx.org/licenses/AGPL-3.0-only.html)。

## 本地开发记录中的其他组件

完整清单见 [本机扩展、参考实现与功能沿革](docs/local-integrations.md)，涵盖情绪引擎、心情交互、检索、语音、降噪、模型评估与歌曲口型。

本地工程与 Antigravity 的开发记录交叉核对后整理如下。这里只记录角色和边界，本次使用的预训练资源与下载源见 [语音安装](voice/README.md)。开发工具及其工作区没有作为项目内容上传。

| 项目 | 用途 | 许可核查 |
| --- | --- | --- |
| [nanlingyin/soullink-emotion-sdk](https://github.com/nanlingyin/soullink-emotion-sdk/blob/02cd75ac0a085a87d84d1a885f1b33eca8742d53/LICENSE) | 启发本地连续情绪状态与表情、语音联动 | Apache-2.0 允许非商用。未引入 SDK 源码，本项目情绪引擎在 bridge/vad_emotion.py。 |
| [nanlingyin/SoulLink_Live2D](https://github.com/nanlingyin/SoulLink_Live2D) | 相关方案调研 | 未核实主仓库许可。不能用同作者 SDK 的许可代替，未收录。 |
| [BAAI/bge-small-zh-v1.5](https://huggingface.co/BAAI/bge-small-zh-v1.5) | 本机中文语义向量与相似度检索 | 模型卡标 MIT，可非商用。附角色语料与索引，BGE 权重由 FastEmbed 下载。 |
| [RVC-Boss/GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS/blob/04a44eb977586645f33594b72af13a035a2056c6/LICENSE) | 本机语音服务实验 | 仓库代码 MIT 允许非商用，第三方底模、音色和录音需独立确认。 |
| [3D-Speaker](https://github.com/modelscope/3D-Speaker/blob/main/LICENSE) | GPT-SoVITS 随附的 ERes2NetV2 用于本机说话人筛选和相似度评估 | 该实现注明 Apache-2.0，可非商用。未提供声纹或权重。 |
| [PyMSS](https://github.com/pymss-project/pymss/blob/main/LICENSE) | 本地通过 RVC 工具目录调用，分离干声 | PyMSS 代码 MIT，版权归 KitsuneX07。BS-RoFormer 的模型文件单独判断，未收录。 |
| [RVC](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI/blob/81eed5e8f68b6bed1789f682fe78cdd324495afc/LICENSE) | 早期音色实验 | 项目 MIT 允许非商用。没有整合或分发权重。 |
| [Demucs](https://github.com/facebookresearch/demucs/blob/e976d93ecc3865e5757426930257e200846a520a/LICENSE) | 本地歌曲预处理，分离歌声与节奏 | 代码 MIT 允许非商用，音乐和权重独立审核。 |
| [BS-RoFormer / Music-Source-Separation-Training](https://github.com/ZFTurbo/Music-Source-Separation-Training/blob/main/LICENSE) | 本机干声情绪参考与训练切片去 BGM 分离 | 代码 MIT 允许非商用；分离权重与音频素材独立审核。 |
| [Parselmouth](https://github.com/YannickJadoul/Parselmouth/blob/20480a3f1783f969e56137bab2711e9e0b391c38/LICENSE) | 本机口型曲线工具估计音高和元音特征 | GPL-3.0 允许非商用，未包含该工具链。 |
| [imageio-ffmpeg](https://github.com/imageio/imageio-ffmpeg/blob/06bfcb1c45363066dea2c02ab0dda2999642d5a3/LICENSE) 与 [FFmpeg](https://ffmpeg.org/legal.html) | 开发机视频编码和格式转换 | 包装器 BSD-2-Clause。FFmpeg 取决于实际编译选项，常见为 LGPL 或 GPL。未分发二进制。 |

## 角色、模型、语音与演示媒体（严禁商用 · 侵权即删）

本次获准随项目提供自然对话版的 GPT 微调增量及[八段必要的短参考音](voice/model/natural/references.json)。其中 `tone`、`neutral`、`playful`、`soft_low`、`happy` 来自 [BV1rrsD6CEgg](https://www.bilibili.com/video/BV1rrsD6CEgg/)，`name`、`gentle` 来自 [BV13S19zBE7m](https://www.bilibili.com/video/BV13S19zBE7m/)，`fierce` 来自 [BV1SuyszEERf](https://www.bilibili.com/video/BV1SuyszEERf/)。短参考音用于本机合成，完整录音、训练集和声纹向量均未随增量分发。

灰泽满、原角色设计、原模型、声音权益及原作品的权利均归相应权利人所有。本仓库 `hazel/`、`voice/model/`、Releases `v1.0-models` 权重及 `docs/images/`、`docs/media/` 中的展示媒体仅供非官方同人学习交流与技术演示，**严禁任何形式的商业用途、付费售卖、二改牟利或冒充角色本人**（合成音频为 AI 合成语音，并非真实本人录音）。上述角色模型、声音参考与权重不适用本仓库代码和文档许可，未授予读者商用授权。**如涉及侵权或有任何异议，请提交 Issue 或联系维护者，确认后将第一时间彻底删除全部相关内容。** 使用第三方图片、声音或角色前请自行取得相应授权。
