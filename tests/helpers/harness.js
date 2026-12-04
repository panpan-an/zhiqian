const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");

const SCRIPT_PATHS = {
  messages: "src/config/messages.js",
  sites: "src/config/sites.js",
  companyExtractor: "src/core/company-extractor.js",
  jobExtractor: "src/core/job-extractor.js",
  resumeParser: "src/core/resume-parser.js",
  storage: "src/services/storage.js",
  llm: "src/services/llm.js",
  qcc: "src/services/qcc.js",
  content: "src/content/content.js",
  floatingPanel: "src/content/floating-panel.js",
  popup: "src/popup/popup.js"
};

function readProjectFile(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function createDom(options = {}) {
  const dom = new JSDOM(options.html || "<!doctype html><html><body></body></html>", {
    url: options.url || "https://www.zhipin.com/job_detail/demo.html",
    runScripts: "outside-only",
    pretendToBeVisual: true
  });

  return dom;
}

function loadScript(window, name) {
  const relativePath = SCRIPT_PATHS[name] || name;
  window.eval(readProjectFile(relativePath));
}

function loadScripts(window, names) {
  for (const name of names) loadScript(window, name);
}

function installChrome(window, options = {}) {
  const store = { ...(options.storage || {}) };
  const calls = {
    tabsCreate: [],
    tabsSend: [],
    runtimeSend: [],
    permissionsRequest: [],
    permissionsContains: [],
    clipboard: []
  };
  const contentHandlers = [];
  const runtimeHandlers = [];
  let contentResponder = options.onContentMessage || (() => JH_OK({}));
  let runtimeResponder = options.onRuntimeMessage || (() => JH_OK({}));

  const chrome = {
    runtime: {
      getURL: (relativePath) => `chrome-extension://test/${relativePath}`,
      onMessage: {
        addListener(listener) {
          runtimeHandlers.push(listener);
          contentHandlers.push(listener);
        }
      },
      sendMessage: async (message) => {
        calls.runtimeSend.push(message);
        return runtimeResponder(message);
      }
    },
    tabs: {
      query: async () => options.tabs || [{ id: 7, url: "https://www.zhipin.com/job_detail/demo.html" }],
      sendMessage: async (tabId, message) => {
        calls.tabsSend.push({ tabId, message });
        return contentResponder(tabId, message);
      },
      create: async (createOptions) => {
        calls.tabsCreate.push(createOptions);
        return { id: 99, ...createOptions };
      }
    },
    storage: {
      local: {
        get: async (keys) => {
          if (typeof keys === "string") return { [keys]: store[keys] };
          if (Array.isArray(keys)) {
            return Object.fromEntries(keys.map((key) => [key, store[key]]));
          }
          return { ...store };
        },
        set: async (values) => {
          Object.assign(store, values);
        },
        remove: async (keys) => {
          for (const key of [].concat(keys)) delete store[key];
        }
      }
    },
    permissions: {
      request: async (request) => {
        calls.permissionsRequest.push(request);
        return options.permissionRequest !== false;
      },
      contains: async (request) => {
        calls.permissionsContains.push(request);
        return options.permissionContains !== false;
      }
    }
  };

  if (options.storageFailure) {
    chrome.storage.local.get = async () => {
      throw new Error("storage failure");
    };
    chrome.storage.local.set = async () => {
      throw new Error("storage failure");
    };
  }

  Object.defineProperty(window, "chrome", {
    value: chrome,
    configurable: true,
    writable: true
  });

  Object.defineProperty(window.navigator, "clipboard", {
    value: {
      writeText: async (text) => {
        calls.clipboard.push(text);
      }
    },
    configurable: true
  });

  return {
    store,
    calls,
    contentHandlers,
    runtimeHandlers,
    setContentResponder(responder) {
      contentResponder = responder;
    },
    setRuntimeResponder(responder) {
      runtimeResponder = responder;
    }
  };
}

function JH_OK(data) {
  return { ok: true, data };
}

function JH_FAIL(code, message) {
  return { ok: false, error: { code, message } };
}

function sendContentMessage(handlers, message) {
  const listener = handlers[handlers.length - 1];
  if (!listener) throw new Error("content message listener is not registered");

  return new Promise((resolve, reject) => {
    let settled = false;
    const sendResponse = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    try {
      const result = listener(message, {}, sendResponse);
      if (result !== true) {
        setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(undefined);
          }
        }, 0);
      }
    } catch (error) {
      reject(error);
    }
  });
}

async function flush(window, rounds = 12) {
  for (let index = 0; index < rounds; index++) {
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
}

function delay(window, milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

module.exports = {
  ROOT,
  SCRIPT_PATHS,
  readProjectFile,
  createDom,
  loadScript,
  loadScripts,
  installChrome,
  JH_OK,
  JH_FAIL,
  sendContentMessage,
  flush,
  delay
};
