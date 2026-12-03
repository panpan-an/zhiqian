(() => {
  const COMPANY_SUFFIX = /(有限责任公司|股份有限公司|有限公司|集团|公司|事务所|工作室|研究院|中心|厂|店)$/;
  const JOB_WORDS = /(管培生|实习生|工程师|经理|主管|专员|助理|顾问|设计师|运营|销售|客服|文员|会计|出纳|教师|医生|司机|普工)/;
  const GENERIC_BLOCKLIST = /^(公司主页|查看全部|查看更多|工商信息|招聘信息|公司介绍|公司详情)$/;

  function normalize(text) {
    return String(text || "")
      .replace(/\s+/g, " ")
      .replace(/^[\s·•\-—]+/, "")
      .trim();
  }

  function isLikelyCompanyName(text, config) {
    if (!text || text.length < 2 || text.length > 60) return false;
    if (GENERIC_BLOCKLIST.test(text)) return false;
    if (JOB_WORDS.test(text)) return false;
    if (config.excludeWords && config.excludeWords.test(text)) return false;
    return true;
  }

  function decodeScriptValue(value) {
    try {
      return JSON.parse(`"${value}"`);
    } catch (error) {
      return value;
    }
  }

  function extractCompanyNameFromScript(doc, config) {
    if (!config.scriptKey) return null;

    const pattern = new RegExp(`"${config.scriptKey}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`);

    for (const script of doc.querySelectorAll("script")) {
      const source = script.textContent || "";
      if (!source || source.length > 500000) continue;

      const match = pattern.exec(source);
      if (!match) continue;

      const companyName = normalize(decodeScriptValue(match[1]));
      if (isLikelyCompanyName(companyName, config)) return companyName;
    }

    return null;
  }

  function extractCompanyName(doc, site) {
    if (!doc || !site || !site.company) return null;

    const config = site.company;
    const scriptCompanyName = extractCompanyNameFromScript(doc, config);
    if (scriptCompanyName) return scriptCompanyName;

    const contextSelector = (config.contextSelectors || []).join(", ");
    const excludeSelector = (config.excludeContextSelectors || []).join(", ");
    const jobSelector = (config.jobContainers || []).join(", ");
    const seenElements = new Set();
    const candidatesByText = new Map();

    function collect(element, baseScore) {
      if (!element || seenElements.has(element)) return;
      seenElements.add(element);

      const link = config.linkSelector ? element.closest(config.linkSelector) : null;
      if (
        excludeSelector &&
        (element.closest(excludeSelector) || (link && link.closest(excludeSelector)))
      ) {
        return;
      }

      const texts = [
        normalize(element.innerText || element.textContent),
        normalize(link && link.getAttribute("title"))
      ];

      texts.forEach((text) => {
        if (!isLikelyCompanyName(text, config)) return;

        let score = baseScore;
        if (COMPANY_SUFFIX.test(text)) score += 12;
        if (link) score += 8;
        if (link && normalize(link.getAttribute("title")) === text) score += 4;
        if (contextSelector && element.closest(contextSelector)) score += 5;
        if (jobSelector && (element.matches(jobSelector) || element.closest(jobSelector))) score -= 20;

        const previous = candidatesByText.get(text);
        if (!previous || score > previous.score) {
          candidatesByText.set(text, { text, score });
        }
      });
    }

    config.selectors.forEach(([selector, weight]) => {
      doc.querySelectorAll(selector).forEach((element) => collect(element, weight));
    });

    if (config.linkSelector) {
      doc.querySelectorAll(config.linkSelector).forEach((element) => collect(element, 0));
    }

    const candidates = [...candidatesByText.values()].sort((a, b) => b.score - a.score);
    return candidates.length && candidates[0].score > 0 ? candidates[0].text : null;
  }

  globalThis.JH = globalThis.JH || {};
  globalThis.JH.extractors = { extractCompanyName };
})();
