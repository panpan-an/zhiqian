importScripts(
  chrome.runtime.getURL("src/config/messages.js"),
  chrome.runtime.getURL("src/services/qcc.js"),
  chrome.runtime.getURL("src/services/llm.js")
);

try {
  importScripts(chrome.runtime.getURL("src/config/local.generated.js"));
} catch (error) {
  // 未运行 scripts/build-local-config.js 时该文件不存在，按未配置处理
}

function openQcc(message, sendResponse) {
  const companyName = message.payload && message.payload.companyName;
  if (!companyName) {
    sendResponse(JH.fail(JH.ERROR_CODES.COMPANY_NOT_FOUND));
    return;
  }

  let url;
  try {
    url = JH.qcc.buildSearchUrl(companyName);
  } catch (error) {
    sendResponse(JH.fail(JH.ERROR_CODES.QCC_OPEN_FAILED));
    return;
  }

  chrome.tabs
    .create({ url })
    .then((tab) => sendResponse(JH.ok({ tabId: tab.id, url })))
    .catch(() => sendResponse(JH.fail(JH.ERROR_CODES.QCC_OPEN_FAILED)));
}

async function handleGenerate(message, sendResponse) {
  const payload = (message && message.payload) || {};

  try {
    const greeting = await JH.llm.generateGreeting({
      jobTitle: payload.jobTitle,
      jd: payload.jd,
      structured: payload.structured
    });
    sendResponse(JH.ok({ greeting }));
  } catch (error) {
    const code = (error && error.code) || JH.ERROR_CODES.LLM_REQUEST_FAILED;
    sendResponse(JH.fail(code, error && error.message));
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === JH.MESSAGES.OPEN_QCC) {
    openQcc(message, sendResponse);
    return true;
  }

  if (message.type === JH.MESSAGES.GET_LLM_STATUS) {
    sendResponse(JH.ok(JH.llm.getStatus()));
    return;
  }

  if (message.type === JH.MESSAGES.GENERATE_GREETING) {
    handleGenerate(message, sendResponse);
    return true;
  }
});
