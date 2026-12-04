const test = require("node:test");
const assert = require("node:assert/strict");
const { createDom, loadScripts } = require("./helpers/harness");

function setupLlm(config) {
  const dom = createDom({ url: "https://extension.invalid/popup.html" });
  loadScripts(dom.window, ["messages", "llm"]);
  if (config) dom.window.JH.localLlmConfig = config;

  const requests = [];
  dom.window.fetch = async (url, options) => {
    requests.push({ url, options });
    return dom.window.__nextResponse();
  };

  return { dom, requests };
}

const CONFIG = {
  baseUrl: "https://api.example.com/v1/",
  model: "demo-model",
  apiKey: "sk-test-key"
};

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

function successResponse(content) {
  return jsonResponse({ choices: [{ message: { content } }] });
}

function greetingPayload(overrides = {}) {
  return {
    jobTitle: "前端开发工程师",
    jd: "负责招聘平台前端开发，要求熟悉 JavaScript 与 React。",
    structured: {
      education: [{ period: "2019-2023", title: "示例大学 计算机", details: "本科" }],
      work: [
        {
          period: "2023-至今",
          title: "示例网络科技有限公司 前端开发工程师",
          details: "负责招聘平台前端开发，使用 React 与 TypeScript。"
        }
      ],
      projects: [],
      skills: ["JavaScript", "React", "TypeScript"]
    },
    ...overrides
  };
}

test("模型配置：URL 规范化与接口地址拼接", () => {
  const { dom } = setupLlm();
  const llm = dom.window.JH.llm;

  assert.equal(llm.normalizeBaseUrl("https://api.example.com/v1/"), "https://api.example.com/v1");
  assert.equal(llm.normalizeBaseUrl("http://localhost:8787/v1/"), "http://localhost:8787/v1");
  assert.equal(llm.normalizeBaseUrl("http://127.0.0.1:8787/"), "http://127.0.0.1:8787");
  assert.equal(llm.normalizeBaseUrl("http://api.example.com/v1"), "");
  assert.equal(llm.normalizeBaseUrl("ftp://api.example.com/v1"), "");
  assert.equal(llm.normalizeBaseUrl("not a url"), "");

  assert.equal(llm.buildEndpoint("https://api.example.com/v1"), "https://api.example.com/v1/chat/completions");
  assert.equal(
    llm.buildEndpoint("https://api.example.com/v1/chat/completions"),
    "https://api.example.com/v1/chat/completions"
  );
  assert.equal(llm.buildEndpoint(""), "");
});

test("模型配置：状态区分已配置与未配置", () => {
  const configured = setupLlm(CONFIG);
  assert.deepEqual(JSON.parse(JSON.stringify(configured.dom.window.JH.llm.getStatus())), {
    configured: true,
    model: "demo-model",
    origin: "https://api.example.com"
  });

  const missingKey = setupLlm({ baseUrl: CONFIG.baseUrl, model: "demo-model", apiKey: "" });
  assert.equal(missingKey.dom.window.JH.llm.isConfigured(), false);
  assert.equal(missingKey.dom.window.JH.llm.getStatus().configured, false);
});

test("生成拦截：未配置、JD 缺失、可用经历缺失都不请求接口", async () => {
  const unconfigured = setupLlm();
  await assert.rejects(
    unconfigured.dom.window.JH.llm.generateGreeting(greetingPayload()),
    (error) => error.code === "LLM_NOT_CONFIGURED"
  );
  assert.equal(unconfigured.requests.length, 0);

  const missingJd = setupLlm(CONFIG);
  await assert.rejects(
    missingJd.dom.window.JH.llm.generateGreeting(greetingPayload({ jd: "   " })),
    (error) => error.code === "JD_NOT_FOUND"
  );
  assert.equal(missingJd.requests.length, 0);

  const missingResume = setupLlm(CONFIG);
  await assert.rejects(
    missingResume.dom.window.JH.llm.generateGreeting(
      greetingPayload({ structured: { education: [], work: [], projects: [], skills: [] } })
    ),
    (error) => error.code === "RESUME_MISSING"
  );
  assert.equal(missingResume.requests.length, 0);
});

