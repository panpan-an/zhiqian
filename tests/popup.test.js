const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createDom,
  loadScripts,
  installChrome,
  readProjectFile,
  JH_OK,
  JH_FAIL,
  flush
} = require("./helpers/harness");

const POPUP_HTML = readProjectFile("src/popup/popup.html");
const CONFIGURED_STATUS = { ok: true, data: { configured: true, origin: "https://api.example.com" } };

const RESUME_TEXT = [
  "李四",
  "教育经历",
  "2018.09-2022.06 示例大学 软件工程",
  "工作经历",
  "2022.07-至今 示例网络科技有限公司 前端开发工程师",
  "负责招聘平台前端开发与组件库维护",
  "项目经历",
  "2023.03-2024.01 招聘平台重构项目",
  "使用 React 与 TypeScript 重构核心页面",
  "专业技能",
  "JavaScript、React、TypeScript"
].join("\n");

const JOB_CONTEXT = {
  jobTitle: "前端开发工程师",
  jd: "负责招聘平台前端开发，要求熟悉 React 与 TypeScript。",
  url: "https://www.zhipin.com/job_detail/demo.html"
};

function setupPopup(options = {}) {
  const dom = createDom({
    url: "chrome-extension://test/src/popup/popup.html",
    html: POPUP_HTML
  });
  const chrome = installChrome(dom.window, options.chrome || {});
  if (options.mammoth) dom.window.mammoth = options.mammoth;
  if (options.pdfjsLib) dom.window.pdfjsLib = options.pdfjsLib;
  loadScripts(dom.window, ["messages", "storage", "resumeParser", "popup"]);
  return { dom, chrome };
}

function elements(dom) {
  return {
    queryCompany: dom.window.document.getElementById("jh-query-company"),
    companyStatus: dom.window.document.getElementById("jh-company-status"),
    upload: dom.window.document.getElementById("jh-upload-resume"),
    input: dom.window.document.getElementById("jh-resume-input"),
    resumeStatus: dom.window.document.getElementById("jh-resume-status"),
    summary: dom.window.document.getElementById("jh-resume-summary"),
    generate: dom.window.document.getElementById("jh-generate"),
    greetStatus: dom.window.document.getElementById("jh-greet-status"),
    copy: dom.window.document.getElementById("jh-copy"),
    result: dom.window.document.getElementById("jh-result-text")
  };
}

function setupEmbeddedPopup(options = {}) {
  const dom = createDom({
    url: "chrome-extension://test/src/popup/popup.html",
    html: "<!doctype html><html><body></body></html>"
  });
  const frame = dom.window.document.createElement("iframe");
  dom.window.document.body.appendChild(frame);
  const win = frame.contentWindow;
  win.document.open();
  win.document.write(POPUP_HTML);
  win.document.close();

  const chrome = installChrome(win, options.chrome || {});
  if (options.mammoth) win.mammoth = options.mammoth;
  loadScripts(win, ["messages", "storage", "resumeParser", "popup"]);

  const messages = [];
  dom.window.addEventListener("message", (event) => {
    messages.push(event.data);
  });

  return { dom, win, chrome, messages };
}

function chooseFile(dom, file) {
  const input = elements(dom).input;
  Object.defineProperty(input, "files", {
    value: [file],
    configurable: true
  });
  input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
}

function makeDocxFile(name = "resume.docx") {
  return {
    name,
    size: 128,
    arrayBuffer: async () => new ArrayBuffer(8)
  };
}

function click(dom, element) {
  element.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
}

function runtimeResponder(overrides = {}) {
  return (message) => {
    if (message.type === "JH_GET_LLM_STATUS") {
      return overrides.llmStatus || JH_OK({ configured: false });
    }
    if (message.type === "JH_OPEN_QCC") {
      return overrides.openQcc || JH_OK({ tabId: 99, url: "https://www.qcc.com/web/search?key=x" });
    }
    if (message.type === "JH_GENERATE_GREETING") {
      return overrides.generate || JH_OK({ greeting: "您好，我有相关前端项目经验，希望进一步沟通。" });
    }
    return JH_OK({});
  };
}

