# 灰泽满完整 Live2D 网页模型与分层源文件

> [!WARNING]
> **严禁商用 · 侵权即删声明**：本目录下的角色模型、分层贴图与相关素材仅供非商业学习交流与同人技术演示，**严禁任何形式的商业用途、付费售卖、二改牟利或冒充角色本人**。原角色形象与相关权益均归相应权利人所有；**如涉及侵权或有任何异议，请提交 Issue 或联系维护者，确认后将第一时间彻底删除。**

## 目录说明

- `haizawa_mitsuru_live2d.html`：已打包的单文件完整网页模型，用现代桌面浏览器双击即可离线预览（含 24 组表情、10 组动作、三款发型、发束物理、光学眼镜与伴唱话筒挂件）。
- `ui/`：完整 Live2D 模型分层贴图（`layers/`、`hd/`）、参数与清单（`manifest.json`、`fringe.json`）及全部渲染/物理/交互源代码（`.js` / `.css` / `.html`）。
- `build_ui.py`：由 `ui/` 重新打包生成 `haizawa_mitsuru_live2d.html` 的构建脚本。
- `build_desktop.py`：由 `ui/` 生成桌面透明窗口资源（`portrait.html` / `portrait.js`）的构建脚本。

> 如果只想直接双击使用桌面透明宠物（免装环境），请前往仓库 Releases 下载 Windows 整合包 **`hzm-desktop-pet-v1.0-win64.zip`**（解压双击 `灰泽满桌宠.exe` 即可运行）。
