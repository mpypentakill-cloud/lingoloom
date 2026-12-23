<div align="center">

<img src="public/favicon.svg" width="88" height="88" alt="LingoLoom" />

# LingoLoom · 语织

**把语言，练成第二本能。**  
*A local-first, bring-your-own-key language studio for curious mouths.*

[![Deploy demo](https://github.com/mpypentakill-cloud/lingoloom/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/mpypentakill-cloud/lingoloom/actions/workflows/deploy-pages.yml)
[![CI](https://github.com/mpypentakill-cloud/lingoloom/actions/workflows/ci.yml/badge.svg)](https://github.com/mpypentakill-cloud/lingoloom/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/code-MIT-173f2e.svg)](LICENSE)
[![Content: CC BY 4.0](https://img.shields.io/badge/content-CC%20BY%204.0-e96537.svg)](LICENSE-CONTENT)
[![PWA](https://img.shields.io/badge/PWA-offline%20ready-f3c969.svg)](#离线数据包)

**[在线体验 Live demo](https://mpypentakill-cloud.github.io/lingoloom/)** · [用户使用说明](docs/USER_GUIDE.md) · [功能](#功能) · [快速开始](#快速开始) · [BYOK](#byok-接入-15-家-ai-模型) · [离线包](docs/PACK_FORMAT.md) · [部署](docs/DEPLOYMENT.md) · [English](#english)

</div>

![LingoLoom 首页](docs/screenshots/desktop-home.png)

> 不是“和 AI 聊两句”的套壳，而是一整套 **可理解输入 → 开口 → 纠错 → 复习 → 离线带走** 的语言练习闭环。  
> 没有账号、没有云端黑箱、没有默认 API Key。你的学习数据与 Key 都留在自己的浏览器里；国内外的模型、托管方式与口音都能选。

**LingoLoom 是一个原创项目**，产品体验参考了 PingoAI 式“母语者陪练”的方向，但品牌、代码、内容、插画与交互均为独立制作，不包含 PingoAI 的任何素材或代码。

---

## 目录

- [为什么是 LingoLoom](#为什么是-lingoloom)
- [功能](#功能)
- [界面速览](#界面速览)
- [快速开始](#快速开始)
- [BYOK：接入 16 家 AI 模型](#byok接入-16-家-ai-模型)
- [语音、词典与翻译来源（诚实清单）](#语音词典与翻译来源诚实清单)
- [离线数据包](#离线数据包)
- [国内外都能用](#国内外都能用)
- [架构与项目结构](#架构与项目结构)
- [测试与质量](#测试与质量)
- [已知限制](#已知限制)
- [路线图](#路线图)
- [贡献、许可与署名](#贡献许可与署名)
- [English](#english)

---

## 为什么是 LingoLoom

| 常见痛点 | LingoLoom 的回答 |
|---|---|
| AI 只会“扮演老师”，说两句就出戏 | 10 个原创生活场景、具体到有脾气和口头禅的母语者人设、10 种情绪、27 种口音（9 种语言），AI 始终在角色里 |
| 聊完就忘，不知道进步在哪 | 每轮自动生成纠错与语块，结束时收成 **任务完成度 + 错误语料本 + 语块复习 + 课后复盘** |
| 没有 Key 或网络差就用不了 | 每个场景自带 **完整离线示范剧本**；离线包可把课程、音频、词表、剧本装进浏览器；Ollama 可完全本地推理 |
| 学的内容太难或太简单 | 18 篇原创 i+1 分级内容（A1–C1），只比当前水平难一点点；按等级、主题、形式筛选 |
| 查词看到一屏词典释义 | 点词先给 **这句话里的意思**（语境释义），再看常用义、在线词典或让 AI 结合整句解释 |
| 国内模型和海外模型要换不同工具 | 一个 BYOK 面板接入 DeepSeek、OpenAI、Claude、Gemini、通义千问、Kimi、智谱、MiniMax、SiliconFlow、OpenRouter、Groq、xAI、Ollama、LM Studio 与任意 OpenAI 兼容端点 |
| 数据被平台锁住 | 本地优先；导出 `.lingopack` 带走语言内容与音频，导出 JSON 带走学习档案；没有遥测 |
| 只有中文或只有英文界面 | 完整中英双语界面；学习语言可切换 9 种；内容库首发英语 / 西语 / 中文三套语言包 |

## 功能

### 1. AI 母语者沉浸对话（核心）

- **10 个原创场景**：转角咖啡馆点单、海边旅店入住、设计工作室面试、登机口小插曲、药房问诊、朋友家的周日晚餐（英语 6 个）；逛市场、Tapas 酒吧（西语 2 个）；茶馆、打车问路（中文 2 个）。
- **口音与情绪**：同一种语言可切换多种口音（如英式、美式、澳式、爱尔兰、印度、加拿大、南非、尼日利亚英语）；10 种情绪（温暖、开朗、从容、俏皮、共情、严格、戏精、腼腆、好奇、正式）会改变措辞、节奏与反应，也可在对话中途切换。
- **纯母语者**：系统提示要求只用目标语言、保持人设、不主动出戏、不教语法；用 i+1 难度、短回合、自然 recast。
- **任务闭环**：每个场景 3–4 个可勾选小目标；AI 教练会从你的发言判断完成度，自动勾选，也可手动点。目标贯穿对话，结束时汇总。
- **教练分析**：每轮回复后，模型以严格 JSON 返回纠错（最多 2 处）、可收藏语块、已完成任务与一句具体夸奖；自动进入错误语料本与语块本（可在设置中关闭每轮自动分析或切换温和/直接纠错风格）。
- **课后复盘**：任务清单、纠错、语块、开口指数（不是考试，是完成度与勇气）、教练总结；一键再练一次。
- **真实语音**：浏览器语音输入（Web Speech Recognition）＋回复朗读（Edge TTS / 浏览器语音 / gTTS / eSpeak NG）；自动朗读、自动翻译回复可选。
- **离线示范**：没有 API Key 也能完整走完 5 轮剧本、收到纠错与语块、进入复盘。接入任意模型后即可自由对话；离线示范与 AI 对话可随时切换。
- **数据**：所有对话与学习记录只写入本地存储；没有账号。

### 2. i+1 分级内容库 + 交互式字幕

- **18 篇原创内容**：英语 12 篇（短视频 / 播客 / 故事 / 日常对话 / 新闻 / 影视片段各 2 篇）、西语 3 篇、中文 3 篇；覆盖 A1–C1；共 120 个带时间轴语义的分段、120 段旁白音频。
- **形式说明**：“短视频”和“影视片段”使用 **原创动态绘本 + 旁白**（不是版权影视素材），每篇有独立插画、配色与随播放轻轻起伏的动画。内容与音频均为 LingoLoom 原创。
- **动态播放器**：逐句音频、自动连播、上一句/下一句/重播、0.75×/1×/1.15× 速度、真实时长进度、逐句高亮。
- **三种字幕**：无字幕（专注听，原文隐藏）/ 原文 / 双语（目标语言 + 界面语言；若界面语言等于目标语言，则配另一种语言）。
- **点击查词**：`Intl.Segmenter` 分词，点任意词打开面板；**先语境释义**（该句 glossary），再本地词库，再 dictionaryapi.dev / Wiktionary（可选），最多展示几条；支持发音与“让 AI 解释这个词在这句话里为什么这样用”。
- **语块与笔记**：每篇 2–3 个重点语块、1–2 条语言/文化手记；完成本课时自动把重点语块收进语块本，并计入今日时长。
- **i+1 筛选**：按形式、等级、主题、关键词筛选；每个卡片显示等级、时长、句子数、进度与离线状态。

### 3. 语块复习 + 个人错误语料本

- **间隔复习**：到期队列、翻面看答案、四档评分（重来 10 分钟 / 困难 / 不错 / 简单），间隔与 ease 自动调整；空格翻面、1–4 评分；完成后有本轮小结与下一次到期预览。
- **自动收集**：AI 教练每轮给出的纠错与语块自动入库；重复错误按错句+正确句去重并累计次数；也可手动添加。
- **错误语料本**：错误句 → 更自然说法、解释、类型（语法/词汇/语域/拼写/发音/地道度）、来源、日期、出现次数；支持搜索、按类型/掌握状态筛选、标记已掌握、删除、导出 JSON。
- **可复习的语块**：卡片显示原文、释义、例句、来源、复习次数；可朗读；支持来自对话、内容库、翻译台、手动与种子数据。

### 4. 翻译台

- **AI 深度翻译**（配置模型后）：主译文 + 2 个不同语域/风格的替代说法 + 语感笔记 + 可收藏语块；支持复制、朗读、收藏、最近翻译记录。
- **无 Key 可用**：31 条离线短语库命中（明确标注“离线短语库命中”）+ 本地词典词条；不是假装翻译任意句子，而是诚实提示并引导接入模型。
- 源语言/目标语言可切换 9 种语言；自动检测、交换；Cmd/Ctrl+Enter 翻译；历史记录保存在本机。

### 5. 离线数据包 & PWA

- **3 个官方语言包**：英语（12 篇 / 80 段音频 / 约 4.9 MB）、西语（3 篇 / 20 段 / 约 1.6 MB）、中文（3 篇 / 20 段 / 约 1.5 MB）。一键下载、真实进度、安装进 IndexedDB；断网后内容库只显示已安装课程，音频从 IndexedDB 的 Blob 播放。
- **自己的包**：支持拖拽/选择 `.lingopack` 导入；可导出已安装包或当前语言包；可移除释放音频空间。格式见 [docs/PACK_FORMAT.md](docs/PACK_FORMAT.md)。
- **PWA**：service worker 预缓存应用壳、字体、图标、样式与脚本；音频/包运行时缓存；可安装到桌面/主屏幕；离线模式有明确横幅。
- **边界**：离线包覆盖课程、音频、词表、短语与示范剧本；自由 AI 对话、AI 翻译与在线词典仍需联网（或本机 Ollama/LM Studio）。

### 6. 设置与数据

- **16 家模型**：卡片式选择、Key（密码框可切换显示）、模型、Base URL、测试连接、每轮自动分析、纠错风格、自动翻译、网关地址/令牌与检测。
- **语音**：浏览器 / Edge TTS / gTTS / eSpeak NG；自动朗读、语速、试听；明确的语音来源与规划状态。
- **词典**：dictionaryapi.dev、Wiktionary 开关；本地词库/语境释义始终可用；来源与署名。
- **学习偏好**：昵称、界面语言（中/英）、学习语言（9 种）、等级、口音、每日目标、主题（日/夜）。
- **数据与隐私**：完整 JSON 备份导出（不含 Key）、导入（校验并保留本地已有 Key）、恢复示例档案、重置为空白档案、存储用量、关于/署名。

## 界面速览

| 首页 · 今日情境与计划 | 对话大厅 · 口音、情绪与场景 |
|---|---|
| ![首页](docs/screenshots/desktop-home.png) | ![对话大厅](docs/screenshots/desktop-talk.png) |
| **AI 场景对话 · 任务与教练纠错** | **课后复盘 · 任务、错误与语块** |
| ![AI 对话](docs/screenshots/desktop-session-ai.png) | ![复盘](docs/screenshots/desktop-recap-ai.png) |
| **i+1 内容库** | **交互式播放器 · 语境查词** |
| ![内容库](docs/screenshots/desktop-library.png) | ![播放器](docs/screenshots/desktop-lesson.png) |
| **语块复习** | **错误语料本** |
| ![复习](docs/screenshots/desktop-review.png) | ![错误语料本](docs/screenshots/desktop-review-errors.png) |
| **翻译台** | **离线数据包** |
| ![翻译台](docs/screenshots/desktop-translate.png) | ![离线包](docs/screenshots/desktop-offline.png) |
| **设置 · BYOK 与网关** | **移动端** |
| ![设置](docs/screenshots/desktop-settings.png) | ![移动端](docs/screenshots/mobile-home.png) |

> 截图由 Playwright 在 1440×1000 与 390×844 下自动生成；默认示例档案（Mia）用于展示真实交互状态，可在设置中一键重置为空白档案。更多截图见 `docs/screenshots/`。

## 快速开始

### 在线体验（无需安装）

打开 **[在线演示](https://mpypentakill-cloud.github.io/lingoloom/)**。  
首次打开会载入一份**示例学习档案**（Mia，6 天连续学习、到期语块、2 条待复习错误），方便直接体验全部界面；到 **设置 → 数据与隐私 → 重置为空白档案** 即可开始自己的学习。

- 不填 API Key：可完整体验离线示范对话、内容库、音频、交互字幕、语块复习、错误语料本、离线短语库翻译、离线包下载。
- 接入模型：**设置 → AI 模型** 选任意供应商填 Key → 测试连接 → 开始自由对话 / AI 翻译 / AI 语境解释。

### 本地运行

环境：Node 20+（本项目在 Node 24 上开发/测试）、pnpm 11。可选：Python 3 + `edge-tts` + `gTTS`（服务端 TTS），`espeak-ng`（离线 TTS），Docker。

```bash
git clone https://github.com/mpypentakill-cloud/lingoloom.git
cd lingoloom
pnpm install --frozen-lockfile
pnpm dev:full
# 前端 http://127.0.0.1:5173 · 网关 http://127.0.0.1:8787
```

或者生产模式（单端口，同时服务静态前端与 API）：

```bash
pnpm build
pnpm start          # http://127.0.0.1:8787
```

- 如果 8787 被占用，用 `PORT=8791 pnpm start`；或 `pnpm dev` 只起 Vite，再单独 `pnpm gateway`（Vite 的 `/api` 代理默认指向 8787，可改 `vite.config.ts`）。
- 网关会自动检测同源 `/api/health`；静态部署（无网关）时浏览器直连供应商。
- 服务端 TTS 需要 Python 环境有 `edge-tts` / `gTTS`；设置 `PYTHON_BIN` 指向它。浏览器语音始终可用（取决于系统音色）。
- 首次运行会在浏览器 `localStorage` 载入示例档案；不涉及任何服务端数据库。

### 测试与内容构建

```bash
pnpm typecheck
pnpm test              # 20 个 Vitest 单元测试
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e          # 7 个 Playwright E2E；自动启动 mock AI + gateway（若端口空闲）
node scripts/validate_content.mjs   # 内容校验：18 课 / 55 词 / 31 短语 / 10 场景
node server/smoke-test.mjs          # 网关 37 项冒烟检查（需要 PYTHON_BIN 才有真实 Edge TTS）
```

- `pnpm test:e2e` 需要先 `pnpm build`（使用 `dist/`）。测试会覆盖：离线示范完整对话→复盘、内容库→播放器→查词→完成、复习/错题本、翻译台、主题/移动端/404、真实 BYOK 路径（经网关 + mock OpenAI 兼容服务：流式对话、教练 JSON、AI 翻译、AI 复盘）、离线包安装→断网→Blob 音频播放。
- 重新生成音频（需要网络与 `edge-tts`）：`python scripts/generate_audio.py`；重新打包：`node scripts/build_packs.mjs`；图标：`python scripts/make_icons.py`；口音映射：`node scripts/export_voices.mjs`。

## BYOK：接入 16 家 AI 模型

| 类型 | 供应商 |
|---|---|
| 国内直连 | DeepSeek、通义千问 Qwen（DashScope）、月之暗面 Kimi、智谱 GLM、MiniMax、SiliconFlow 硅基流动、蚂蚁数科 DTMaaS |
| 海外 | OpenAI、Anthropic Claude（原生 Messages API）、Google Gemini、OpenRouter、Groq、xAI Grok |
| 本地 | Ollama、LM Studio |
| 任意 | Custom endpoint（任何 OpenAI 兼容接口） |

- **密钥只保存在本机浏览器**（`localStorage`）；不随备份导出，不经过 LingoLoom 服务器，不写入日志。
- **网关模式**：自托管时自动检测同源网关，AI / TTS / 词典请求经它转发；也可在设置中填自定义网关 URL 与 `GATEWAY_TOKEN`。网关仅在内存中转发 Key，不落盘、不记录请求体。
- **浏览器直连的自建网关**：完整 Node 网关（Docker / VPS）、仅代理蚂蚁数科的 **Cloudflare Worker**（`cloudflare-worker/`，免费套餐可部署）、以及本地网关 + Cloudflare Quick Tunnel / Tailscale Funnel / ngrok 的临时方案，比较与步骤见 [SELF_HOSTED_GATEWAY.md](docs/SELF_HOSTED_GATEWAY.md)。
- **静态模式**：浏览器直连供应商；若遇到 CORS 限制，界面会解释原因并建议自建网关或换供应商（DeepSeek / OpenRouter 等通常可直连）。
- **蚂蚁数科 DTMaaS**：内置供应商 `antdigital`，OpenAI 兼容，Base URL 为 `https://maas-api.antdigital.com/v1`，推荐模型 `qwen3.6-plus` / `lingdt-3.0-flash`。该接口当前不返回 CORS 头，**GitHub Pages 上必须通过自建网关使用**（内置白名单已包含该主机）；本地 `pnpm start` / Docker 同源网关即可。若 Key 报 `Invalid API key: apikey not registered`，请先在 [maas.antdigital.com](https://maas.antdigital.com/) 完成手机验证并创建有效的 API Key。
- **模型名可编辑**：供应商的模型列表会变；设置里的模型输入框接受任意当前可用的模型 id。
- **无 Key 也能用**：离线示范剧本、内容库、播放器、复习、错题本、离线短语库、离线包全部可用。
- 更详细的适配矩阵、网关 SSRF 规则与“如何新增供应商”见 [docs/PROVIDERS.md](docs/PROVIDERS.md)。

## 语音、词典与翻译来源（诚实清单）

原始需求列出的来源很多；我们只把**真正接通并验证过**的标记为已接入，其余明确标为预留适配，避免“看起来都能用”的假象。详见 [docs/PROVIDERS.md](docs/PROVIDERS.md) 与 [docs/ATTRIBUTIONS.md](docs/ATTRIBUTIONS.md)。

| 类别 | 已接入 / 开箱可用 | 预留适配（未假装已接通） |
|---|---|---|
| 语音合成 | 浏览器 Web Speech、**Edge TTS**（经网关；并用于生成 120 段课程音频）、**gTTS**（网关适配）、**eSpeak NG**（网关适配，需二进制） | Qwen3-TTS、Seed TTS 3.0、小米 MiMo-V2-TTS、乡音阁 |
| 语音识别 | 浏览器 SpeechRecognition（Chrome/Edge 等） | 腾讯混元 Hy ASR 3.0 |
| 词典 | 本地词库 + 语境 glossary（离线）；**dictionaryapi.dev / Free Dictionary API**；**Wiktionary REST**（经网关或直连回退） | Oxford Dictionaries API（需凭证/套餐）、`dic.cantonese.top`（构建时 403）、`kfcd/yyzd`（CC BY 3.0，参考/计划数据）、`api.wpcy.com`（API 目录，不是词典端点） |
| 翻译 | **AI 翻译**（BYOK，任意已接入模型）；**离线短语库**（31 条）；本地词典回退 | FunTranslations API（趣味改写，非通用翻译）、HablaFlow（未找到可验证的公开文档） |

- 所有在线词典/语音都有本地回退；网络不可达时不会让页面崩掉。
- Wiktionary 与 gTTS 在部分网络环境可能不可达；本构建环境里 Wiktionary 直连超时，已用 mock 上游验证映射与错误路径。Edge TTS 实际生成成功；gTTS 实测因网络被阻塞而正确超时（生产环境有回退）。
- 课程音频是用 `edge-tts` 预生成的；即使没有网关/网络，已下载的离线包也能播放。

## 离线数据包

| 包 | 内容 | 音频 | 大小 |
|---|---|---|---|
| `en-starter.lingopack` | 英语 12 篇（6 种形式）+ 6 个示范场景 | 80 段 | 约 4.9 MB |
| `es-starter.lingopack` | 西语 3 篇 + 2 个示范场景 | 20 段 | 约 1.6 MB |
| `zh-starter.lingopack` | 中文 3 篇 + 2 个示范场景 | 20 段 | 约 1.5 MB |

使用路径：**离线包 → 安装** → 等待完成 → 断网 → 内容库仅显示已安装课程 → 播放器显示“离线音频”，音频来自 IndexedDB 的 Blob（实测 `blob:` 音频 `readyState=4` 正常播放）。也可拖拽导入自定义 `.lingopack`、导出已安装包或当前语言包。格式、校验、安全边界与最小示例见 [docs/PACK_FORMAT.md](docs/PACK_FORMAT.md)。

**离线范围**：课程正文/音频/词表/短语、示范剧本、复习/错题数据、本地设置与 PWA 壳。AI 自由对话、AI 翻译、AI 语境解释、在线词典需要联网或本地模型（Ollama/LM Studio）。应用使用 hash 路由，静态托管无需 rewrite 规则。

## 国内外都能用

- **语言**：界面完整中英双语；学习语言 9 种（英语、西语、中文、日语、法语、德语、韩语、意大利语、葡萄牙语）；27 种口音；内容库首发英/西/中三套。
- **模型**：国内（DeepSeek / Qwen / Kimi / GLM / MiniMax / SiliconFlow）与海外（OpenAI / Claude / Gemini / OpenRouter / Groq / xAI）同一面板；本地 Ollama/LM Studio 可完全离线推理。
- **零外部 CDN**：字体（Fraunces / Manrope 经 Fontsource 打包）、图标（lucide 打包）、插画（内联 SVG）、课程音频（本地文件）全部自托管；没有 Google Fonts、jsDelivr、unpkg、分析脚本或追踪像素。
- **部署选择**：
  - 全球演示：GitHub Pages（仓库内置 Actions 工作流）。
  - 国内/团队推荐：`docker compose up -d --build` 单容器（Node + Python + edge-tts/gTTS + eSpeak），AI/TTS/词典同源代理，无 CORS 烦恼。
  - 国内静态：`pnpm build` 后把 `dist/` 放阿里云 OSS / 腾讯云 COS + CDN；用户用国内模型 Key 直连。
  - 海外静态：Cloudflare Pages / Netlify / Vercel。
  - 详见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。
- **离线优先**：PWA + IndexedDB + `.lingopack`，弱网/无网仍可学习；数据不锁在平台。
- **注意**：GitHub Pages 在中国大陆的访问可能不稳定；需要稳定国内访问请用国内托管或自建 Docker。Google 系语音/翻译/词典在部分网络可能不可达，应用会回退到本地/浏览器能力。

## 架构与项目结构

```text
浏览器（React 19 + Vite + Zustand + IndexedDB + PWA）
  ├─ 页面：Home / Talk / Session / Recap / Library / LessonPlayer / Review / Translate / Offline / Settings
  ├─ 核心库：ai.ts（BYOK 对话/教练/总结/翻译/语境解释）
  │          audio.ts（TTS + 语音识别）· dictionary.ts（语境查词）
  │          offline.ts（.lingopack 安装/导出/Blob 音频）· gateway.ts（网关探测）
  ├─ 本地数据：localStorage（档案/进度/语块/错误/设置）+ IndexedDB（音频/包）
  ├─ Service Worker：预缓存应用壳 + 音频/包运行时缓存
  └─ 可选网关（Express 5）：
       /api/health · /api/ai/chat（OpenAI 兼容 + Anthropic，归一化 SSE）
       /api/tts（edge-tts / gTTS / eSpeak NG Python worker）
       /api/dictionary（dictionaryapi.dev / Wiktionary）
       静态 dist 服务 + CORS + 可选 token + SSRF 主机白名单
```

```text
lingoloom/
├─ src/
│  ├─ pages/            10 个功能页 + 各自样式（Home/Talk/Session/Recap/Library/LessonPlayer/Review/Translate/Offline/Settings）
│  ├─ components/       AppShell、Artwork（12 幅原创 SVG 插画）、Logo、UI 原语
│  ├─ lib/              ai、prompts、audio、dictionary、gateway、offline、date、ui
│  ├─ data/             library/lexicon/phrasebook/scenarios JSON、语言/口音/情绪/供应商目录、种子档案
│  ├─ styles/           tokens（设计令牌）、components、shell、home、talk
│  ├─ store.ts          Zustand 持久化 + 全部学习动作/选择器
│  └─ types.ts          全站类型契约
├─ server/              Express 网关 + tts_worker.py + providers.mjs + 37 项冒烟测试 + README
├─ scripts/             内容校验、音频生成、包构建、图标/口音映射、mock AI、QA 脚本
├─ public/              favicon/PWA 图标、audio/（120 段 MP3）、packs/（3 个 .lingopack + index.json）
├─ tests/               unit/（Vitest）与 e2e/（Playwright）
├─ docs/                截图、PROVIDERS、PACK_FORMAT、DEPLOYMENT、ATTRIBUTIONS、GATEWAY_CONTRACT、CONTENT_SCHEMA
├─ .github/workflows/   deploy-pages.yml（演示）、ci.yml（类型检查+单测+构建）
├─ Dockerfile / docker-compose.yml
└─ README.md · LICENSE · LICENSE-CONTENT · SECURITY · CONTRIBUTING · CHANGELOG
```

关键设计：

- **数据契约**：`src/types.ts` 是所有内容、状态、AI 输出与 `.lingopack` 的单一事实来源；内容由 `scripts/validate_content.mjs` 校验。
- **AI 结构化**：角色扮演走流式纯文本；教练/总结/翻译走非流式严格 JSON（带容错解析与字段白名单）；失败时对话仍可用，复盘用本地摘要兜底。
- **可降级**：TTS 从 Edge/gTTS/eSpeak → 浏览器语音 → 静默；查词从语境/本地 → 在线；对话从 AI → 离线剧本 → 配置引导；翻译从 AI → 离线短语库/词典。
- **可访问性/响应式**：语义化按钮、`aria-label`、焦点样式、Escape 关闭弹窗、键盘快捷键；390 px 无横向溢出；支持 `prefers-reduced-motion`；深浅主题。

## 测试与质量

- **内容校验**：`node scripts/validate_content.mjs` → 18 lessons · 55 lexicon · 31 phrases · 10 scenarios，0 error / 0 warning；检查 ID 唯一、双语、glossary、任务覆盖、demo 纠错子串等。
- **单元测试**：20 项（日期/连续学习、内容与音频/包完整性、语言目录/提示词/词典分词、供应商目录）。
- **Playwright E2E**：7 项，真实 Chromium 无头运行：
  - 首页→内容库筛选→A1 课程→字幕切换→点词查义→收藏→完成；
  - 离线示范 5 轮→纠错/任务→复盘；
  - 复习 4 卡→完成→错题本添加/掌握；
  - 翻译台离线命中/例子/空状态/历史/收藏；
  - 主题切换、移动端 7 个路由无横向溢出、404；
  - BYOK：设置自定义供应商→测试连接→AI 翻译→流式 AI 对话→教练纠错与任务自动完成→AI 复盘；
  - 离线包：真实下载 5.1 MB → 80 个 IndexedDB Blob → SW 接管 → 断网刷新 → 内容库仅显示已安装 → `blob:` 音频播放。
- **网关冒烟**：37 项（健康/CORS/静态/Token/主机白名单/OpenAI SSE+JSON/Anthropic SSE+JSON/中途错误/客户端中断/真实 Edge TTS MP3/真实 dictionaryapi/日志卫生等）。
- **手动检查**：1440 桌面与 390 移动端、深/浅色、AI 与离线两种模式、内容库、设置各标签页、离线包安装/导出。
- 所有测试在本地通过；Docker 镜像构建因本机无 Docker CLI 未实际执行，构建阶段已在临时目录模拟验证（安装→构建→prune→启动→health/static/Edge TTS）。

## 已知限制

- **不是所有列出的云语音/词典都已接通**：见上方诚实清单；未接通项保留为适配位，不展示虚假状态。
- **“短视频 / 影视片段”** 是原创动态绘本 + 旁白，不是版权影视片段，也没有真实 MP4 文件；`Lesson.art` 驱动画面。若需要真实视频，可在未来版本扩展 pack schema 的 `videoUrl`。
- **免费/无 Key 的能力边界**：离线剧本、内容、复习、短语库翻译与离线包无需 Key；自由 AI 对话、任意句子翻译、AI 语境解释需要你提供模型（或本地 Ollama/LM Studio）。
- **网络依赖**：Wiktionary、gTTS、Edge TTS、dictionaryapi.dev 的可用性取决于你的网络环境；不可用时自动回退。Edge TTS 的某些口音（如关西腔、釜山方言、托斯卡纳）是提示词层面的口音，TTS 复用最接近的音色。
- **静态模式 CORS**：部分供应商不允许浏览器直连；请用 Docker 网关或自定义网关 URL。
- **无账号/同步**：数据只在当前浏览器；清除站点数据会丢失进度（先导出备份）；备份不含 API Key。
- **网关**：无内置 TLS/速率限制/用户认证；公开部署请放在反向代理后并设置 `GATEWAY_TOKEN`；`ALLOW_CUSTOM_AI_HOSTS` 会扩大 SSRF 面，公开实例不要开。
- **示例档案**：首次访问展示示例数据，不是真实用户数据；可在设置中重置为空白档案。
- **模型名/价格/接口** 会变化；本项目的模型列表是建议值，以各供应商控制台为准。
- **PingoAI** 仅作为体验方向参考；本项目与原产品无关联。

## 路线图

- [ ] 接通 Qwen3-TTS、Seed TTS 3.0、MiMo-V2-TTS、乡音阁、腾讯混元 Hy ASR 3.0（需公开稳定接口/凭证流）
- [ ] Oxford Dictionaries API、粤语词典（`dic.cantonese.top` / `kfcd/yyzd` CC BY 3.0）适配与数据署名
- [ ] 真实视频/字幕文件（SRT/VTT/MP4）导入与自定义视频包
- [ ] 更丰富的 i+1 推荐（根据词汇掌握度与对话错误动态推荐）
- [ ] 更多语言与场景包；社区内容包索引
- [ ] 可选端到端加密的同步/导出（仍保持无账号可用）
- [ ] 更强无障碍审计与更多浏览器自动化测试

欢迎在 Issues 里认领或提出新的适配器需求。

## 贡献、许可与署名

- **代码**：[MIT](LICENSE)。
- **原创学习内容**（课程文本、翻译、词表、短语、场景、插画、旁白）：[CC BY 4.0](LICENSE-CONTENT)。
- **第三方服务、词典、语音与开源依赖署名**：[docs/ATTRIBUTIONS.md](docs/ATTRIBUTIONS.md)；适配矩阵与未接通项：[docs/PROVIDERS.md](docs/PROVIDERS.md)。
- **参与贡献**：[CONTRIBUTING.md](CONTRIBUTING.md) · **行为准则**：[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · **安全**：[SECURITY.md](SECURITY.md)。
- **文档**：[用户使用说明](docs/USER_GUIDE.md) · [自建网关方案](docs/SELF_HOSTED_GATEWAY.md) · [Cloudflare Worker](cloudflare-worker/README.md) · [内容 schema](docs/CONTENT_SCHEMA.md) · [离线包格式](docs/PACK_FORMAT.md) · [部署](docs/DEPLOYMENT.md) · [网关协议](docs/GATEWAY_CONTRACT.md) · [网关说明](server/README.md) · [更新日志](CHANGELOG.md)。

如果 LingoLoom 让你的下一次开口轻松了一点，欢迎点个 Star，或者写一篇你自己的语言包。  
*Made for curious mouths. 把语言，织进生活。*

---

## English

**LingoLoom** is an original, local-first, bring-your-own-key AI language studio: a complete loop of *comprehensible input → speaking → gentle correction → spaced review → offline practice*.

### What’s inside

- **AI native-speaker roleplay**: 10 original scenarios (6 English, 2 Spanish, 2 Chinese), 27 accents across 9 languages, 10 moods, 15 BYOK providers (DeepSeek, OpenAI, Anthropic Claude, Gemini, Qwen, Kimi, GLM, MiniMax, SiliconFlow, OpenRouter, Groq, xAI, Ollama, LM Studio, custom). Streaming replies, per-turn coach JSON (corrections, chunks, task completion, praise), voice input, TTS, translation-on-demand, auto-coach/auto-translate options, end-of-session recap with score and coach note. Every scenario also has a **full offline demo script** so it works with no API key.
- **i+1 graded library**: 18 original lessons across short video, podcast, story, daily dialogue, news and film scene; 120 narrated segments with bundled audio; 12 original animated illustrations. Filter by type, level, topic and search.
- **Interactive player**: animated storyboard, per-segment audio (streamed or offline blob), subtitles **off / target / bilingual**, clickable words with **context-first** meaning, local glossary + dictionaryapi.dev / Wiktionary, AI “explain in context”, key phrases and notes, completion tracking.
- **Chunk SRS + error notebook**: four-grade spaced repetition, keyboard shortcuts, due queue, completion summary; automatic error collection with dedupe/categories/mastery/search/manual add/delete/export.
- **Translation desk**: AI translation with two natural alternatives, nuance notes and chunks; offline phrasebook + local dictionary fallback; history, copy, TTS, save to notebook.
- **Offline packs & PWA**: three official `.lingopack` downloads (EN 12 lessons / 80 clips ≈4.9 MB, ES 3/20 ≈1.6 MB, ZH 3/20 ≈1.5 MB); install progress; import/export; IndexedDB audio; service-worker app shell; offline library view; verified blob audio playback after going offline.
- **Settings & privacy**: provider gallery, keys stored only in this browser, connection test, gateway detection/config, voice/dictionary options, learning preferences, light/dark, backup/restore (keys omitted), reset to demo or blank. No accounts, no analytics, no external CDNs, no Google Fonts.
- **Optional self-hosted gateway**: Express 5; OpenAI-compatible + native Anthropic chat relay with normalized SSE; Edge TTS / gTTS / eSpeak NG Python worker; dictionary proxy; static serving; CORS; optional shared token; SSRF host allowlist; Dockerfile + Compose. 37 smoke checks pass.

### Honest source status

The original brief listed many dictionary and voice APIs. Only **verified, working** integrations are labelled built-in: Browser Web Speech, **Edge TTS**, **gTTS**, **eSpeak NG**; dictionaryapi.dev / Free Dictionary API, **Wiktionary**, local lexicon/glossaries; AI translation. Qwen3-TTS, Seed TTS 3.0, MiMo-V2-TTS, 乡音阁, Tencent Hunyuan Hy ASR 3.0, Oxford Dictionaries API, `dic.cantonese.top`, `kfcd/yyzd`, FunTranslations and HablaFlow are **reserved adapters / references**, not live integrations. See [docs/PROVIDERS.md](docs/PROVIDERS.md) and [docs/ATTRIBUTIONS.md](docs/ATTRIBUTIONS.md) for details and blockers. `api.wpcy.com` is an API catalogue, not a dictionary endpoint.

“Short video” and “film scene” pieces are **original animated illustrated storyboards with narration**, not licensed footage. The project is an original work; “PingoAI” was only a product-experience reference.

### Quick start

```bash
git clone https://github.com/mpypentakill-cloud/lingoloom.git
cd lingoloom
pnpm install --frozen-lockfile
pnpm dev:full       # Vite :5173 + gateway :8787
# or: pnpm build && pnpm start   → http://127.0.0.1:8787
```

Online demo: **https://mpypentakill-cloud.github.io/lingoloom/**. The first visit loads a demo profile (Mia); reset to a blank profile under **Settings → Data & privacy**.

Requirements: Node 20+ (developed on 24), pnpm 11; optional Python 3 with `edge-tts` / `gTTS` for gateway TTS, `espeak-ng`, Docker. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for GitHub Pages, Docker (recommended for mainland China / teams), domestic static hosting, and gateway hardening. No LingoLoom server is required for the static app.

### Verification

- `pnpm typecheck` clean; `pnpm test` → 20 unit tests pass; `pnpm test:e2e` → 7 Playwright tests pass (demo flow, library/player/lookup/completion, SRS/errors, translate, theme/mobile/404, real BYOK path through gateway + mock OpenAI-compatible upstream, offline pack install → offline reload → blob audio).
- Content validator: 18 lessons / 55 lexicon / 31 phrases / 10 scenarios, 0 errors, 0 warnings.
- Gateway: 37/37 smoke checks, including real Edge TTS MP3 and live dictionaryapi.dev; Docker stages simulated (no Docker CLI available here).

### Limitations

Reserved cloud voices/dictionaries are not wired; some accents reuse the closest Edge voice (prompt-level accent); static mode may hit provider CORS; offline packs cover content/audio/demo scripts but not free-form AI; no account sync; gateway lacks built-in TLS/rate limiting/user auth beyond an optional shared token; live Wiktionary/gTTS/Edge availability depends on network. Backups omit API keys. See [Known limitations](#已知限制) for the full list.

### License & credits

Code [MIT](LICENSE) · original content [CC BY 4.0](LICENSE-CONTENT) · dependencies & external services [docs/ATTRIBUTIONS.md](docs/ATTRIBUTIONS.md). Contributions welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Be kind: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

*Made for curious mouths. 把语言，织进生活。*
