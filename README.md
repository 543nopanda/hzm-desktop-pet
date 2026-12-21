![灰泽满桌宠 · 原版短发实机画面](docs/images/cover.webp)

# 灰泽满桌宠

非官方同人项目。让角色随鼠标转头、眨眼、切换表情，并通过本地桥接与对话模块联动。

**图中是维护者本机的效果。** 本仓库公开了可以独立运行的渲染核心、发束模拟、眼镜、透明舞台和 Bot 接口。公开包使用原创校准人偶「潮汐」，便于没有角色授权素材的开发者检查动作。灰泽满原画、完整模型、语音、歌曲、私有记忆及本机配置未随仓库发布。

[快速试用](#快速试用) · [透明输出](#透明输出) · [技术说明](docs/design.md) · [本地新增功能与借鉴来源](docs/local-integrations.md) · [引用和许可核对](THIRD_PARTY.md) · [参与开发](CONTRIBUTING.md)

## 本机效果

![灰泽满原版短发的侧转、眨眼和半眯眼](docs/images/expressions.webp)

演示统一使用最早的短发与单侧螺旋马尾。从左到右分别是转头浅笑、单眼眨眼和半眯眼。左右转头上限为 25°。发束从固定扎点起，根部、中段和发梢依次响应，停下时逐渐回正。

![灰泽满原版短发，银白下半框眼镜的左转、正面和右转](docs/images/glasses.webp)

银白下半框贴合眼眶，转头时鼻桥和镜片随角度变化。眼镜、眨眼与视线相互独立。

## 快速试用

下载并解压仓库，双击 [web/index.html](web/index.html) 即可在现代桌面浏览器预览。无需账号和摄像头。页面不会自动向 Bot 发消息。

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

只有启用此参数才会出现聊天框。输入会交给你选择的模块。该模块可能写入记忆或访问模型服务，先确认其隐私设置和计费方式。这里没有内置模型、聊天记录或共享密钥。

## 开发和测试

| 文件 | 内容 |
| --- | --- |
| [mesh.js](web/mesh.js) | UV 网格、透明边缘处理、WebGL 2 与 Canvas 2D 绘制 |
| [locks.js](web/locks.js) · [runtime.js](web/runtime.js) | 发束截面、弧长取样、分段弹簧与高光 |
| [optics.js](web/optics.js) · [avatar.js](web/avatar.js) | 眼镜投影与手绘校准人偶 |
| [pose.js](web/pose.js) · [studio.js](web/studio.js) | 交互、动作、姿态编码与回放 |
| [serve.py](serve.py) · [studio_link.py](studio_link.py) | 回环服务与透明网页源 |
| [bot_adapter.py](bot_adapter.py) | 可选文字对话适配器 |

```sh
node tests/geometry.cjs
python -m unittest discover -s tests -v
```

几何测试覆盖 165 个姿态采样和 1,127,280 个三角形。接口测试使用本地模拟模块，检查输出、清空、错误数据、来源限制与可选聊天。更多内容见 [技术说明与本机实验](docs/design.md)。

## 本机完整工程能力与最新迭代

完整工作区在 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 之上搭建了一套集渲染、情绪状态机、心情互动、语音合成、记忆检索和翻唱伴唱于一体的本地桌宠系统。公开仓库仅分发可独立运行的渲染核心、透明舞台、校准人偶和通用 Bot 接口；私有美术、角色模型、音频、权重、歌单和用户记忆均保留在本机。

### 1. 角色渲染、发束物理与舞台配饰
- **双渲染后端**：默认 WebGL 2，支持 `?renderer=canvas` 无缝回退至 Canvas 2D。
- **122 段弧长发束弹簧**：支持原版短发、长发与双马尾（公开演示统一使用短发），头颈与衣领联动，左右转头限幅 `±25°`，眨眼时高光随眼睑裁切。
- **光学眼镜与录音室话筒挂件**：银白半框/全黑大框眼镜独立于眨眼与视线；伴唱模式配备按真实物理拓扑（斜向悬臂、铰链旋钮、防震架、四根交叉弹性悬绳、电容麦身、防喷罩及 XLR 屏蔽线缆）绘制的录音室电容话筒挂件。

### 2. 多拍表情时间轴与音节微表情（SoulLink 启发）
- 参考 [SoulLink Emotion SDK](https://github.com/nanlingyin/soullink-emotion-sdk) 的连续三维 **VAD（愉悦度 / 唤醒度 / 支配度）** 状态机，融合语义向量、词语规则与时间衰减惯性。
- 将回复按约 10 字子句切分为多拍情绪时间轴，配合防单调递进策略与音频就绪回调（`onReady`）同步触发，解决句中切换表情卡在首拍的问题。
- 说话期间叠加音节级眉眼微动、自然扫视与头部微倾；减少对话中突兀的 `smug`（得意侧目）自动触发，优先使用更自然的 `tease` / `wink` 等表情。

### 3. 心情系统、BGE 语义打分与分级「炸毛」模式
- **持久化心情值（`0–100`）**：随聊天态度与「投喂绿冻」互动实时变化，30 分钟半衰回落至基线 `62`。
- **本机 BGE 语义情绪打分**：复用本机 `BAAI/bge-small-zh-v1.5` 锚点区分隐性善意、反讽陷阱与恶意吐槽，避免单纯关键词误判。
- **概率性表情答应机制**：主动请求角色做表情时，按当前心情概率性答应或傲娇拒绝（心情好时几乎必答应，心情差时拒绝并要求哄哄或投喂）。
- **无脏话可爱「炸毛」吐槽（支持自动分级触发）**：基于真实直播语料整理的非粗口口癖（如 `活了 / sm / wqndyd / 怎么这么区 / 闹麻了 / 真服了`），除手动开关外，心情 `< 38` 自动进入**轻炸毛**（`mild`）、`< 20` 自动进入**全开炸毛**（`full`），并联动 `fierce` 声线与 `angry / pout / half` 表情时间轴。

### 4. 本地高相似度语音克隆与原生干声训练（GPT-SoVITS v5Dev）
- **7 类 BS-RoFormer 干声情绪参考**：覆盖 `neutral / happy / playful / curious / gentle / soft_low / fierce`（其中 `fierce` 为严厉吐槽原声，`curious` 为真实句尾上扬问句），每类配置独立语速、温度、片段间隔与 CFG，并对网语缩写做仅限语音端的发音归一化。
- **48 kHz 零相位 `studio_pure_v2` 净化链**：`DeepFilterNet3`（关闭 `post_filter` 避免金属电音）+ 100% 零相位 `sosfiltfilt` EQ + 前置轻压缩 + 动态高频去气声 + 深门控压底噪，彻底消除直播 BGM 渗透与沙沙底噪。
- **真实素材原生重训（彻底关闭人工 TD-PSOLA 变调）**：针对人工拉高音高容易发尖失真的问题，从 9 场直播共 **1,445 条**候选切片经 **ERes2NetV2 声纹提纯 + BS-RoFormer 干声分离**产出 **961 条（48.68 分钟）**纯灰泽满独白；结合 F0 轮廓校准还原真实疑问尾音 **`？`（`7 → 34`）** 与强情绪 **`！`（`2 → 406`）**，并对 **369 条**高表现力真声在 GPT 阶段做 2× 加权：
  - **Stage A（已完成并选型）**：重训原生表达版 `v5 GPT`（`hazel_v5_expressive_gpt-e6.ckpt`，10 轮导出 `e4/e6/e8/e10`），彻底移除人工 TD-PSOLA 变调；纯 `studio_pure_v2` 评测下 `mean_ref=0.7045`、`mean_cent=0.8523`、`mean_cps=5.46`、`mean_hnr=17.6`（`neutral HNR=19.7`、`fierce ref=0.7700 / cent=0.8981 / span=11.0st`、`curious cps=4.63 / ref=0.7481`），听感自然无失真。
  - **Stage B（本机训练中）**：在同一 961 条 BS-RoFormer 干声扩展集上从 `clean2` 温和续训 `v5Dev` 声学模型（VITS/CFM，2 轮），完成后继续对比 `clean2 / e1 / e2` 择优部署。

### 5. AI 翻唱歌单伴唱与干声口型驱动
- 本机歌单精简保留 **35 首**最终成片版翻唱（13 首精选单曲 + 22 首全专）。
- 预计算使用 **HTDemucs** 分离干声/伴奏，再用 **Parselmouth** 按 25 Hz 提取张口、圆唇、展唇、真实 F0 高音用力与鼓点节拍曲线，实现前奏/间奏精确闭嘴、高音用力眯眼、动情脸红与随节拍自然摇晃（伴唱期间屏蔽 `awestruck` 闪亮期待表情）。

### 6. 记忆检索与角色语料蒸馏
- 衔接 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 的会话记忆与长期记忆，通过本机 BGE 服务提供 512 维向量检索（不依赖云端 embedding）。
- 配合离线 `persona-pipeline` 对真实直播转写语料做去幻觉、去水词、复核提纯与行为归纳。

### 同步约定与开发记录
- 仓库后续将随本机功能改动同步更新文档与公开层实现。
- 完整的模块边界、引用来源与非商用许可核对见 [Antigravity 记录与原工程交叉核对表](docs/local-integrations.md) 和 [第三方来源清单](THIRD_PARTY.md)。

## 许可与来源

- 原创程序按 [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0) 提供，可在许可用途内使用、修改和分享。分发时须附上条款或链接及 Required Notice。条款另列了特定机构获准的用途。这是带用途限制的可读源码项目。
- 原创说明文字按 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 分享，可署名、标注修改后非商业转载和改编。代码示例按程序许可。
- 角色、插图和第三方材料另计。详见 [LICENSE](LICENSE) 和 [第三方来源清单](THIRD_PARTY.md)。本项目与原作者及各上游无官方隶属关系。
