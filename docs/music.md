# 网页翻唱与本地歌单

双击 [网页](../hazel/haizawa_mitsuru_live2d.html) 后在「翻唱」面板导入自己有权使用的音频。公开仓库和公开整合包不含完整歌曲。

如需固定歌单，把音频放在 `bridge/music/`，在 `bridge/covers_playlist.json` 以 UTF-8 保存以下结构。

```json
{
  "tracks": [
    {"id":"song01","title":"我的歌","group":"精选单曲","mood":"warm","path":"music/song01.mp3"}
  ]
}
```

ID 使用英文字母、数字、下划线和短横线，每首唯一。文件名相对 bridge 目录，支持 mp3、wav、m4a、flac、ogg，实际解码由浏览器决定。有预计算口型的曲目可配套 `bridge/covers_lipsync/song01.json`。没有曲线也可以直接导入音频。

运行根目录 **04-Music.cmd**，在浏览器打开 [翻唱控制台](http://127.0.0.1:8767/)，点选曲目播放。可访问 [歌曲列表](http://127.0.0.1:8767/covers) 看哪些文件被识别。这个入口不启动对话或语音服务。若已运行 **02-Chat.cmd**，直接使用它提供的网页，两者同用 8767。结束时按 Ctrl+C。
