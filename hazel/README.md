# 灰泽满完整 Live2D 网页模型与分层源文件

> [!WARNING]
> **严禁商用 · 侵权即删声明**：本目录下的角色模型、分层贴图与相关素材仅供非商业学习交流与同人技术演示，**严禁任何形式的商业用途、付费售卖、二改牟利或冒充角色本人**。原角色形象与相关权益均归相应权利人所有；**如涉及侵权或有任何异议，请提交 Issue 或联系维护者，确认后将第一时间彻底删除。**

## 目录说明

- `haizawa_mitsuru_live2d.html`：已打包的单文件完整网页模型，用现代桌面浏览器双击即可离线预览（含 25 组表情、10 组动作、三款发型、发束物理、光学眼镜与伴唱话筒挂件）。
- `ui/`：完整 Live2D 模型分层贴图（`layers/`、`hd/`）、参数与清单（`manifest.json`、`fringe.json`）及全部渲染/物理/交互源代码（`.js` / `.css` / `.html`）。
- `build_ui.py`：由 `ui/` 重新打包生成 `haizawa_mitsuru_live2d.html` 的构建脚本。
- `build_desktop.py`：由 `ui/` 生成桌面透明窗口资源（`portrait.html` / `portrait.js`）的构建脚本。

## Windows 构建

