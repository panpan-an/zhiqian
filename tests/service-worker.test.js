const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readProjectFile } = require("./helpers/harness");

const LLM_CONFIG = {
  baseUrl: "https://api.example.com/v1",
  model: "demo-model",
  apiKey: "sk-test-key"
};

function setupWorker(options = {}) {
  const calls = { tabsCreate: [], fetch: [], listener: null };

  const context = {
    console,
    URL,
    AbortController,
    Uint8Array,
    TextEncoder,
    setTimeout,
    clearTimeout,
    fetch: async (url, request) => {
      calls.fetch.push({ url, request });
      if (options.fetch) return options.fetch(url, request);
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "您好，这是模拟生成结果。" } }] })
      };
    },
    chrome: {
      runtime: {
        getURL: (relativePath) => `chrome-extension://test/${relativePath}`,
        onMessage: {
          addListener(listener) {
            calls.listener = listener;
          }
        }
      },
      tabs: {
        create: async (createOptions) => {
          calls.tabsCreate.push(createOptions);
          if (options.createFails) throw new Error("cannot create tab");
          return { id: 11, ...createOptions };
        }
      }
    }
  };

  context.importScripts = (...paths) => {
    for (const path of paths) {
      const relativePath = path.replace("chrome-extension://test/", "");
      if (relativePath === "src/config/local.generated.js") {
        if (!options.config) throw new Error("no local config");
        vm.runInContext(
          `globalThis.JH = globalThis.JH || {};
           globalThis.JH.localLlmConfig = ${JSON.stringify(options.config)};`,
          context
        );
        continue;
      }
      vm.runInContext(readProjectFile(relativePath), context, { filename: relativePath });
    }
  };

  vm.createContext(context);
  vm.runInContext(readProjectFile("src/background/service-worker.js"), context, {
    filename: "src/background/service-worker.js"
  });

  return { context, calls };
}

function sendWorkerMessage(calls, message) {
  return new Promise((resolve, reject) => {
    try {
      const result = calls.listener(message, {}, resolve);
      if (result !== true) setTimeout(() => resolve(undefined), 0);
    } catch (error) {
      reject(error);
    }
  });
}

test("Service Worker：OPEN_QCC 构造搜索 URL 并创建标签页", async () => {
  const { calls } = setupWorker();

  const response = await sendWorkerMessage(calls, {
    type: "JH_OPEN_QCC",
    payload: { companyName: "北京示例科技有限公司" }
  });

  assert.equal(response.ok, true);
  assert.equal(response.data.tabId, 11);
  assert.equal(calls.tabsCreate.length, 1);
  assert.equal(
    calls.tabsCreate[0].url,
    `https://www.qcc.com/web/search?key=${encodeURIComponent("北京示例科技有限公司")}`
  );
});

test("Service Worker：OPEN_QCC 缺少公司名或创建失败均返回错误", async () => {
  const missing = setupWorker();
  const missingResponse = await sendWorkerMessage(missing.calls, {
    type: "JH_OPEN_QCC",
    payload: {}
  });
  assert.equal(missingResponse.ok, false);
  assert.equal(missingResponse.error.code, "COMPANY_NOT_FOUND");
  assert.equal(missing.calls.tabsCreate.length, 0);

  const failed = setupWorker({ createFails: true });
  const failedResponse = await sendWorkerMessage(failed.calls, {
    type: "JH_OPEN_QCC",
    payload: { companyName: "示例公司" }
  });
  assert.equal(failedResponse.ok, false);
  assert.equal(failedResponse.error.code, "QCC_OPEN_FAILED");
});

test("Service Worker：未配置模型时状态为未配置", async () => {
  const { calls } = setupWorker();

  const response = await sendWorkerMessage(calls, { type: "JH_GET_LLM_STATUS" });

  assert.equal(response.ok, true);
  assert.equal(response.data.configured, false);
  assert.equal(response.data.origin, "");
});

test("Service Worker：已配置模型时返回模型与接口 origin", async () => {
  const { calls } = setupWorker({ config: LLM_CONFIG });

  const response = await sendWorkerMessage(calls, { type: "JH_GET_LLM_STATUS" });

  assert.equal(response.ok, true);
  assert.equal(response.data.configured, true);
  assert.equal(response.data.model, "demo-model");
  assert.equal(response.data.origin, "https://api.example.com");
});

test("Service Worker：GENERATE_GREETING 未配置时直接返回错误", async () => {
  const { calls } = setupWorker();

  const response = await sendWorkerMessage(calls, {
    type: "JH_GENERATE_GREETING",
    payload: { jobTitle: "前端开发工程师", jd: "要求熟悉 React。", structured: { skills: ["React"] } }
  });

  assert.equal(response.ok, false);
  assert.equal(response.error.code, "LLM_NOT_CONFIGURED");
  assert.equal(calls.fetch.length, 0);
});

test("Service Worker：GENERATE_GREETING 成功路由并返回结果", async () => {
  const { calls } = setupWorker({ config: LLM_CONFIG });

  const response = await sendWorkerMessage(calls, {
    type: "JH_GENERATE_GREETING",
    payload: {
      jobTitle: "前端开发工程师",
      jd: "负责招聘平台前端开发，要求熟悉 React 与 TypeScript。",
      structured: {
        work: [{ period: "2022-至今", title: "示例公司 前端开发", details: "负责 React 项目。" }],
        skills: ["React", "TypeScript"]
      }
    }
  });

  assert.equal(response.ok, true);
  assert.equal(response.data.greeting, "您好，这是模拟生成结果。");
  assert.equal(calls.fetch.length, 1);
  assert.equal(calls.fetch[0].url, "https://api.example.com/v1/chat/completions");
});

test("Service Worker：GENERATE_GREETING 模型鉴权失败透传错误码", async () => {
  const { calls } = setupWorker({
    config: LLM_CONFIG,
    fetch: async () => ({ ok: false, status: 401, json: async () => ({}) })
  });

  const response = await sendWorkerMessage(calls, {
    type: "JH_GENERATE_GREETING",
    payload: {
      jobTitle: "前端开发工程师",
      jd: "要求熟悉 React。",
      structured: { skills: ["React"] }
    }
  });

  assert.equal(response.ok, false);
  assert.equal(response.error.code, "LLM_AUTH_FAILED");
});

test("Service Worker：未知消息不返回响应", async () => {
  const { calls } = setupWorker();

  const response = await sendWorkerMessage(calls, { type: "UNKNOWN_MESSAGE" });

  assert.equal(response, undefined);
});