test("弹窗初始化：未上传简历时展示空状态，且不会读取 JD", async () => {
  const { dom, chrome } = setupPopup();
  await flush(dom.window);
  const ui = elements(dom);

  assert.equal(ui.resumeStatus.textContent, "未上传简历");
  assert.equal(ui.upload.disabled, false);
  assert.equal(ui.upload.textContent, "上传简历");
  assert.equal(ui.summary.hidden, true);
  assert.equal(ui.copy.disabled, true);
  assert.equal(chrome.calls.tabsSend.length, 0);
});

test("弹窗初始化：恢复已保存简历并展示分段摘要", async () => {
  const { dom } = setupPopup({
    chrome: {
      storage: {
        jh_resumeProfile: {
          fileName: "resume.pdf",
          uploadedAt: new Date().toISOString(),
          structured: {
            counts: { education: 1, work: 1, projects: 1, skills: 3 }
          }
        }
      }
    }
  });
  await flush(dom.window);
  const ui = elements(dom);

  assert.match(ui.resumeStatus.textContent, /已保存：resume\.pdf/);
  assert.equal(ui.upload.textContent, "重新上传");
  assert.equal(ui.summary.hidden, false);
  assert.equal(ui.summary.children.length, 4);
  assert.match(ui.summary.textContent, /教育 1/);
  assert.match(ui.summary.textContent, /技能 3/);
});

test("查企业：识别成功时请求打开企查查", async () => {
  const { dom, chrome } = setupPopup();
  chrome.setContentResponder(() => JH_OK({ companyName: "北京示例科技有限公司" }));
  await flush(dom.window);

  click(dom, elements(dom).queryCompany);
  await flush(dom.window);

  const ui = elements(dom);
  assert.match(ui.companyStatus.textContent, /已打开企查查搜索结果：北京示例科技有限公司/);
  assert.equal(ui.companyStatus.classList.contains("is-success"), true);
  const qccMessage = chrome.calls.runtimeSend.find((message) => message.type === "JH_OPEN_QCC");
  assert.equal(qccMessage.payload.companyName, "北京示例科技有限公司");
});

test("查企业：识别失败提示且不跳转", async () => {
  const { dom, chrome } = setupPopup();
  chrome.setContentResponder(() => JH_FAIL("COMPANY_NOT_FOUND"));
  await flush(dom.window);

  click(dom, elements(dom).queryCompany);
  await flush(dom.window);

  const ui = elements(dom);
  assert.equal(ui.companyStatus.textContent, "未识别到公司名称，请确认当前为岗位详情页");
  assert.equal(ui.companyStatus.classList.contains("is-error"), true);
  assert.equal(chrome.calls.runtimeSend.some((message) => message.type === "JH_OPEN_QCC"), false);
});

test("查企业：非目标页面提示不支持", async () => {
  const { dom, chrome } = setupPopup();
  chrome.setContentResponder(() => {
    throw new Error("Could not establish connection. Receiving end does not exist.");
  });
  await flush(dom.window);

  click(dom, elements(dom).queryCompany);
  await flush(dom.window);

  const ui = elements(dom);
  assert.match(ui.companyStatus.textContent, /当前页面不支持/);
  assert.equal(ui.companyStatus.classList.contains("is-error"), true);
});

test("上传简历：不支持格式与超大文件提示明确", async () => {
  const { dom, chrome } = setupPopup();
  await flush(dom.window);

  chooseFile(dom, { name: "resume.txt", size: 10 });
  await flush(dom.window);
  assert.equal(elements(dom).resumeStatus.textContent, "仅支持 PDF、DOCX 格式");

  chooseFile(dom, { name: "resume.pdf", size: 11 * 1024 * 1024 });
  await flush(dom.window);
  assert.equal(elements(dom).resumeStatus.textContent, "简历文件不能超过 10MB");
  assert.equal(chrome.store.jh_resumeProfile, undefined);
});

