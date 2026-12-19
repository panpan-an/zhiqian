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

test("模型配置：thinking 仅在显式配置时随请求发送", async () => {
  const disabled = setupLlm({ ...CONFIG, thinking: "disabled" });
  disabled.dom.window.__nextResponse = () => successResponse("您好，3年前端开发经验。");

  await disabled.dom.window.JH.llm.generateGreeting(greetingPayload());
  const disabledBody = JSON.parse(disabled.requests[0].options.body);
  assert.deepEqual(disabledBody.thinking, { type: "disabled" });

  const defaulted = setupLlm(CONFIG);
  defaulted.dom.window.__nextResponse = () => successResponse("您好，3年前端开发经验。");

  await defaulted.dom.window.JH.llm.generateGreeting(greetingPayload());
  const defaultedBody = JSON.parse(defaulted.requests[0].options.body);
  assert.equal("thinking" in defaultedBody, false);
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
  assert.equal(body.temperature, 0.7);
  assert.equal(body.max_tokens, 2000);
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

test("生成提示词：前沿亮点、自然口语、固定礼貌结尾、应届生硬性补充与不编造", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  dom.window.__nextResponse = () =>
    successResponse("您好，3年前端开发经验，熟悉 React 与 TypeScript。");

  await dom.window.JH.llm.generateGreeting(greetingPayload());

  const body = JSON.parse(requests[0].options.body);
  const systemMessage = body.messages.find((message) => message.role === "system").content;
  const userMessage = body.messages.find((message) => message.role === "user").content;

  assert.match(systemMessage, /前 15 个字/);
  assert.match(systemMessage, /提炼 1-2 个最关键要求/);
  assert.match(systemMessage, /不要照抄 JD 原句/);
  assert.match(systemMessage, /第一人称口语/);
  assert.match(systemMessage, /希望能进一步沟通/);
  assert.match(systemMessage, /期待有机会进一步沟通/);
  assert.match(systemMessage, /不得用“想聊聊\/看能不能帮上忙\/聊聊看”/);
  assert.match(systemMessage, /硬性要求/);
  assert.match(systemMessage, /且全文只出现一次/);
  assert.match(systemMessage, /届别已出现即视为已表达应届身份/);
  assert.match(systemMessage, /不必再写“应届生”字样/);
  assert.match(systemMessage, /信息只出现一次（硬性去重）/);
  assert.match(systemMessage, /文艺学＝文艺学专业/);
  assert.match(systemMessage, /仅当第①条未触发时/);
  assert.match(systemMessage, /禁止出现“应届生\/应届\/XX届\/大四\/在校”/);
  assert.match(systemMessage, /100-160 字/);
  assert.match(systemMessage, /重复的删掉后出现的那次/);
  assert.match(systemMessage, /反例特征/);
  assert.match(systemMessage, /正例特征/);
  assert.match(systemMessage, /不要照搬任何固定句子/);
  assert.match(systemMessage, /不得推断或编造/);
  assert.match(systemMessage, /JD 写27届也不改/);
  assert.match(systemMessage, /绝不能用 JD 里的招聘届别/);

  assert.match(userMessage, /前 15 个字/);
  assert.match(userMessage, /不得照抄或换词复述 JD/);
  assert.match(userMessage, /第一人称口语/);
  assert.match(userMessage, /结尾用“希望能进一步沟通”/);
  assert.match(userMessage, /本 JD 是否明确接受应届生：否/);
  assert.match(userMessage, /即使简历显示你是应届生也不写/);
  assert.match(userMessage, /应届生身份（硬性）/);
  assert.match(userMessage, /且必须写/);
  assert.match(userMessage, /且必须写、全文只出现一次/);
  assert.match(userMessage, /届别已出现即视为已表达应届身份/);
  assert.match(userMessage, /去重（硬性）/);
  assert.match(userMessage, /只补充未出现的信息/);
  assert.match(userMessage, /100-160 字/);
  assert.match(userMessage, /绝不能写 JD 里的招聘届别/);
  assert.match(userMessage, /实习到岗/);
  assert.match(userMessage, /简历身份线索/);
  assert.match(userMessage, /一律不得编造/);
});

test("生成提示词：无相关经验时要求写可迁移经验，禁止把不相关经历包装成岗位经验", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  dom.window.__nextResponse = () =>
    successResponse("您好，5年客户对接与需求梳理经验，擅长跨团队推进，希望转向运营岗位。");

  await dom.window.JH.llm.generateGreeting(
    greetingPayload({
      jd: "招聘运营专员，要求具备用户沟通与数据分析能力。",
      structured: {
        education: [],
        work: [
          {
            period: "2020-2025",
            title: "示例公司 客服专员",
            details: "负责客户对接与需求梳理。"
          }
        ],
        projects: [],
        skills: ["Excel"]
      }
    })
  );

  const body = JSON.parse(requests[0].options.body);
  const systemMessage = body.messages.find((message) => message.role === "system").content;
  const userMessage = body.messages.find((message) => message.role === "user").content;

  assert.match(systemMessage, /没有就直接写最可迁移的真实经验或能力/);
  assert.match(systemMessage, /严禁把不相关的经历写成目标岗位或相关领域经验/);
  assert.match(systemMessage, /不得把销售、客服等不相关经历改写成目标岗位或相关领域经验/);
  assert.match(systemMessage, /转行\/跨岗（无直接相关经验）/);
  assert.match(systemMessage, /不得为了贴“前 15 字亮点”编造或借用岗位经验/);
  assert.match(systemMessage, /不得虚构、不得移花接木/);
  assert.match(systemMessage, /绝不可把其他岗位经历写成目标岗位经验/);
  assert.match(systemMessage, /写完自检：开头 15 字里提到的经验、年限、岗位是否都能在简历里找到原文依据/);

  assert.match(userMessage, /没有直接相关经验时写最可迁移的真实经验或能力/);
  assert.match(userMessage, /不得把不相关岗位写成目标岗位经验/);
  assert.match(userMessage, /转行\/跨岗处理/);
  assert.match(userMessage, /严禁写成“有 X 年 XX（目标岗位）经验”或任何简历里没有的经验表述/);
});

