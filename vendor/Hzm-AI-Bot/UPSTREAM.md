# Hzm-AI-Bot 来源

基于 [MureasAm/Hzm-AI-Bot 的 fd1ff93](https://github.com/MureasAm/Hzm-AI-Bot/tree/fd1ff932c6f31a272e8174e6d1ae1f027d4c3707)，保留 [MIT 原文和署名](LICENSE)。选取 persona 和 src/plugins/chatbot。桌宠调用对话核心，不启动 QQ 适配器、群聊或消息推送。不包含作者账户或任何用户的历史记忆。

本项目在该版本基础上做了以下调整。

- 调整 chatlog、memory、session_memory 的字符串写法以兼容 Python 3.11。配置和 gemini_native 支持 Google 原生接口及推理选项。
- 直播语料由 414 条扩展到 422 条，词条由 36 条扩展到 38 条，更新检索关键词。为语料和 5 则核心故事附加 512 维本地 BGE 向量。保留上游原始向量，使用 02-Chat 时读取 local-bge 文件。
- 桌宠的本地服务、情绪分析、心情决策、语音与口型联动在仓库根目录的 bridge、voice 和 hazel 中维护。用户的短期记忆、长期记忆与当前心情在首次使用后生成。

- Mac 启动脚本通过 `HZM_BOT_DATA` 指定本机记忆和日志目录。随包的人格资料、参考资源及检索索引仍从发布目录读取。未指定时继续使用原有目录。

上游 MIT 许可继续适用。角色、直播内容、音频及第三方资源按各自的授权范围使用，详见 [第三方说明](../../THIRD_PARTY.md)。
