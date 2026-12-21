# 灰泽满本地语音服务与模型说明（GPT-SoVITS v5Dev）

> [!WARNING]
> **严禁商用 · AI 合成声明 · 侵权即删**：本目录下的参考音频及 Releases 中的微调权重均为非官方同人学习与技术演示用途，合成结果属于 **AI 合成语音，并非真实本人录音**。**严禁任何商业用途、付费售卖、冒充他人或违规生成内容**；原声音权益归相应权利人所有。**如涉及侵权或有任何异议，请提交 Issue 或联系维护者，确认后将第一时间彻底删除。**

## 目录内容

- `voice_server.py`：本机 `127.0.0.1:8766` 语音合成 HTTP 服务（支持 `/health` 与 `/tts`）。
- `opt_v5_engine.py` / `studio_clean.py`：v5Dev Midpoint8 推理封装与 48 kHz 零相位 `studio_pure_v2` 净化链（无人工 TD-PSOLA 变调）。
- `model/hazel_ref.wav` 与 `model/emotion_refs/*.wav`：7 类 BS-RoFormer 干声情绪参考音（`neutral / happy / playful / curious / gentle / soft_low / fierce`）。
- `model/emotion_refs.json` / `model/sovits_info.json`：情绪预设与模型元数据（已脱敏，使用相对路径）。

## 下载语音模型权重（GitHub Releases `v1.0-models`）

为避免大权重撑爆 Git 历史，微调权重托管在 Releases 中。请下载后放入 `voice/model/weights/` 目录：

- GPT 语调权重（Stage A，155 MB）：
  `https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5_expressive_gpt-e6.ckpt`
- v5Dev 声学权重（clean2，766 MB）：
  `https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/hazel_v5dev_lastmonth_clean2_e2_s1156.pth`

## 启动示例

需先自备 GPT-SoVITS v5 环境及官方预训练底模（`chinese-roberta-wwm-ext-large`、`chinese-hubert-base` 等），随后运行：

```powershell
python voice_server.py --host 127.0.0.1 --port 8766
```