test("身份线索：按毕业年份给出届别与应届判断", () => {
  const { dom } = setupLlm(CONFIG);
  const buildIdentityHint = dom.window.JH.llm.buildIdentityHint;
  const now = new Date("2026-03-01T00:00:00Z");

  const fresh = buildIdentityHint(
    { education: [{ period: "2022-2026", title: "示例大学 计算机科学与技术" }] },
    now
  );
  assert.match(fresh, /简历身份线索/);
  assert.match(fresh, /当前年份：2026/);
  assert.match(fresh, /2026 年（约 26 届）/);
  assert.match(fresh, /身份优先并入开头亮点/);
  assert.match(fresh, /身份元素（专业\/学历\/届别\/应届身份）全文各只写一次/);
  assert.match(fresh, /届别必须写 26 届/);
  assert.match(fresh, /不能用 JD 里的招聘届别/);
  assert.match(fresh, /身份元素（专业\/学历\/届别\/应届身份）全文各只写一次/);

  const graduated = buildIdentityHint(
    { education: [{ period: "2018-2022", title: "示例大学 计算机" }] },
    now
  );
  assert.match(graduated, /不要自称应届生/);

  const inProgress = buildIdentityHint(
    { education: [{ period: "2022-至今", title: "示例大学 计算机" }] },
    now
  );
  assert.match(inProgress, /在读/);

  const none = buildIdentityHint({ education: [] }, now);
  assert.equal(none, "");
});

test("生成结果去重：亮点写过的身份信息不再重复", async () => {
  const { dom } = setupLlm(CONFIG);
  const dedupe = dom.window.JH.llm.dedupeIdentity;

  const greeting = dedupe(
    "您好，文艺学硕士，文字功底扎实。我是文艺学专业26届应届生，做过办公室助理的数据整理与流程跟进，希望能进一步沟通。"
  );
  assert.doesNotMatch(greeting, /文艺学专业/);
  assert.equal((greeting.match(/文艺学/g) || []).length, 1);
  assert.equal((greeting.match(/26届/g) || []).length, 1);
  assert.match(greeting, /26届应届生/);
  assert.match(greeting, /办公室助理/);

  const merged = dedupe(
    "您好，26届文艺学硕士，文字功底扎实。我是文艺学专业26届应届生，做过办公室助理的数据整理与流程跟进，希望能进一步沟通。"
  );
  assert.doesNotMatch(merged, /我是/);
  assert.equal((merged.match(/文艺学/g) || []).length, 1);
  assert.equal((merged.match(/26届/g) || []).length, 1);
  assert.match(merged, /办公室助理/);

  const degree = dedupe(
    "您好，硕士学历，3年运营经验。我是硕士研究生，做过公众号运营，希望能进一步沟通。"
  );
  assert.equal((degree.match(/硕士/g) || []).length, 1);
  assert.doesNotMatch(degree, /我是/);

  const untouched = "您好，3年前端开发经验，熟悉 React 与 TypeScript，希望能进一步沟通。";
  assert.equal(dedupe(untouched), untouched);
});

