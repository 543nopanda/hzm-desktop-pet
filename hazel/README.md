# 灰泽满完整 Live2D 网页模型与分层源文件

> [!WARNING]
> **严禁商用 · 侵权即删声明**：本目录下的角色模型、分层贴图与相关素材仅供非商业学习交流与同人技术演示，**严禁任何形式的商业用途、付费售卖、二改牟利或冒充角色本人**。原角色形象与相关权益均归相应权利人所有；**如涉及侵权或有任何异议，请提交 Issue 或联系维护者，确认后将第一时间彻底删除。**

## 目录说明

- `haizawa_mitsuru_live2d.html`：已打包的单文件完整网页模型，用现代桌面浏览器双击即可离线预览（含 24 组表情、10 组动作、三款发型、发束物理、光学眼镜与伴唱话筒挂件）。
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
