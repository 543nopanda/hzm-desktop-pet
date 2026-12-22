# 潮汐 · 桌宠框架校准示例

要用灰泽满请看 [主安装指南](../README.md) 和 [灰泽满桌宠源码](../hazel/README.md)。本目录演示另一套精简窗口，使用原创校准人偶「潮汐」、五个表情和端口 8768。下文仅适用于这个开发示例。

## 安装和启动

在 Windows 上安装 Node.js 22.12 或更新的兼容版本和 npm。建议使用 Node.js 24。在仓库根目录打开 PowerShell 后运行以下命令。

```powershell
Set-Location desktop
npm.cmd ci --ignore-scripts
npm.cmd run install-runtime
npm.cmd start
```

前两条 npm 命令只需要在首次安装或更新依赖时执行。安装会下载锁文件里的依赖和 Electron 运行时，首次下载需要能访问 npm 和 GitHub Releases。之后在本目录运行 `npm.cmd start` 即可。若只想预览动作，可离线打开 [网页](../web/index.html)。

## 日常操作

| 操作 | 结果 |
| --- | --- |
| 将鼠标移到窗口外 | 角色继续朝光标方向看。右键可关闭视线跟随。 |
| 左键拖动角色 | 移动窗口。透明部分可以点击下面的桌面。 |
| 右键点角色 | 切换表情、眼镜、置顶与四档大小，或回到主屏右下角。 |
| Ctrl + 滚轮 | 在角色上每次调整 5 个百分点，范围 60% 到 200%。窗口获得焦点后按 Ctrl + 0 恢复 100%。 |
| 在输入框按回车 | 提交本条文字。用中文输入法选字时不会提交。 |
| 点击回复 | 切回输入。上一条回复与输入共用一处，较长的回复可以滚动。 |
| 输入时出现绿点 | 已有新回复，按 Esc 暂时收起草稿查阅。点击回复可继续编辑。 |
| 右键选择退出或按 Alt+F4 | 关闭窗口。单独启动的 Python 服务需在原终端按 Ctrl+C 停止。 |

## 可选对话

公开版无需联网即可显示角色。若要聊天，需要按照[对话接口说明](../docs/design.md#对话接口)准备自己的模块和 Python 环境。用另一个终端在仓库根目录运行以下命令，将 `my_local_core` 替换为实际的模块名。

```powershell
python serve.py --port 8768 --bot-module my_local_core --user-id desktop-test
```

只有提交文字才会向本机 `127.0.0.1:8768` 查询服务标识和聊天状态。未就绪时保留原文。标识检查只是为了减少误投，无法鉴别恶意本地进程。启用模块前请确认其网络、日志、费用与记忆设置。

## 隐私与自测

- 鼠标坐标用于视线和拖动。窗口只从自身画布读取透明度，未采集屏幕、摄像头或麦克风。
- 窗口把位置、大小、眼镜和偏好写入 `%APPDATA%\HzmPetLab\layout.json`。对话不会写入布局文件。外接服务可以有自己的存储。
- 在仓库根目录运行 `node --test tests/desktop.cjs tests/window-layout.cjs` 检查服务未开启、端口上的其他程序、中文消息和异常响应。测试在进程内模拟 HTTP，不连接真实账号。
- [安装依赖与许可](../THIRD_PARTY.md#桌面安装依赖) · [本机扩展](../docs/local-integrations.md) · [返回项目](../README.md)
