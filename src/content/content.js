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
      if (!site || !JH.sites.isDetailPage(site, location)) {
        sendResponse(JH.fail(JH.ERROR_CODES.UNSUPPORTED_PAGE));
        return;
      }

      const MIN_JD_LENGTH = 10;
      const MAX_ATTEMPTS = 8;
      const RETRY_DELAY = 300;

      let responded = false;
      let attempts = 0;
      const respond = (result) => {
        if (responded) return;
        responded = true;
        sendResponse(result);
      };

      const finish = () => {
        let jobTitle = "";
        let jd = "";

        try {
          jobTitle = JH.extractors.extractJobTitle(document, site);
          jd = jobTitle ? JH.extractors.extractJobDescription(document, site) : "";
        } catch (error) {
          jd = "";
        }

        if (jobTitle && jd && jd.length >= MIN_JD_LENGTH) {
          respond(JH.ok({ jobTitle, jd, url: location.href }));
          return;
        }

        attempts += 1;
        if (attempts < MAX_ATTEMPTS) {
          setTimeout(finish, RETRY_DELAY);
          return;
        }

        respond(
          JH.fail(jobTitle ? JH.ERROR_CODES.JD_NOT_FOUND : JH.ERROR_CODES.JOB_TITLE_NOT_FOUND)
        );
      };

      const expanded =
        typeof JH.extractors.expandJd === "function"
          ? JH.extractors.expandJd(document, site)
          : false;
      if (expanded) {
        setTimeout(finish, 400);
      } else {
        finish();
      }
      return true;
    }
  });
})();