test("生成请求：参数正确，仅发送结构化经历并过滤邮箱、手机号、URL", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  dom.window.__nextResponse = () =>
    successResponse('```text\n"您好，我是前端开发工程师，有 React 项目经验。"\n```');

  const greeting = await dom.window.JH.llm.generateGreeting(
    greetingPayload({
      jd: "要求熟悉 React。简历投递 test@example.com，联系 13800138000，详见 https://secret.example.com/info",
      structured: {
        education: [{ period: "2019-2023", title: "示例大学", details: "联系方式 a@b.com" }],
        work: [
          {
            period: "2023-至今",
            title: "示例公司 前端开发工程师",
            details: "邮箱 work@example.com，电话 13900139000，主页 https://work.example.com，负责 React 项目。"
          }
        ],
        projects: [],
        skills: ["React", "TypeScript"]
      }
    })
  );

  assert.equal(greeting, "您好，我是前端开发工程师，有 React 项目经验。");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://api.example.com/v1/chat/completions");
  assert.equal(requests[0].options.method, "POST");
  assert.equal(requests[0].options.headers.Authorization, "Bearer sk-test-key");
  assert.equal(requests[0].options.headers["Content-Type"], "application/json");

  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.model, "demo-model");
  assert.equal(body.temperature, 0.6);
  assert.equal(body.max_tokens, 800);
  assert.equal(body.stream, false);

  const userMessage = body.messages.find((message) => message.role === "user").content;
  assert.match(userMessage, /岗位名称：前端开发工程师/);
  assert.match(userMessage, /\[邮箱已隐藏\]/);
  assert.match(userMessage, /\[电话已隐藏\]/);
  assert.doesNotMatch(userMessage, /test@example\.com/);
  assert.doesNotMatch(userMessage, /13800138000/);
  assert.doesNotMatch(userMessage, /https?:\/\//);
  assert.doesNotMatch(userMessage, /work@example\.com/);
  assert.doesNotMatch(userMessage, /13900139000/);
});

test("生成请求：兼容数组形式的 content 并清理引号", async () => {
  const { dom } = setupLlm(CONFIG);
  dom.window.__nextResponse = () =>
    jsonResponse({
      choices: [{ message: { content: [{ type: "text", text: "“您好，这是数组内容。”" }] } }]
    });

  const greeting = await dom.window.JH.llm.generateGreeting(greetingPayload());
  assert.equal(greeting, "您好，这是数组内容。");
});

test("生成重试：内容被截断时自动扩大 max_tokens 并重试一次", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  let call = 0;
  dom.window.__nextResponse = () => {
    call += 1;
    if (call === 1) {
      return jsonResponse({
        choices: [{ message: { content: "您好，我是前端工程师，熟悉" }, finish_reason: "length" }]
      });
    }
    return successResponse("您好，我是前端工程师，有完整的 React 项目经验。");
  };

  const greeting = await dom.window.JH.llm.generateGreeting(greetingPayload());

  assert.equal(greeting, "您好，我是前端工程师，有完整的 React 项目经验。");
  assert.equal(requests.length, 2);
  assert.equal(JSON.parse(requests[0].options.body).max_tokens, 800);
  assert.equal(JSON.parse(requests[1].options.body).max_tokens, 1200);
});

test("生成失败：持续截断只重试一次并提示内容不完整", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  dom.window.__nextResponse = () =>
    jsonResponse({
      choices: [{ message: { content: "您好，我是前端" }, finish_reason: "length" }]
    });

  await assert.rejects(
    dom.window.JH.llm.generateGreeting(greetingPayload()),
    (error) => error.code === "LLM_REQUEST_FAILED" && /不完整/.test(error.message)
  );
  assert.equal(requests.length, 2);
});