test("生成结果：返回前自动去除重复身份信息", async () => {
  const { dom } = setupLlm(CONFIG);
  dom.window.__nextResponse = () =>
    successResponse(
      "您好，文艺学硕士，文字功底扎实。我是文艺学专业26届应届生，做过办公室助理的数据整理与流程跟进，希望能进一步沟通。"
    );

  const greeting = await dom.window.JH.llm.generateGreeting(
    greetingPayload({
      jd: "招聘行政助理，欢迎应届毕业生。",
      structured: {
        education: [{ period: "2022-2026", title: "示例大学 文艺学 硕士", details: "" }],
        work: [
          {
            period: "2025-2026",
            title: "示例公司 办公室助理",
            details: "负责数据整理与流程跟进。"
          }
        ],
        projects: [],
        skills: ["文字写作"]
      }
    })
  );

  assert.equal((greeting.match(/文艺学/g) || []).length, 1);
  assert.equal((greeting.match(/26届/g) || []).length, 1);
  assert.match(greeting, /办公室助理/);
});

test("应届识别：仅 JD 明确提及应届或届别时视为接受", () => {
  const { dom } = setupLlm(CONFIG);
  const detect = dom.window.JH.llm.jdMentionsFreshGraduates;

  assert.equal(detect("要求 3 年以上前端经验，熟悉 React"), false);
  assert.equal(detect("欢迎应届毕业生加入"), true);
  assert.equal(detect("面向2027届毕业生"), true);
  assert.equal(detect("不接受应届生"), false);
});

test("生成请求：JD 招27届时不改求职者自身26届", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  dom.window.__nextResponse = () => successResponse("您好，3年前端开发经验。");

  await dom.window.JH.llm.generateGreeting(
    greetingPayload({
      jd: "面向2027届毕业生，要求熟悉 React 与 TypeScript。",
      structured: {
        education: [{ period: "2022-2026", title: "示例大学 计算机科学与技术" }],
        work: [],
        projects: [],
        skills: ["JavaScript", "React"]
      }
    })
  );

  const body = JSON.parse(requests[0].options.body);
  const userMessage = body.messages.find((message) => message.role === "user").content;
  assert.match(userMessage, /本 JD 是否明确接受应届生：是/);
  assert.match(userMessage, /约 26 届/);
  assert.match(userMessage, /不能用 JD 里的招聘届别/);
  assert.doesNotMatch(userMessage, /你的届别只能写约 27 届/);
  assert.match(userMessage, /JD 写别的届别也不改/);
});

test("生成提示词：简历其他信息会作为补充经历传入", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  dom.window.__nextResponse = () => successResponse("您好，可随时到岗，实习 6 个月。");

  await dom.window.JH.llm.generateGreeting(
    greetingPayload({
      structured: {
        education: [],
        work: [],
        projects: [],
        skills: ["React"],
        other: [{ period: "", title: "求职意向", details: "到岗时间：随时到岗；实习时长：6 个月" }]
      }
    })
  );

  const body = JSON.parse(requests[0].options.body);
  const userMessage = body.messages.find((message) => message.role === "user").content;
  assert.match(userMessage, /【其他信息】/);
  assert.match(userMessage, /随时到岗/);
  assert.match(userMessage, /实习时长：6 个月/);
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
  assert.equal(JSON.parse(requests[0].options.body).max_tokens, 2000);
  assert.equal(JSON.parse(requests[1].options.body).max_tokens, 4000);
});

test("生成重试：推理模型思考占满输出、content 为空时自动扩大 max_tokens 并重试", async () => {
  const { dom, requests } = setupLlm(CONFIG);
  let call = 0;
  dom.window.__nextResponse = () => {
    call += 1;
    if (call === 1) {
      return jsonResponse({
        choices: [
          {
            message: { content: "", reasoning_content: "先分析岗位要求，再组织开场白……" },
            finish_reason: "length"
          }
        ]
      });
    }
    return successResponse("您好，3年前端开发经验，熟悉 React 与 TypeScript。");
  };

  const greeting = await dom.window.JH.llm.generateGreeting(greetingPayload());

  assert.equal(greeting, "您好，3年前端开发经验，熟悉 React 与 TypeScript。");
  assert.equal(requests.length, 2);
  assert.equal(JSON.parse(requests[0].options.body).max_tokens, 2000);
  assert.equal(JSON.parse(requests[1].options.body).max_tokens, 4000);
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
