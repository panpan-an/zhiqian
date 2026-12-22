// 职前 本地模型配置模板
// 使用方法：
//   1. 复制本文件为同目录下的 local.generated.js（去掉文件名里的 .example）
//   2. 在 apiKey 的引号内填写你的大模型 API Key
//   3. 使用其他兼容服务商时，修改 baseUrl 和 model；非 DeepSeek 服务建议将 thinking 留空（""）
//   4. 保存后打开 chrome://extensions，点击“职前”卡片上的刷新按钮
//
// 默认值对应 DeepSeek：baseUrl https://api.deepseek.com，model deepseek-flash
// thinking 填 "disabled" 可关闭 DeepSeek 默认开启的思考模式，明显提速
// 注意：local.generated.js 已被 .gitignore 忽略，内含明文 Key，请勿提交或分享给他人
globalThis.JH = globalThis.JH || {};
globalThis.JH.localLlmConfig = Object.freeze({
  baseUrl: "https://api.deepseek.com",
  model: "deepseek-flash",
  apiKey: "",
  thinking: "disabled"
});