test("生成重试：瞬时网络失败自动重试一次并成功", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  let call = 0;
  dom.window.__nextResponse = () => {
    call += 1;
    if (call === 1) throw new Error("network down");
    return successResponse("您好，这是一次成功生成的打招呼语。");
  };

  const greeting = await dom.window.JH.llm.generateGreeting(greetingPayload());

  assert.equal(greeting, "您好，这是一次成功生成的打招呼语。");
  assert.equal(requests.length, 2);
});

test("生成失败：鉴权错误不自动重试", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  dom.window.__nextResponse = () => jsonResponse({ error: "unauthorized" }, 401);

  await assert.rejects(
    dom.window.JH.llm.generateGreeting(greetingPayload()),
    (error) => error.code === "LLM_AUTH_FAILED"
  );
  assert.equal(requests.length, 1);
});

test("生成失败：401/403 返回鉴权错误，其他状态返回请求失败", async () => {
  const cases = [
    [401, "LLM_AUTH_FAILED"],
    [403, "LLM_AUTH_FAILED"],
    [429, "LLM_REQUEST_FAILED"],
    [500, "LLM_REQUEST_FAILED"]
  ];

  for (const [status, code] of cases) {
    const { dom } = setupLlm(CONFIG);
    dom.window.__nextResponse = () => jsonResponse({ error: "failed" }, status);
    await assert.rejects(
      dom.window.JH.llm.generateGreeting(greetingPayload()),
      (error) => error.code === code
    );
  }
});

test("生成失败：非 JSON、空内容、超时、网络异常都有明确错误", async () => {
  const nonJson = setupLlm(CONFIG);
  nonJson.dom.window.__nextResponse = () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new Error("invalid json");
    }
  });
  await assert.rejects(
    nonJson.dom.window.JH.llm.generateGreeting(greetingPayload()),
    (error) => error.code === "LLM_REQUEST_FAILED"
  );

  const empty = setupLlm(CONFIG);
  empty.dom.window.__nextResponse = () => jsonResponse({ choices: [{ message: { content: "  " } }] });
  await assert.rejects(
    empty.dom.window.JH.llm.generateGreeting(greetingPayload()),
    (error) => error.code === "LLM_REQUEST_FAILED"
  );

  const timeout = setupLlm(CONFIG);
  timeout.dom.window.fetch = async () => {
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  };
  await assert.rejects(
    timeout.dom.window.JH.llm.generateGreeting(greetingPayload()),
    (error) => error.code === "LLM_REQUEST_FAILED" && /超时/.test(error.message)
  );

  const network = setupLlm(CONFIG);
  network.dom.window.fetch = async () => {
    throw new Error("network down");
  };
  await assert.rejects(
    network.dom.window.JH.llm.generateGreeting(greetingPayload()),
    (error) => error.code === "LLM_REQUEST_FAILED" && /无法连接/.test(error.message)
  );
});

test("输入截断：JD、经历条数与单条详情长度受限", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  dom.window.__nextResponse = () => successResponse("您好，这是生成结果。");

  const manyEntries = Array.from({ length: 12 }, (_, index) => ({
    period: `2020-202${index % 10}`,
    title: `经历 ${index}`,
    details: "细节".repeat(1000)
  }));

  await dom.window.JH.llm.generateGreeting(
    greetingPayload({
      jd: "岗位要求".repeat(4000),
      structured: { education: manyEntries, work: manyEntries, projects: manyEntries, skills: [] }
    })
  );

  const body = JSON.parse(requests[0].options.body);
  const userMessage = body.messages.find((message) => message.role === "user").content;
  assert.equal(userMessage.includes("经历 8"), false);
  assert.equal(userMessage.includes("经历 7"), true);
  assert.equal(userMessage.length < 15000, true);
});
