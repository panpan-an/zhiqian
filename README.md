# 职前（Zhiqian）

一个帮助求职者在招聘网站快速查询企业、生成 HR 打招呼语的 Chrome 扩展（Manifest V3）。

扩展没有作者提供的后端，也不收取任何费用：你需要自行申请大模型 API Key 并填写到本地配置中，生成时由浏览器直接请求你所配置的大模型服务商，模型调用费用由你直接向服务商支付。

## 功能

- **企业查询**：在 BOSS 直聘、猎聘岗位详情页读取公司名称，跳转企查查搜索结果页。
- **打招呼语生成**：上传 PDF/DOCX 简历，本地解析为结构化经历并自动移除姓名、电话等隐私字段；结合当前岗位 JD 调用大模型生成针对性的开场白；结果可直接点击编辑，一键复制。
- **悬浮入口**：仅在 BOSS 直聘、猎聘岗位详情页显示右侧悬浮标，悬停展开内嵌面板；上传简历后面板自动固定，直到打招呼语生成完成才恢复正常收起。
- **本地优先**：简历解析结果只保存在 `chrome.storage.local`，页面信息仅在用户点击后读取。

![界面预览](docs/UI视觉优化效果预览.png)

## 支持的招聘站点

- BOSS 直聘（`*.zhipin.com`）岗位详情页
- 猎聘（`*.liepin.com`）岗位详情页

“查企业”会打开企查查的搜索结果页（`https://www.qcc.com/web/search?key=公司名`），不保证直达企业详情页。

## 安装

### 方式一：Release 压缩包（推荐普通用户）

