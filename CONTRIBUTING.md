# 参与开发

1. 阅读 [许可范围](LICENSE) 和 [上游清单](THIRD_PARTY.md)，确认你有权贡献涉及的代码、文档和图片。
2. 在独立分支修改。用 `node tests/geometry.cjs` 检查左右极位、组合角、网格翻折、发束回弹与舞台包。安装依赖后运行 `python -m unittest discover -s tests -v` 复测接口。
3. 在 WebGL 2 和 `?renderer=canvas` 模式各检查一次回正、透明边缘、镜片、换向和窗口缩放。对照图请使用自有素材或仓库自带的校准人偶。
4. 每次修改核对根 README 和子目录说明，入口、依赖、发布内容或交互变动同步更新。按 [正式桌宠构建](hazel/README.md) 在干净副本复测。提交前检查 `git diff --cached --stat` 与 `git diff --cached --check`。不要加入配置、用户标识、聊天、未经授权的音频和模型、额外生成页面、工作目录或本机绝对路径。
5. 在合并请求中说明变化和验证结果。外部依赖请列明版本、来源和许可。原创贡献按 [LICENSE](LICENSE) 的相应许可提供，第三方材料按各自原条款处理。
