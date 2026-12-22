# 职前

一个帮助求职者在招聘网站快速查询企业、生成 HR 打招呼语的 Chrome 扩展（Manifest V3）。

## 功能

- **企业查询**：在 BOSS 直聘、猎聘岗位详情页读取公司名称，跳转企查查搜索结果页。
- **打招呼语生成**：上传 PDF/DOCX 简历，本地解析为结构化经历并自动移除姓名、电话等隐私字段；阅读当前岗位 JD 后调用大模型生成针对性的开场白；结果可直接点击编辑，一键复制。
- **悬浮入口**：仅在 BOSS 直聘、猎聘岗位详情页显示右侧悬浮标，悬停展开内嵌面板；上传简历后面板自动固定，直到打招呼语生成完成才恢复正常收起。
- **本地优先**：简历只保存在 `chrome.storage.local`，页面信息仅在用户点击后读取。

## 安装

1. 在 GitHub 仓库页面点击 `Code → Download ZIP` 下载项目并解压（解压后的文件夹中应直接看到 `manifest.json`）。
2. 打开 `chrome://extensions`，开启右上角的“开发者模式”。
3. 点击“加载已解压的扩展程序”，选择解压后的项目根目录。
4. 按下方“配置模型”填写自己的 API Key，保存后点击扩展卡片上的刷新按钮。
5. 修改配置或代码后点击扩展卡片上的刷新按钮，并刷新目标招聘页面。

## 配置模型

扩展不内置任何 API Key，需要填写自己的 Key 后才能使用“生成打招呼语”。扩展直连 OpenAI 兼容的 `/chat/completions` 接口，密钥只保存在本地，不会写进仓库。

1. 打开项目中的 `src/config/` 目录，新建文件 `local.generated.js`（注意文件名不要变成 `local.generated.js.txt`）。
2. 将以下内容粘贴进去，把 `apiKey` 换成自己的 API Key：

   ```js
   globalThis.JH = globalThis.JH || {};
   globalThis.JH.localLlmConfig = Object.freeze({
     baseUrl: "https://api.deepseek.com",
     model: "deepseek-flash",
     apiKey: "这里填你的 API Key",
     thinking: "disabled"
   });
   ```

   默认是 DeepSeek 配置；使用其他服务商时修改 `baseUrl`、`model`，并将 `thinking` 改为 `""`。
3. 保存后打开 `chrome://extensions`，点击“职前”卡片上的刷新按钮。
4. 首次点击“生成打招呼语”时，浏览器会按接口域名申请访问权限，点击允许即可。

`local.generated.js` 已被 `.gitignore` 忽略，内含明文 API Key，请勿提交或分享给他人。

## 申请 API Key（以 DeepSeek 为例）

1. 打开 DeepSeek 开放平台 <https://platform.deepseek.com/>，注册并登录。
2. 进入 API Keys 页面，创建新的 API Key 并复制保存（完整 Key 通常只显示一次）。
3. 在充值/账单页面确认账户有可用余额或额度（API 按用量计费，由服务商直接向你收费）。
4. 将 Key 填入 `local.generated.js` 的 `apiKey` 字段，保存后在 `chrome://extensions` 刷新扩展即可。

## 支持的模型服务商

扩展通过 OpenAI 兼容的 `/chat/completions` 接口直连服务商。默认使用 DeepSeek（`https://api.deepseek.com`，模型 `deepseek-flash` / `deepseek-v4-pro`，截至 2026-12-22 官方文档，已实测）。

也支持其他 OpenAI 兼容 `/chat/completions` 接口的服务商：在 `local.generated.js` 中修改 `baseUrl` 和 `model` 即可，`thinking` 留空；具体地址和模型名以各服务商官方文档为准（例如通义千问、智谱、Kimi、OpenAI 等）。

## 使用

1. 打开 BOSS 直聘或猎聘的岗位详情页。
2. 点击工具栏中的“职前”图标，或使用页面右侧悬浮标。
3. 点击“查企业”跳转企查查搜索页。
4. 首次使用点击“上传简历”选择 PDF/DOCX（最大 10MB），解析结果保存在本地。
5. 点击“生成打招呼语”，检查内容后点击“复制”。

未上传简历、未识别到 JD、模型未配置、接口失败等情况都会在弹窗内给出明确提示。

## 测试

自动化回归测试使用 Node 内置测试运行器与 jsdom，不参与扩展打包。

环境要求：Node.js 20 及以上、npm。

```bash
npm install
npm test
```

测试覆盖站点识别、公司与岗位提取、企查查 URL、简历解析与存储、模型请求与错误处理、内容脚本消息、Service Worker 路由、弹窗主流程、权限与隐私静态检查。详细记录见 [`docs/测试记录.md`](docs/测试记录.md)。

真实招聘站点的 DOM 会变化，扩展加载后的站点回归仍需按 `docs/测试记录.md` 的手工清单验证。

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 用户点击扩展后读取当前标签页 |
| `storage` | 在本地保存简历解析结果 |
| `optional_host_permissions` | 首次生成时按模型接口域名动态申请访问权限；支持 HTTPS 地址及本地 `http://localhost`、`http://127.0.0.1`（如本地 Ollama） |

不申请 `tabs`、`cookies`、`webRequest` 等非必要权限；内容脚本只注入 BOSS 直聘与猎聘。

## 隐私

- 简历原文件不上传，解析在浏览器本地完成。
- 解析时会先移除姓名、电话、邮箱、微信号、QQ、身份证号、住址等隐私字段，原文与结构化结果都不保留这些信息。
- 解析结果只写入 `chrome.storage.local`；API Key 仅保存在本地的 `local.generated.js` 中。
- 点击“生成打招呼语”时，岗位名称、岗位 JD 与结构化经历会直接发送给你在 `local.generated.js` 中配置的大模型服务商（发送前还会再次过滤邮箱、手机号和 URL），由其按自身隐私政策处理；请求不经过作者或任何中转服务器。
- 过滤不能保证完全匿名，学校、公司、项目名称等仍可能识别到本人，请勿上传高度敏感信息。
- 本项目没有作者后端，不收取任何费用；模型调用费用由你直接向服务商支付。
- 不读取招聘网站上的个人资料、聊天记录或账号信息；不自动投递、不自动联系 HR。

## 已知限制

- 扫描版 PDF 没有文本层，暂不支持 OCR。
- 企查查使用搜索结果页，不保证直达企业详情页。
- 招聘站点改版可能导致提取失败，此时请刷新页面或等待选择器更新。
- 真实站点的手工兼容性回归尚待完成，见测试记录。

## 许可证

本项目采用 [MIT](LICENSE) 许可证。第三方依赖许可：pdf.js（Apache-2.0，见 `src/vendor/pdfjs/LICENSE`）、mammoth（BSD-2-Clause，见 `src/vendor/mammoth/LICENSE`）。