test("上传简历：解析失败时保留原简历", async () => {
  const { dom } = setupPopup({
    chrome: {
      storage: {
        jh_resumeProfile: {
          fileName: "old.pdf",
          uploadedAt: new Date().toISOString(),
          structured: { counts: { education: 1 } }
        }
      }
    }
  });
  await flush(dom.window);

  chooseFile(dom, makeDocxFile("bad.docx"));
  await flush(dom.window);

  const ui = elements(dom);
  assert.match(ui.resumeStatus.textContent, /简历解析失败/);
  assert.match(ui.resumeStatus.textContent, /原简历仍保留/);
  assert.match(ui.resumeStatus.textContent, /old\.pdf|原简历仍保留/);
});

test("上传简历：解析成功后保存并展示摘要", async () => {
  const { dom, chrome } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) }
  });
  await flush(dom.window);

  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  const ui = elements(dom);
  assert.match(ui.resumeStatus.textContent, /已保存：resume\.docx/);
  assert.equal(ui.resumeStatus.classList.contains("is-success"), true);
  assert.equal(ui.upload.textContent, "重新上传");
  assert.equal(ui.summary.children.length, 4);
  assert.equal(chrome.store.jh_resumeProfile.structured.counts.work, 1);
});

test("上传简历：内嵌面板上传完成后仍保持固定", async () => {
  const { win, messages } = setupEmbeddedPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) }
  });
  await flush(win);

  chooseFile({ window: win }, makeDocxFile());
  await flush(win, 20);

  const types = messages.map((message) => message && message.type);
  assert.ok(types.includes("JH_PIN_PANEL"));
  assert.equal(types.includes("JH_UNPIN_PANEL"), false);
  assert.match(win.document.getElementById("jh-resume-status").textContent, /已保存：resume\.docx/);
});

test("生成打招呼语：内嵌面板生成完成后解除固定恢复自动收起", async () => {
  const { win, chrome, messages } = setupEmbeddedPopup({
    chrome: {
      storage: {
        jh_resumeProfile: {
          fileName: "resume.pdf",
          uploadedAt: new Date().toISOString(),
          structured: { counts: { education: 1 } }
        }
      },
      onRuntimeMessage: runtimeResponder({
        llmStatus: CONFIGURED_STATUS,
        generate: JH_OK({ greeting: "您好，希望进一步沟通。" })
      }),
      permissionContains: true
    }
  });
  chrome.setContentResponder(() => JH_OK(JOB_CONTEXT));
  await flush(win);

  click({ window: win }, elements({ window: win }).generate);
  await flush(win, 20);

  const types = messages.map((message) => message && message.type);
  const pinIndex = types.indexOf("JH_PIN_PANEL");
  const unpinIndex = types.lastIndexOf("JH_UNPIN_PANEL");

  assert.ok(pinIndex >= 0);
  assert.ok(unpinIndex > pinIndex);
  assert.equal(types[types.length - 1], "JH_UNPIN_PANEL");
  assert.match(
    win.document.getElementById("jh-result-text").textContent,
    /希望进一步沟通/
  );
});

test("生成打招呼语：未上传简历时不读取 JD、不调用模型", async () => {
  const { dom, chrome } = setupPopup({ chrome: { onRuntimeMessage: runtimeResponder() } });
  await flush(dom.window);

  click(dom, elements(dom).generate);
  await flush(dom.window);

  assert.equal(elements(dom).greetStatus.textContent, "请先上传简历");
  assert.equal(chrome.calls.tabsSend.some((call) => call.message.type === "JH_GET_JOB_CONTEXT"), false);
  assert.equal(chrome.calls.runtimeSend.some((message) => message.type === "JH_GENERATE_GREETING"), false);
});