1. 打开本仓库的 Releases 页面，下载最新版本 `zhiqian-v1.0.0.zip`。
2. 解压到固定目录（例如 `D:\zhiqian-v1.0.0`），确认该目录里直接可以看到 `manifest.json`。
3. 在 Chrome 地址栏打开 `chrome://extensions`，开启右上角的“开发者模式”。
4. 点击“加载已解压的扩展程序”，选择解压后的文件夹 `zhiqian-v1.0.0`。
5. 按下方[配置模型](#配置模型填写自己的-api-key)填写自己的 API Key，保存后在扩展卡片上点击刷新按钮；首次使用请刷新招聘页面。

说明：加载后不要删除或移动该文件夹；更新版本时用新包覆盖原文件夹，再到 `chrome://extensions` 点击刷新即可。Release 包只包含运行所需文件和配置模板，不包含任何 API Key、测试或开发依赖。

### 方式二：从源码安装（开发者）

1. 使用 `git clone https://github.com/panpan-an/zhiqian.git`，或在 GitHub 页面点击 `Code → Download ZIP` 后解压。
2. 项目根目录本身就是扩展目录（根目录含 `manifest.json`），无需构建。在 `chrome://extensions` 开启开发者模式，点击“加载已解压的扩展程序”，选择项目根目录即可。
3. 按下方[配置模型](#配置模型填写自己的-api-key)填写自己的 API Key。
4. 如需运行测试或生成配置，安装 Node.js 20 及以上版本后执行 `npm install`、`npm test`（详见[开发与测试](#开发与测试)）。

## 配置模型（填写自己的 API Key）

扩展不内置任何密钥，必须先配置你自己的大模型 API Key，才能使用“生成打招呼语”。未配置时扩展仍可安装和加载，“查企业”也可正常使用，但点击“生成打招呼语”会提示“模型服务未配置，请检查扩展配置”。

### 方法一：复制配置模板（推荐，无需 Node.js）

1. 打开扩展目录中的 `src/config/` 文件夹。
2. 找到 `local.generated.example.js`，**复制一份**，并把副本改名为 `local.generated.js`（去掉 `.example`）。
3. 用文本编辑器打开 `local.generated.js`，在 `apiKey: ""` 的引号内粘贴你的 API Key 并保存。默认已填好 DeepSeek 的地址和模型：

   ```js
   globalThis.JH = globalThis.JH || {};
   globalThis.JH.localLlmConfig = Object.freeze({
     baseUrl: "https://api.deepseek.com",
     model: "deepseek-flash",
     apiKey: "这里填你的 API Key",
     thinking: "disabled"
   });
   ```

   - 使用 DeepSeek：只需填写 `apiKey`。`thinking: "disabled"` 会关闭 DeepSeek 默认开启的思考模式，生成更快。
   - 使用其他 OpenAI 兼容服务商：按下方表格修改 `baseUrl` 和 `model`，并把 `thinking` 改为 `""`（避免向不认识该参数的服务商发送 `thinking`）。
4. 保存文件后打开 `chrome://extensions`，在“职前”扩展卡片上点击**刷新**按钮。
5. 打开 BOSS 直聘或猎聘的岗位详情页。首次点击“生成打招呼语”时，Chrome 会弹出访问模型接口域名的授权提示（例如 `api.deepseek.com`），点击允许即可。

注意事项：

- 文件名必须是 `local.generated.js`。用 Windows 记事本保存时注意不要把文件名变成 `local.generated.js.txt`。
- 更换 API Key、服务商或模型后，都要保存文件并在 `chrome://extensions` 刷新扩展。
- `local.generated.js` 已被 `.gitignore` 忽略，里面是**明文 Key**，请勿提交到 Git、发给他人或打包分享。如果怀疑泄露，请立即到服务商控制台删除或轮换该 Key。

### 方法二：使用 `.env`（适合开发者）

1. 复制 `.env.example` 为 `.env`，填写：

   ```dotenv
   JH_LLM_BASE_URL=https://api.deepseek.com
   JH_LLM_MODEL=deepseek-flash
   JH_LLM_API_KEY=你的 API Key
   JH_LLM_THINKING=disabled
   ```

   也兼容 `DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`、`DEEPSEEK_API_KEY` 命名。`JH_LLM_THINKING` 可选：推理模型填 `disabled` 可关闭思考、明显提速；留空则不发送该参数。

2. 生成扩展内配置：

   ```bash
   npm run build:config
   ```

3. 回到 `chrome://extensions` 刷新扩展。

`.env` 与生成的 `src/config/local.generated.js` 均被 `.gitignore` 忽略，请勿提交。

## 申请 API Key（以 DeepSeek 为例）

1. 打开 DeepSeek 开放平台 <https://platform.deepseek.com/>，注册并登录。
2. 进入 API Keys 页面，创建一个新的 API Key，并立即复制保存（完整 Key 通常只在创建时显示一次）。
3. 在充值/账单页面确认账户有可用余额或额度。API 调用按用量计费，由 DeepSeek 直接向你收费，本项目不代收费用。
4. 按[方法一](#方法一复制配置模板推荐无需-nodejs)把 Key 填入 `local.generated.js` 的 `apiKey` 字段。模板已预填 `baseUrl: "https://api.deepseek.com"`、`model: "deepseek-flash"`、`thinking: "disabled"`，保存并在 `chrome://extensions` 刷新扩展即可。
5. 如果想使用更强的 `deepseek-v4-pro`，把 `model` 改为 `deepseek-v4-pro` 后刷新扩展。具体模型名称、价格、额度与可用性以 [DeepSeek 官方文档](https://api-docs.deepseek.com/) 为准。

## 支持的模型服务商

扩展通过 **OpenAI 兼容的 `/chat/completions` 接口**直连服务商。目前 **DeepSeek 为已实测服务商**；其他服务商理论兼容但未逐一实测，下表地址和模型名称仅为示例，请以各服务商官方文档为准。

| 服务商 | 示例 API 地址（`baseUrl`） | 示例模型名称 | 说明 |
| --- | --- | --- | --- |
| DeepSeek（已实测） | `https://api.deepseek.com` | `deepseek-flash`、`deepseek-v4-pro` | 截至 2026-12-22 官方文档列出的模型；默认开启思考模式，`thinking: "disabled"` 可提速 |
| 通义千问（阿里云百炼兼容模式） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus`、`qwen-turbo`、`qwen-max` | 示例，以官方文档为准；`thinking` 留空 |
| 智谱 BigModel | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash`、`glm-4-plus` | 示例，以官方文档为准；`thinking` 留空 |
| 月之暗面 Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k`、`moonshot-v1-32k` | 示例，以官方文档为准；`thinking` 留空 |
| 硅基流动 SiliconFlow | `https://api.siliconflow.cn/v1` | 控制台中的完整模型 ID（如 `deepseek-ai/DeepSeek-V3`，以官网模型列表为准） | 示例，以官方文档为准；`thinking` 留空 |
| OpenRouter | `https://openrouter.ai/api/v1` | 形如 `deepseek/deepseek-chat`（以官网模型列表为准） | 示例，以官方文档为准；`thinking` 留空 |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` 等（以官方文档为准） | 示例；国内网络可能无法直连；`thinking` 留空 |
| Ollama（本地模型） | `http://localhost:11434/v1` | `ollama list` 中显示的模型名，如 `qwen2.5:7b` | 需本机已运行 Ollama；`apiKey` 不能为空，可填任意占位字符串；`thinking` 留空 |

兼容性说明：

- 仅支持 OpenAI 兼容的 `POST {baseUrl}/chat/completions` 非流式接口，使用 `Authorization: Bearer <API Key>` 鉴权。不支持 Azure OpenAI 的 `api-key` 请求头/自定义部署路径、Anthropic 或 Gemini 原生接口、流式输出。
- 请求体包含 `model`、`messages`、`temperature`、`max_tokens`、`stream: false`；仅当 `thinking` 非空时附带 `thinking: { type: "disabled" | "enabled" }`。对不支持 `thinking` 参数的服务商请留空。
- `baseUrl` 支持 HTTPS 地址；`http://` 仅允许 `localhost`、`127.0.0.1`。可以填到 `/v1` 等版本前缀，也可以直接填完整的 `/chat/completions` 地址。
- 单次输出上限 2000 tokens（截断时自动提升到 4000 tokens 重试一次），请求超时 60 秒，临时性失败自动重试。发送内容包含系统提示词、岗位 JD（最多 6000 字）和结构化经历（最多 6000 字），建议所选模型上下文不低于 16K。
- 部分推理模型不接受 `temperature`/`max_tokens` 或强制开启思考，可能出现报错或生成较慢，本项目未逐一适配，请优先选择上表兼容的服务商或模型。

## 使用方法

1. 打开 BOSS 直聘或猎聘的岗位详情页。
2. 点击浏览器工具栏中的“职前”图标，或使用页面右侧悬浮标展开面板。
3. **查企业**：点击“查企业”，扩展读取当前岗位的公司名称，并在新标签页打开企查查搜索结果。
4. **上传简历**：首次使用点击“上传简历”，选择 PDF 或 DOCX 文件（最大 10MB，扫描版 PDF 无法解析）。解析结果保存在本地，重新上传会覆盖旧数据。
5. **生成打招呼语**：点击“生成打招呼语”，等待模型返回结果。结果区域可直接点击编辑，确认后点击“复制”。
6. 未上传简历、未识别到 JD、模型未配置、接口失败等情况都会在弹窗内给出对应提示。

## 数据与隐私（重要）

### 生成打招呼语时发送给大模型服务商的内容

点击“生成打招呼语”时，扩展会把你配置的以下内容**直接发送到你填写的大模型服务商 API 地址**（例如 DeepSeek 的服务器），由该服务商处理并返回结果：

- 岗位名称；
- 岗位描述（JD）；
- 从你上传的简历中提取的结构化个人经历（教育经历、工作经历、项目经历、技能、其他信息，以及用于判断应届身份的届别线索）。

以下内容**不会**被发送：简历原文件、姓名、电话、邮箱、微信号、QQ、身份证号、住址等直接隐私字段（解析阶段会移除，发送前还会再次过滤邮箱、手机号和 URL）。

需要了解的限制：

- 请求由扩展在你的浏览器中直接发往你配置的服务商，**不经过作者或任何其他中转服务器**，作者无法查看或保存这些数据；服务商如何处理数据适用其自身的隐私政策，请自行阅读并评估。
- 过滤规则不能保证完全匿名：学校、公司、项目名称、时间段、获奖等信息仍可能识别到你。请不要在简历中填写高度敏感信息，也不要用于你不愿意发送给所选服务商的材料。
- 生成结果仅供参考，发送给 HR 前请核对内容是否真实、准确。

### 本地存储与密钥

- 简历解析结果只写入当前浏览器的 `chrome.storage.local`，不会上传到作者服务器。卸载扩展会清除这些数据。
- API Key 以明文形式保存在扩展目录的 `local.generated.js` 中（或开发者方式生成的同名文件），请勿提交、分享或打包给他人；一旦泄露，请立即到服务商控制台删除或轮换。
- “查企业”仅在本地拼接企查查搜索链接并在新标签页打开，不会把公司名发送到作者服务器。
- 不读取招聘网站上的个人资料、聊天记录或账号信息；不自动投递、不自动联系 HR。

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 用户点击扩展后读取当前标签页 |
| `storage` | 在本地保存简历解析结果 |
| `optional_host_permissions` | 首次生成时按你配置的模型接口域名动态申请访问权限（HTTPS 及本地 localhost/127.0.0.1） |

不申请 `tabs`、`cookies`、`webRequest` 等非必要权限；内容脚本只注入 BOSS 直聘与猎聘。

## 常见问题

- **提示“模型服务未配置，请检查扩展配置”**：确认 `src/config/local.generated.js` 存在且文件名正确（不是 `.txt`），并且 `baseUrl`、`model`、`apiKey` 三项都不为空；修改后需在 `chrome://extensions` 刷新扩展。
- **提示鉴权失败（401/403）**：检查 API Key 是否填写完整、是否已失效或被删除、账户是否有可用余额/权限。
- **提示请求过于频繁（429）**：触发了服务商限流或额度限制，请稍后重试或检查服务商账户额度。
- **提示无法连接模型服务或生成超时**：检查网络、代理/VPN 设置、`baseUrl` 是否拼写正确；部分海外服务在国内可能无法直连。
- **首次生成弹出访问某域名的权限请求**：这是 Chrome 对可选主机权限的授权，需点击允许才能请求模型服务；拒绝后无法生成。
- **上传简历失败**：确认文件为 PDF 或 DOCX、大小不超过 10MB、不是扫描版 PDF 或加密文件。
- **提示页面不支持或识别不到公司/JD**：确认当前在岗位详情页；招聘网站改版可能导致提取失败，可刷新页面重试；仍失败请等待选择器更新。
- **如何更换服务商或模型**：修改 `baseUrl`、`model`、`thinking`，保存并刷新扩展；更换域名后首次生成需重新授权新域名。
- **如何更新扩展**：下载新版 Release 覆盖原文件夹，或 `git pull` 更新源码，再到 `chrome://extensions` 点击刷新并刷新招聘页面。
- **如何清除本地简历数据**：重新上传新简历覆盖，或在 `chrome://extensions` 移除扩展（会同时清除本地数据）。

## 已知限制

- 扫描版 PDF 没有文本层，暂不支持 OCR。
- 企查查使用搜索结果页，不保证直达企业详情页。
- 招聘站点改版可能导致公司名、岗位名或 JD 提取失败，此时请刷新页面或等待选择器更新。
- 真实招聘站点的兼容性回归依赖站点当前 DOM，自动化测试不覆盖真实站点。
- 仅支持 OpenAI 兼容的非流式 `/chat/completions` 接口，其他类型的模型接口不适用。
- 生成内容由大模型基于你的简历和 JD 产生，可能存在表述偏差，请核对后使用。

## 开发与测试

环境要求：Node.js 20 及以上、npm。运行时加载扩展不需要 Node.js，安装依赖仅用于测试。

```bash
npm install
npm test
```

当前自动化测试共 95 项，覆盖站点识别、公司与岗位提取、企查查 URL、简历解析与存储、模型请求与错误处理、内容脚本消息、Service Worker 路由、弹窗主流程、权限与隐私静态检查。详细记录见 [`docs/测试记录.md`](docs/测试记录.md)。

打包 Release 压缩包（白名单收集文件，并自动校验不包含 `.env`、`local.generated.js` 和真实 API Key）：

```bash
npm run pack
```

产物输出到 `dist/zhiqian-v1.0.0.zip`，其中顶层目录为 `zhiqian-v1.0.0/`，解压后即可作为扩展目录加载。

主要目录说明：

```text
manifest.json                  # MV3 清单
src/                           # 扩展运行所需源码、图标与本地解析库
  config/                      # 消息常量、站点配置、模型配置模板
  background/                  # Service Worker
  popup/                       # 弹窗界面
  content/                     # 内容脚本与悬浮面板
  core/                        # 公司/岗位/简历解析
  services/                    # 模型请求、企查查链接、本地存储
  vendor/                      # 本地化的 pdf.js 与 mammoth
scripts/                       # 本地配置生成、Release 打包脚本
tests/                         # 自动化测试（不随 Release 发布）
docs/                          # 内部开发文档（需求、规范、技术方案、测试记录）
```

更多内部文档：[需求文档](docs/需求文档.md)、[项目规范](docs/项目规范.md)、[技术方案](docs/技术方案.md)、[测试记录](docs/测试记录.md)。

## 第三方依赖与许可

- [pdf.js](https://github.com/mozilla/pdf.js)（Mozilla）：Apache License 2.0，许可文件见 `src/vendor/pdfjs/LICENSE`。
- [mammoth](https://github.com/mwilliamson/mammoth.js)：BSD 2-Clause License，许可文件见 `src/vendor/mammoth/LICENSE`。

## 免责声明

- 本项目为个人开源项目，与 BOSS 直聘、猎聘、企查查、DeepSeek 及任何大模型服务商均无关联，也未获得其官方认可或授权。
- 使用本项目时请遵守目标网站的服务条款与适用法律法规，合理控制访问频率。
- 模型调用产生的费用由用户自行承担；生成内容仅供参考，请核对后使用。
- 本软件按“现状”提供，不附带任何明示或暗示的担保。

## License

[MIT](LICENSE) © 2026 panpan-an