普通用户直接下载 [Windows 整合包](https://github.com/543nopanda/hzm-desktop-pet/releases)，参阅[完整操作](../README.md)。开发者在仓库根目录用 Python 3.11 和 Node.js/npm 运行以下命令。

~~~powershell
py -3.11 hazel/build_ui.py
py -3.11 hazel/build_desktop.py
npm --prefix hazel/desktop ci
npm --prefix hazel/desktop run install-runtime
npm --prefix hazel/desktop start
~~~

这套桌宠连接本机 8767。构建只生成网页和桌宠资源，启动聊天用根目录的 02-Chat.cmd。源代码根目录的 desktop 是独立校准示例。

打包前先审查 Git 跟踪清单，使用干净的 Electron 45.8.2 Windows x64 解压目录。从 Git 工作副本运行以下命令，目标 ZIP 须不存在。省略最后的参数可在首次设置语音时再下载两份权重。

~~~powershell
py -3.11 package_windows.py --electron local/electron --out hzm-desktop-pet-v1.4.0-beta.1-win64.zip --with-weights
~~~

按 F2 打开「桌面 → 微调大小」可设置 60% 到 200% 的缩放。测试时请区分 Windows 的显示缩放与角色自身的大小。完成上面的桌面构建和依赖安装后，可在仓库根目录测试 125% 显示缩放下的连续拖动、输入框、画布和控制台。

~~~powershell
node --test tests/desktop.cjs tests/window-layout.cjs
& .\hazel\desktop\node_modules\electron\dist\electron.exe tests/drag-native.cjs --self-test --force-device-scale-factor=1.25
~~~

## macOS 构建

直接试用请看 [Mac 使用说明](../macos/README.md)。从源码启动时，在仓库根目录使用 Python 3.11、Node.js 24 和 npm。普通预览不需要安装对话或语音依赖。

```sh
python3.11 hazel/build_ui.py
python3.11 hazel/build_desktop.py
npm --prefix hazel/desktop ci --ignore-scripts
npm --prefix hazel/desktop run install-runtime
npm --prefix hazel/desktop start
```

使用 Git 检出的干净副本制作试用包。先安装 Xcode 命令行工具，再从 [Electron 45.8.2](https://github.com/electron/electron/releases/tag/v45.8.2) 下载匹配本机的 darwin ZIP，保留原文件名并放到「下载」文件夹。在 Apple 芯片 Mac 用原生 arm64 终端，Intel Mac 在下方第一行改用 `arch=x64`。准备好上面生成的桌宠资源，输出文件应尚不存在。

```sh
arch=arm64
python3.11 hazel/build_ui.py --check
python3.11 hazel/build_desktop.py --check
python3.11 package_macos.py --arch "$arch" \
  --electron "$HOME/Downloads/electron-v45.8.2-darwin-$arch.zip" \
  --out "$HOME/Downloads/hzm-desktop-pet-v1.4.0-beta.1-macos-$arch.zip"
```

[打包脚本](../package_macos.py) 对照官方 SHA-256 和项目版本，写入图标、应用名和应用标识，逐层进行本机临时签名，将中文文件名标记为 UTF-8 并保留应用内的符号链接，使用 `ditto` 解压复测。试用包未经 Apple 公证。保留创建时的 ZIP，重新压缩可能影响文件权限和签名。

[Mac 检查](../.github/workflows/macos.yml) 在两种处理器上分别解压、核对签名和架构、启动桌宠、检查渲染、操作菜单并测试拖动和唱歌。服务检查使用临时用户目录和本机模拟的模型状态接口，验证配置、对话重启、离线历史和网页歌单。它不验证真实模型回答质量、云端权限、语音合成或从浏览器下载后的首次打开提示。

Mac 版本的 01、02、04 启动脚本放在 `macos/`。程序和服务共用 `~/Library/Application Support/HzmDesktopPet/`，不向应用包写入记忆和歌单。对话依赖使用独立 Python 环境，Intel 版单独选择带 x86_64 预编译包的 ONNX Runtime。

桌宠优先使用 WebGL 2。系统无法提供加速时会回退到 Canvas 2D，均衡和轻量模式会减少需要逐个裁剪的网格三角形。高清模式保留原有精度。可在「桌面 → 画质」中切换。

## 桌宠唱歌

桌宠与网页共用 `ui/vocal-gate.js` 的本地歌声检测。没有配套干声曲线时，以 40 毫秒为间隔读取中置和侧向频谱。当采样间隔超过 120 毫秒时，单独在静音分析通路保留最近 12 个间隔的频谱供下一次补读。检测器使用连续六帧的频谱统计量和十个隐藏单元，校准用的是本机对照曲目与合成信号。包内仅有通用数值系数，不含校准音频。暂停、拖动及切歌时重置检测，聊天语音仍使用独立的口型逻辑。

在 F2 的「唱歌」页或右键菜单里打开歌单，也可输入 `/唱歌` 或 `/点歌`。支持多选导入，固定歌单和干声曲线按[本地歌单说明](../docs/music.md)准备。唱歌与语音回复可独立使用。控制台收起后，透明窗口继续播放和驱动口型。

构建后在仓库根目录运行。最后一条命令在隐藏窗口里用临时合成的单声道测试音验证导入、实时口型、切歌、错误恢复与聊天，播放全程静音。

~~~powershell
npm --prefix hazel/desktop start -- --sing
node --test tests/music-library.cjs tests/singer.cjs
& .\hazel\desktop\node_modules\electron\dist\electron.exe tests/singing-native.cjs --self-test --mute-audio
~~~

## 聊天窗口

保留角色下方的快捷输入。点气泡、右键选「聊天记录」或在人物窗口按 F4，可打开独立窗口。网页点「对话 → 聊天记录」。两边用同一组 `desktop/chat.html`、`chat.css`、`chat.js`。小满的头像取自原版短发模型。用户默认头像为 `desktop/lvdong.webp`，桌宠读取原动图，单文件网页内嵌一份。`ui/hd/jelly.png` 仅用于衣服上的挂件。两端的笑脸菜单都可以插入 😅「流汗黄豆」。裁切后的个人头像只交给本机存储。聊天接入与隐私说明见[主说明](../README.md#文字对话)。

~~~powershell
py -3.11 hazel/build_ui.py --chat
py -3.11 hazel/build_ui.py --chat --check
py -3.11 hazel/build_desktop.py
py -3.11 hazel/build_desktop.py --check
py -3.11 -B -m unittest discover -s tests -p test_conversation.py
node --test tests/studio-history.cjs tests/chat-history.cjs
~~~

双击 `hazel/preview/Hazel-chat.html` 可直接打开聊天窗口。浏览器按地址或文件路径缓存最近最多 200 轮完整问答和草稿。用同一份 02 对话脚本启动的[本机网页](http://127.0.0.1:8767/#chat)与桌宠共享记录。关闭本机服务后，桌宠可以只读浏览该目录里已有的默认账号记录。模型仍用原来的上下文长度。

## 奶油白裙

桌宠按 F2 在「装扮 → 服装」里切换，也可右键人物选「服装」。网页可在「演出 → 造型」换装，或加 `?outfit=cream&view=full`。穿白裙后可选「裙摆」和「全身」镜头，换回制服时远镜头会自动回到半身。发型、帽子、眼镜及暂停的动作进度独立保留。

衣服使用官设 1.5 的衣装和四肢贴图，头发和脸仍由原模型驱动。领结、手臂与裙摆随动作摆动，鞋底固定。运行 `py -3.11 hazel/build_ui.py --cream` 生成试穿页，用 `node tests/cream-geometry.cjs` 检查衣装网格和镜头。

## 试戴帽子

在仓库根目录执行以下命令。离线页面只需要 Python 和浏览器。

~~~powershell
py -3.11 hazel/build_ui.py --fitting
py -3.11 hazel/build_ui.py --fitting --check
~~~

打开 `hazel/preview/Hazel-fitting.html`，默认原版短发戴浣熊贝雷帽。通常会循环播放「转头与回摆」，系统启用减少动态效果时可手动播放。可在「演出 → 造型」暂停比较三种发型。用网址参数 `?hat=none`、`?hat=beret` 或 `?hat=raccoon` 指定帽型。普通入口仍默认不戴帽。透明舞台和控制页需使用同一版。

已完成上面的 Windows 构建后，可在根目录单独启动试装桌宠。试装入口打开「装扮」，发型、帽子、窗口位置和缩放单独保存。F2 可再次打开控制台。

~~~powershell
node tests/hat-geometry.cjs
& .\hazel\desktop\node_modules\electron\dist\electron.exe .\hazel\desktop --fitting --controls
~~~

两款帽子和猫耳互斥，可搭配眼镜、发夹。用「不戴帽」恢复原发顶。浣熊头贴图 `ui/wear/raccoon.png` 由用户提供的动物照片参考生成，再按角色画风绘制。浣熊帽身、环尾和夜蓝贝雷帽在 `ui/` 内用曲线和网格绘制。构建时将素材内嵌到离线页面和桌宠，无需联网获取图片。
