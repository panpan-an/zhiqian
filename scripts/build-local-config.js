const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const ENV_PATH = path.join(ROOT, ".env");
const OUTPUT_PATH = path.join(ROOT, "src", "config", "local.generated.js");

function parseEnv(source) {
  const values = {};

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^export\s+/, "");
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf("=");
    if (separator <= 0) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }

  return values;
}

function build() {
  if (!fs.existsSync(ENV_PATH)) {
    console.error("未找到 .env，请先创建并填写模型配置");
    process.exit(1);
  }

  const env = parseEnv(fs.readFileSync(ENV_PATH, "utf8"));
  const thinking = String(env.JH_LLM_THINKING || "").trim().toLowerCase();
  const config = {
    baseUrl: env.JH_LLM_BASE_URL || env.DEEPSEEK_BASE_URL || "",
    model: env.JH_LLM_MODEL || env.DEEPSEEK_MODEL || "",
    apiKey: env.JH_LLM_API_KEY || env.DEEPSEEK_API_KEY || "",
    thinking: thinking === "enabled" || thinking === "disabled" ? thinking : ""
  };

  const lines = [
    "// 由 scripts/build-local-config.js 根据 .env 生成，请勿手动编辑，也勿提交",
    "globalThis.JH = globalThis.JH || {};",
    `globalThis.JH.localLlmConfig = Object.freeze(${JSON.stringify(config, null, 2)});`,
    ""
  ];

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, lines.join("\n"), "utf8");

  const configured = Boolean(config.baseUrl && config.model && config.apiKey);
  console.log(`已生成 ${path.relative(ROOT, OUTPUT_PATH)}`);
  console.log(configured ? "模型配置已就绪" : "警告：BASE_URL / MODEL / API_KEY 存在空值");
}

build();