test("生成打招呼语：模型未配置时提示检查配置", async () => {
  const { dom, chrome } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({ llmStatus: JH_OK({ configured: false }) })
    }
  });
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  await flush(dom.window);

  assert.equal(elements(dom).greetStatus.textContent, "模型服务未配置，请检查扩展配置");
  assert.equal(chrome.calls.tabsSend.some((call) => call.message.type === "JH_GET_JOB_CONTEXT"), false);
});

test("生成打招呼语：JD 缺失时不调用模型", async () => {
  const { dom, chrome } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({ llmStatus: CONFIGURED_STATUS }),
      permissionContains: true
    }
  });
  chrome.setContentResponder(() => JH_FAIL("JD_NOT_FOUND"));
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  await flush(dom.window);

  assert.equal(elements(dom).greetStatus.textContent, "未识别到岗位描述，请展开 JD 后重试");
  assert.equal(chrome.calls.runtimeSend.some((message) => message.type === "JH_GENERATE_GREETING"), false);
});

test("生成打招呼语：拒绝接口权限时不读取 JD", async () => {
  const { dom, chrome } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({ llmStatus: CONFIGURED_STATUS }),
      permissionContains: false,
      permissionRequest: false
    }
  });
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  await flush(dom.window);

  assert.match(elements(dom).greetStatus.textContent, /未授予模型接口访问权限/);
  assert.equal(chrome.calls.permissionsRequest.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(chrome.calls.permissionsRequest[0])), {
    origins: ["https://api.example.com/*"]
  });
  assert.equal(chrome.calls.tabsSend.some((call) => call.message.type === "JH_GET_JOB_CONTEXT"), false);
});

test("生成打招呼语：完整流程成功、结果可复制", async () => {
  const { dom, chrome } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({
        llmStatus: CONFIGURED_STATUS,
        generate: JH_OK({ greeting: "您好，我有两年 React 项目经验，希望进一步沟通。" })
      }),
      permissionContains: false,
      permissionRequest: true
    }
  });
  chrome.setContentResponder((tabId, message) =>
    message.type === "JH_GET_JOB_CONTEXT" ? JH_OK(JOB_CONTEXT) : JH_OK({})
  );
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  await flush(dom.window, 20);

  const ui = elements(dom);
  assert.equal(ui.result.textContent, "您好，我有两年 React 项目经验，希望进一步沟通。");
  assert.equal(ui.result.classList.contains("is-placeholder"), false);
  assert.equal(ui.copy.disabled, false);
  assert.match(ui.greetStatus.textContent, /已根据「前端开发工程师」生成/);
  assert.equal(chrome.calls.permissionsRequest.length, 1);
  assert.equal(chrome.calls.permissionsContains.length > 0, true);

  const generateMessage = chrome.calls.runtimeSend.find(
    (message) => message.type === "JH_GENERATE_GREETING"
  );
  assert.equal(generateMessage.payload.jobTitle, JOB_CONTEXT.jobTitle);
  assert.equal(generateMessage.payload.jd, JOB_CONTEXT.jd);
  assert.equal(generateMessage.payload.structured.counts.work, 1);

  click(dom, ui.copy);
  await flush(dom.window);
  assert.deepEqual([...chrome.calls.clipboard], [
    "您好，我有两年 React 项目经验，希望进一步沟通。"
  ]);
  assert.equal(ui.copy.textContent, "已复制");
});

test("生成打招呼语：结果可直接点击编辑并复制编辑后的内容", async () => {
  const { dom, chrome } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({
        llmStatus: CONFIGURED_STATUS,
        generate: JH_OK({ greeting: "您好，我有两年 React 项目经验，希望进一步沟通。" })
      }),
      permissionContains: true
    }
  });
  dom.window.chrome.tabs.sendMessage = async () => JH_OK(JOB_CONTEXT);
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  await flush(dom.window, 20);

  const ui = elements(dom);
  assert.equal(ui.result.getAttribute("contenteditable"), "plaintext-only");
  assert.equal(dom.window.document.getElementById("jh-edit-tip").hidden, false);

  ui.result.textContent = "您好，我熟悉 React 与 TypeScript，希望与您沟通。";
  ui.result.dispatchEvent(new dom.window.Event("input", { bubbles: true }));

  click(dom, ui.copy);
  await flush(dom.window);
  assert.deepEqual([...chrome.calls.clipboard], [
    "您好，我熟悉 React 与 TypeScript，希望与您沟通。"
  ]);
});

