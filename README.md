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

## 本机开发记录

完整工程在 [Hzm-AI-Bot](https://github.com/MureasAm/Hzm-AI-Bot) 接口之上衔接记忆，参考 [Live2D-AutoRig](https://github.com/InariNGT-Ofiicial/Live2D-AutoRig) 的头部与发束思路，以及 [SoulLink Emotion SDK](https://github.com/nanlingyin/soullink-emotion-sdk) 的连续情绪设计。本地还试验过 GPT-SoVITS 语音、分段表情、心情互动、语音净化、歌曲口型和节拍联动。详见 [Antigravity 记录与原工程交叉核对表](docs/local-integrations.md)，其中区分了实际使用、参考和候选方案。

## 许可与来源

- 原创程序按 [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0) 提供，可在许可用途内使用、修改和分享。分发时须附上条款或链接及 Required Notice。条款另列了特定机构获准的用途。这是带用途限制的可读源码项目。
- 原创说明文字按 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 分享，可署名、标注修改后非商业转载和改编。代码示例按程序许可。
- 角色、插图和第三方材料另计。详见 [LICENSE](LICENSE) 和 [第三方来源清单](THIRD_PARTY.md)。本项目与原作者及各上游无官方隶属关系。
