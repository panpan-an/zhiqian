(() => {
  const site = JH.sites.getSiteByHost(location.hostname);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === JH.MESSAGES.GET_COMPANY) {
      if (!site || !JH.sites.isDetailPage(site, location)) {
        sendResponse(
          JH.fail(
            JH.ERROR_CODES.UNSUPPORTED_PAGE,
            "请在 BOSS 直聘或猎聘的岗位详情页使用该功能"
          )
        );
        return;
      }

      try {
        const companyName = JH.extractors.extractCompanyName(document, site);
        sendResponse(
          companyName
            ? JH.ok({ companyName })
            : JH.fail(JH.ERROR_CODES.COMPANY_NOT_FOUND)
        );
      } catch (error) {
        sendResponse(JH.fail(JH.ERROR_CODES.COMPANY_NOT_FOUND));
      }
      return;
    }

    if (message.type === JH.MESSAGES.GET_JOB_CONTEXT) {
      sendResponse(JH.fail(JH.ERROR_CODES.UNSUPPORTED_PAGE, "岗位信息读取将在第四阶段接入"));
    }
  });
})();
