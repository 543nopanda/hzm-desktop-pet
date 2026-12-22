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
py -3.11 package_windows.py --electron local/electron --out hzm-desktop-pet-v1.2.0-win64.zip --with-weights
~~~

按 F2 打开「桌面 → 微调大小」可设置 60% 到 200% 的缩放。测试时请区分 Windows 的显示缩放与角色自身的大小。完成上面的桌面构建和依赖安装后，可在仓库根目录测试 125% 显示缩放下的连续拖动、输入框、画布和控制台。

~~~powershell
node --test tests/desktop.cjs tests/window-layout.cjs
& .\hazel\desktop\node_modules\electron\dist\electron.exe tests/drag-native.cjs --self-test --force-device-scale-factor=1.25
~~~

## 桌宠唱歌（试装分支）

在 F2 的「唱歌」页或右键菜单里打开歌单，也可输入 `/唱歌` 或 `/点歌`。支持多选导入，固定歌单和干声曲线按[本地歌单说明](../docs/music.md)准备。唱歌与语音回复可独立使用。控制台收起后，透明窗口继续播放和驱动口型。

构建后在仓库根目录运行。最后一条命令在隐藏窗口里用临时合成的单声道测试音验证导入、实时口型、切歌、错误恢复与聊天，播放全程静音。

~~~powershell
npm --prefix hazel/desktop start -- --sing
node --test tests/music-library.cjs tests/singer.cjs
& .\hazel\desktop\node_modules\electron\dist\electron.exe tests/singing-native.cjs --self-test --mute-audio
~~~

## 聊天窗口（试装分支）

保留角色下方的快捷输入。点气泡、右键选「聊天记录」或在人物窗口按 F4，可打开独立窗口。网页点「对话 → 聊天记录」。两边用同一组 `desktop/chat.html`、`chat.css`、`chat.js`。小满的头像取自原版短发模型。用户默认头像为 `desktop/lvdong.webp`，桌宠读取原动图，单文件网页内嵌一份。`ui/hd/jelly.png` 仅用于衣服上的挂件。两端的笑脸菜单都可以插入 😅「流汗黄豆」。裁切后的个人头像只交给本机存储。聊天接入与隐私说明见[主说明](../README.md#文字对话)。

~~~powershell
py -3.11 hazel/build_ui.py --chat
py -3.11 hazel/build_ui.py --chat --check
py -3.11 hazel/build_desktop.py
py -3.11 hazel/build_desktop.py --check
py -3.11 -B -m unittest discover -s tests -p test_conversation.py
node --test tests/studio-history.cjs tests/chat-history.cjs
~~~

双击 `hazel/preview/Hazel-chat.html` 可直接打开聊天窗口。浏览器按地址或文件路径缓存最近最多 200 轮完整问答和草稿。用同一份 `02-Chat.cmd` 启动的[本机网页](http://127.0.0.1:8767/#chat)与桌宠共享记录。关闭本机服务后，桌宠可以只读浏览该目录里已有的默认账号记录。模型仍用原来的上下文长度。

## 试戴帽子

在 `feat/hat-hair-styling` 分支的仓库根目录执行以下命令。离线页面只需要 Python 和浏览器。

~~~powershell
py -3.11 hazel/build_ui.py --fitting
py -3.11 hazel/build_ui.py --fitting --check
py -3.11 hazel/build_ui.py --cream
py -3.11 hazel/build_ui.py --cream --check
~~~

打开 `hazel/preview/Hazel-fitting.html`，默认原版短发戴浣熊贝雷帽。通常会循环播放「转头与回摆」，系统启用减少动态效果时可手动播放。可在「演出 → 造型」暂停比较三种发型。用网址参数 `?hat=none`、`?hat=beret` 或 `?hat=raccoon` 指定帽型。普通入口仍默认不戴帽。透明舞台和控制页需使用同一版。

打开 `hazel/preview/Hazel-cream.html`，默认穿奶油白裙，使用「裙摆」镜头。右上角可切「全身」看白袜和鞋。普通页面也能在「演出 → 造型」里换装，或加 `?outfit=cream&view=full`。换回原版制服时，白裙专用的两个远镜头会回到「半身」。切换服装会保留发型、帽子、眼镜和暂停的动作进度。

已完成上面的 Windows 构建后，可在根目录单独启动试装桌宠。试装入口打开「装扮」，衣帽、窗口位置和缩放单独保存。F2 可再次打开控制台，也可以右键人物选「服装」。

~~~powershell
node tests/hat-geometry.cjs
node tests/cream-geometry.cjs
& .\hazel\desktop\node_modules\electron\dist\electron.exe .\hazel\desktop --fitting --controls
~~~

两款帽子和猫耳互斥，可搭配眼镜、发夹。用「不戴帽」恢复原发顶。浣熊头贴图 `ui/wear/raccoon.png` 由用户提供的动物照片参考生成，再按角色画风绘制。浣熊帽身、环尾和夜蓝贝雷帽在 `ui/` 内用曲线和网格绘制。构建时将素材内嵌到离线页面和桌宠，无需联网获取图片。

奶油白裙使用提供的「官设 1.5 · 樱桃奶油小蛋糕」透明立绘。服装网格只取领口以下的衣装和四肢，脸、发型与颈部阴影仍由原模型驱动。领结随胸口轻摆，手臂分别响应肩肘关节，裙摆跟随腰部转动，鞋底固定。立绘与配乐仅用于本地试装，公开分发前须另行核对授权。页面和桌宠都不带演示视频的配乐。
