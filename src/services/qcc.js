(() => {
  const SEARCH_BASE_URL = "https://www.qcc.com/web/search?key=";

  function buildSearchUrl(companyName) {
    const name = String(companyName || "").trim();
    if (!name) {
      throw new Error("companyName is required");
    }
    return SEARCH_BASE_URL + encodeURIComponent(name);
  }

  globalThis.JH = globalThis.JH || {};
  globalThis.JH.qcc = { buildSearchUrl };
})();
