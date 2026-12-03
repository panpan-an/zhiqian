importScripts(
  chrome.runtime.getURL("src/config/messages.js"),
  chrome.runtime.getURL("src/services/qcc.js")
);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== JH.MESSAGES.OPEN_QCC) return;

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

  return true;
});
