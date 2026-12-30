# Third-Party Notices / 第三方开源声明

本包 `@dsh-gis/dsh-qwen-token-plan-allin`（千问 Token Plan 全能版，版本 `0.3.2`）以 **MIT** 许可发布（见根目录 [`LICENSE`](LICENSE)，Copyright (c) 2026 znlgis）。
本插件是社区第三方项目，**不是**阿里云 / 千问 / DeepSeek Harness 官方产品；文中提及的模型名、产品名与商标归各自权利人所有。

下面列出本包代码与知识的复用来源、许可与版权。所有上游项目均为社区第三方项目（非官方），均采用 MIT 许可；我们保留其版权与许可声明，并在此说明复用了什么、如何复用了它们。

## 1. 代码与知识复用总表

| 来源项目 | 版本 | 许可 / 版权 | 仓库 | 在本包中的复用方式 |
|---|---|---|---|---|
| `Fushena/dsh-qwen-token-plan-full` | `0.7.18` | MIT，Copyright (c) 2026 Fushena | https://github.com/Fushena/dsh-qwen-token-plan-full | **代码来源**：`lib/` 下多数模块移植/改编（见 §2） |
| `znlgis/dsh-qwen-image-generate`（`@dsh-gis/dsh-qwen-image-generate`） | `1.8.0` | MIT，Copyright (c) 2026 znlgis | https://github.com/znlgis/dsh-qwen-image-generate | **代码基线**：`src/` 媒体工具基座（见 §3） |
| `sh-lsy/dsh-qwen-media` | `1.2.2` | MIT，Copyright (c) 2026 SH | https://github.com/sh-lsy/dsh-qwen-media | **知识来源**：`skill/` 技能文档与参考（见 §4）；未复用其脚本代码 |
| `AppsGanin/dsh-qwen-subscription`（包名 `dsh-llm-qwen-subscription`） | `0.3.0` | MIT，Copyright (c) 2026 AppsGanin | https://github.com/AppsGanin/dsh-qwen-subscription | **设计参考，未复制代码**（见 §5） |
| `PaysNatal/dsh-qwen-mcp` | `1.2.0` | MIT，Copyright (c) 2026 PaysNatal | https://github.com/PaysNatal/dsh-qwen-mcp | **设计参考，未复制代码**（见 §6） |

对应许可全文文件：

- `Fushena/dsh-qwen-token-plan-full`：[`LICENSE.qwen-token-plan-full`](LICENSE.qwen-token-plan-full)
- `znlgis/dsh-qwen-image-generate`：[`LICENSE.image-generate`](LICENSE.image-generate)
- `sh-lsy/dsh-qwen-media`、`AppsGanin/dsh-qwen-subscription`、`PaysNatal/dsh-qwen-mcp`：未随包附带独立许可文件；其 MIT 许可与版权声明复录于本文件 §4–§6。
- 本包自身：[`LICENSE`](LICENSE)。

## 2. Fushena/dsh-qwen-token-plan-full@0.7.18（MIT，Copyright (c) 2026 Fushena）

`lib/` 目录下多数模块移植或改编自该项目，并按 DSH 0.4.0-rc.1 契约与本插件架构做了适配（包括但不仅限于 `adapter.js`、`apikey.js`、`budget.js`、`capability-probe.js`、`catalog.js`、`chat.js`、`console-auth.js`、`content.js`、`credential-route.js`、`dsh-compat.js`、`errors.js`、`gateway.js`、`harness.js`、`image-policy.js`、`mcp-equity.js`、`media-tools.js`、`model-display.js`、`proxy.js`、`responses-sse.js`、`route-guard.js`、`site.js`、`timeout.js` 以及 `builtin-catalog.json` 的基线/结构）。
`lib/app.js`、`lib/config.js` 等组合根与配置为本包按 DSH 0.4 重写，但参考了该项目的模块划分与设计。

原许可全文（项目 `LICENSE`，复录于此；包内另附 [`LICENSE.qwen-token-plan-full`](LICENSE.qwen-token-plan-full)）：

```text
MIT License

Copyright (c) 2026 Fushena

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 3. znlgis/dsh-qwen-image-generate@1.8.0（MIT，Copyright (c) 2026 znlgis）

`src/` 媒体工具层以该项目为基线合入并扩展：保留 `qwen_image_generate`、`qwen_video_generate` 的工具名、参数校验、工作区/下载/原子 manifest/超时与安全实现；在此基础上增加 `sk-sp-` 凭据校验、代理注入、TTS/ASR 工具、统一 `qwen_media_list` 清单、HappyHorse/HappyWan 模型项与 `channel` 通道路由。

原许可全文（项目 `LICENSE`，复录于此；包内另附 [`LICENSE.image-generate`](LICENSE.image-generate)）：

```text
MIT License