test("生成打招呼语：清空编辑内容时禁用复制，重新输入后恢复", async () => {
  const { dom } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({
        llmStatus: CONFIGURED_STATUS,
        generate: JH_OK({ greeting: "您好，我有相关经验。" })
      }),
      permissionContains: true
    }
  });
  dom.window.chrome.tabs.sendMessage = async () => JH_OK(JOB_CONTEXT);
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  await flush(dom.window, 20);

  const ui = elements(dom);
  ui.result.textContent = "   ";
  ui.result.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  assert.equal(ui.copy.disabled, true);

  ui.result.textContent = "您好，希望沟通。";
  ui.result.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  assert.equal(ui.copy.disabled, false);
});

test("生成打招呼语：模型鉴权失败给出明确提示", async () => {
  const { dom } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({
        llmStatus: CONFIGURED_STATUS,
        generate: JH_FAIL("LLM_AUTH_FAILED")
      }),
      permissionContains: true
    }
  });
  dom.window.chrome.tabs.sendMessage = async () => JH_OK(JOB_CONTEXT);
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  await flush(dom.window, 20);

  assert.equal(elements(dom).greetStatus.textContent, "模型密钥无效或权限不足，请检查扩展配置");
  assert.equal(elements(dom).copy.disabled, true);
});

test("生成打招呼语：模型返回空内容时提示失败且不启用复制", async () => {
  const { dom } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({
        llmStatus: CONFIGURED_STATUS,
        generate: JH_OK({ greeting: "" })
      }),
      permissionContains: true
    }
  });
  dom.window.chrome.tabs.sendMessage = async () => JH_OK(JOB_CONTEXT);
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  await flush(dom.window, 20);

  assert.equal(elements(dom).greetStatus.textContent, "生成失败，请稍后重试");
  assert.equal(elements(dom).copy.disabled, true);
  assert.equal(elements(dom).result.classList.contains("is-placeholder"), true);
});

test("重复点击：生成与查企业均只执行一次", async () => {
  const { dom, chrome } = setupPopup({
    mammoth: { extractRawText: async () => ({ value: RESUME_TEXT }) },
    chrome: {
      onRuntimeMessage: runtimeResponder({ llmStatus: CONFIGURED_STATUS }),
      permissionContains: true
    }
  });
  chrome.setContentResponder((tabId, message) =>
    message.type === "JH_GET_JOB_CONTEXT" ? JH_OK(JOB_CONTEXT) : JH_OK({ companyName: "示例公司" })
  );
  await flush(dom.window);
  chooseFile(dom, makeDocxFile());
  await flush(dom.window, 20);

  click(dom, elements(dom).generate);
  click(dom, elements(dom).generate);
  await flush(dom.window, 20);

  click(dom, elements(dom).queryCompany);
  click(dom, elements(dom).queryCompany);
  await flush(dom.window);

  assert.equal(
    chrome.calls.tabsSend.filter((call) => call.message.type === "JH_GET_JOB_CONTEXT").length,
    1
  );
  assert.equal(
    chrome.calls.runtimeSend.filter((message) => message.type === "JH_GENERATE_GREETING").length,
    1
  );
  assert.equal(
    chrome.calls.tabsSend.filter((call) => call.message.type === "JH_GET_COMPANY").length,
    1
  );
  assert.equal(
    chrome.calls.runtimeSend.filter((message) => message.type === "JH_OPEN_QCC").length,
    1
  );
});
