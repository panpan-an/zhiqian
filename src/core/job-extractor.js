(() => {
  const EXPAND_WORDS = /(展开|展示更多|查看更多|查看全部|全文|更多)/;
  const SALARY_TAIL = /\s*\d+(?:\.\d+)?\s*[-~—]\s*\d+(?:\.\d+)?\s*[KkＫ千万].*$/;

  function normalize(text) {
    return String(text || "")
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function collectTexts(doc, selectors, minLength, maxLength) {
    for (const selector of selectors || []) {
      const seen = new Set();
      const texts = [];

      for (const element of doc.querySelectorAll(selector)) {
        const text = normalize(element.textContent || element.innerText);
        if (text.length < minLength || seen.has(text)) continue;
        seen.add(text);
        texts.push(text);
      }

      if (texts.length === 0) continue;

      return texts.join("\n").slice(0, maxLength);
    }

    return "";
  }

  function extractJobTitle(doc, site) {
    if (!doc || !site || !site.job) return "";

    for (const selector of site.job.jobTitle || []) {
      for (const element of doc.querySelectorAll(selector)) {
        const text = normalize(element.innerText || element.textContent).replace(SALARY_TAIL, "").trim();
        if (text.length >= 2 && text.length <= 80) return text;
      }
    }

    return "";
  }

  function extractJobDescription(doc, site) {
    if (!doc || !site || !site.job) return "";
    return collectTexts(doc, site.job.jd, 10, 20000);
  }

  function expandJd(doc, site) {
    if (!doc || !site || !site.job) return false;

    for (const selector of site.job.jdExpand || []) {
      for (const element of doc.querySelectorAll(selector)) {
        const label = normalize(
          element.getAttribute("aria-label") || element.innerText || element.textContent
        ).slice(0, 20);

        if (!EXPAND_WORDS.test(label)) continue;

        try {
          element.click();
          return true;
        } catch (error) {
          return false;
        }
      }
    }

    return false;
  }

  globalThis.JH = globalThis.JH || {};
  globalThis.JH.extractors = globalThis.JH.extractors || {};
  Object.assign(globalThis.JH.extractors, {
    extractJobTitle,
    extractJobDescription,
    expandJd
  });
})();