Copyright (c) 2026 znlgis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 4. sh-lsy/dsh-qwen-media@1.2.2（MIT，Copyright (c) 2026 SH）

`skill/` 下的知识层文档（`SKILL.md`、`references/model-cards.md`、`references/prompt-guide.md`）改写自该项目的 `SKILL.md` 与 `references/`：保留模型选型引导、成本确认门槛、提示词公式、参考图保真链路与错误路由等知识，并更新到当前官方模型与插件工具名（`qwen_image_generate`、`qwen_video_generate`、`qwen_tts_synthesize`、`qwen_asr_transcribe`、`qwen_media_list`、`qwen_decide`、`qwen_plan_status`）。
**未复用其脚本代码**（`scripts/image.mjs`、`scripts/video.mjs`、`scripts/lib.mjs` 不包含在本包中）；`realtime/qwen_realtime_voice.py` 为本包独立实现，与该项目的脚本无代码复用关系。

原许可全文（项目 `LICENSE`，版权 SH）：

```text
MIT License

Copyright (c) 2026 SH

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 5. AppsGanin/dsh-qwen-subscription@0.3.0（MIT，Copyright (c) 2026 AppsGanin）— 设计参考

**未复制任何代码或文档内容。** 该项目把 qwen.ai 消费者订阅（OAuth 设备流、账号池）作为 DSH provider；本项目与其在账号体系、计费与额度上完全独立，**默认不并入、不依赖**，仅在设计评审阶段参考了其“provider 与 qwen.ai 订阅严格区分、鸭子类型适配器与账号/额度状态展示”的思路（见 `docs/PROPOSAL.md` §2.1 与决策 1）。
若用户在 DSH 中同时安装两者，二者可并存；本插件不会读取、修改或合并其凭据文件或额度。

原许可全文（项目 `LICENSE`，复录于此仅供署名）：

```text
MIT License

Copyright (c) 2026 AppsGanin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 6. PaysNatal/dsh-qwen-mcp@1.2.0（MIT，Copyright (c) 2026 PaysNatal）— 设计参考

**未复制任何代码或文档内容。** 本项目在设计 Harness 权益 MCP 接入、`qwen_decide` 决策工具与平台 Key 录入时参考了该项目的服务清单/配置思路与产品形态（见 `docs/PROPOSAL.md` §2.1）。MCP 服务名、端点路径等属于官方接口事实信息；本项目按 DSH 0.4 契约独立实现了 `lib/mcp-equity.js` 的挂载/守卫逻辑与 `qwen_decide` 工具（`decision-model`，非其 `decision-model-preview`），面板与路由亦为本项目重写。

原许可全文（项目 `LICENSE`，复录于此仅供署名）：

```text
MIT License

Copyright (c) 2026 PaysNatal

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 7. 官方文档与协议参考（非代码复用）

- 实时语音客户端（`realtime/qwen_realtime_voice.py`）的 WebSocket 地址、事件名（`session.update`、`input_audio_buffer.append`、`response.audio.delta`、转写事件等）、16 kHz 输入 / 24 kHz 输出与 `server_vad` 配置，参照千问 AI 平台官方文档《接入实时语音对话模型》：https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice 。客户端为本包独立实现（新增参数解析、依赖自检、环境变量 Key 校验、脱敏、打断清缓冲、错误分流与干净退出），不直接内嵌官方示例代码。
- 图像、视频、TTS、ASR、决策模型、内置工具与 Harness 权益的端点、参数与计费口径，来自千问 AI 平台 Token Plan 官方文档（链接见 `docs/DETAIL.md` 附录）；文档本身不随包分发。
- DeepSeek Harness（DSH）为本插件宿主，本包不包含 DSH 或其 `@deepseek-ai/*` 包的代码，也不声明与其捆绑；DSH 的许可与版权归其权利人。
- 本包未包含任何模型权重、字体、图标素材或数据集。`icon.svg` 为本项目原创绘制。

## 8. 维护说明

- 本文件随版本更新；新增复用来源时须同步补充许可与版权声明。
- 上游项目的版权声明与许可文本以各自仓库为准；若本文件复录有误，以原仓库 `LICENSE` 为准。
- 若你分发本包的修改版，请保留 [`LICENSE`](LICENSE)、[`LICENSE.qwen-token-plan-full`](LICENSE.qwen-token-plan-full)、[`LICENSE.image-generate`](LICENSE.image-generate) 及本文件，以遵守上游 MIT 许可的署名要求。
