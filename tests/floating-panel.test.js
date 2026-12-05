const test = require("node:test");
const assert = require("node:assert/strict");
const { createDom, loadScripts, installChrome } = require("./helpers/harness");

function setupPanel(url) {
  const dom = createDom({ url });
  const chrome = installChrome(dom.window);
  loadScripts(dom.window, ["messages", "sites", "floatingPanel"]);
  return { dom, chrome };
}

test("悬浮入口：详情页注入悬浮标，默认不加载 iframe", () => {
  const { dom } = setupPanel("https://www.zhipin.com/job_detail/demo.html");
  const root = dom.window.document.getElementById("jh-floating-root");
  const iframe = dom.window.document.querySelector(".jh-panel-frame");
  const pill = dom.window.document.querySelector(".jh-pill");

  assert.ok(root);
  assert.ok(pill);
  assert.equal(pill.textContent, "职前");
  assert.equal(iframe.getAttribute("src"), null);
});

test("悬浮入口：点击展开并延迟加载内嵌面板", () => {
  const { dom } = setupPanel("https://www.zhipin.com/job_detail/demo.html");
  const container = dom.window.document.querySelector(".jh-floating");
  const iframe = dom.window.document.querySelector(".jh-panel-frame");
  const pill = dom.window.document.querySelector(".jh-pill");

  pill.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

  assert.equal(container.classList.contains("is-open"), true);
  assert.match(iframe.getAttribute("src"), /src\/popup\/popup\.html\?embedded=1$/);
});

test("悬浮入口：Esc 关闭面板", () => {
  const { dom } = setupPanel("https://www.zhipin.com/job_detail/demo.html");
  const container = dom.window.document.querySelector(".jh-floating");
  const pill = dom.window.document.querySelector(".jh-pill");

  pill.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  dom.window.document.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );

  assert.equal(container.classList.contains("is-open"), false);
});

test("悬浮入口：上传时固定面板，鼠标移出后不自动收起", async () => {
  const { dom } = setupPanel("https://www.zhipin.com/job_detail/demo.html");
  const container = dom.window.document.querySelector(".jh-floating");
  const iframe = dom.window.document.querySelector(".jh-panel-frame");
  const panel = dom.window.document.querySelector(".jh-panel");
  const pill = dom.window.document.querySelector(".jh-pill");

  pill.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  dom.window.dispatchEvent(
    new dom.window.MessageEvent("message", {
      data: { type: "JH_PIN_PANEL" },
      source: iframe.contentWindow
    })
  );

  assert.equal(container.classList.contains("is-pinned"), true);

  panel.dispatchEvent(new dom.window.MouseEvent("mouseleave", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 320));

  assert.equal(container.classList.contains("is-open"), true);

  dom.window.document.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );
  assert.equal(container.classList.contains("is-open"), false);
  assert.equal(container.classList.contains("is-pinned"), false);
});

test("悬浮入口：取消上传后解除固定并恢复自动收起", async () => {
  const { dom } = setupPanel("https://www.zhipin.com/job_detail/demo.html");
  const container = dom.window.document.querySelector(".jh-floating");
  const iframe = dom.window.document.querySelector(".jh-panel-frame");
  const panel = dom.window.document.querySelector(".jh-panel");
  const pill = dom.window.document.querySelector(".jh-pill");

  pill.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  dom.window.dispatchEvent(
    new dom.window.MessageEvent("message", {
      data: { type: "JH_PIN_PANEL" },
      source: iframe.contentWindow
    })
  );
  dom.window.dispatchEvent(
    new dom.window.MessageEvent("message", {
      data: { type: "JH_UNPIN_PANEL" },
      source: iframe.contentWindow
    })
  );

  assert.equal(container.classList.contains("is-pinned"), false);
  assert.equal(container.classList.contains("is-open"), true);

  panel.dispatchEvent(new dom.window.MouseEvent("mouseleave", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 320));

  assert.equal(container.classList.contains("is-open"), false);
});

test("悬浮入口：列表页与非目标站点不注入", () => {
  const listPage = setupPanel("https://www.zhipin.com/web/geek/job");
  assert.equal(listPage.dom.window.document.getElementById("jh-floating-root"), null);

  const otherSite = setupPanel("https://example.com/job/1");
  assert.equal(otherSite.dom.window.document.getElementById("jh-floating-root"), null);
});
