const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createDom,
  loadScripts,
  installChrome,
  sendContentMessage
} = require("./helpers/harness");

const BOSS_DETAIL_URL = "https://www.zhipin.com/job_detail/demo.html";
const BOSS_LIST_URL = "https://www.zhipin.com/web/geek/job";
const LIEPIN_DETAIL_URL = "https://www.liepin.com/job/123.shtml";

function setupContent(url, bodyHtml) {
  const dom = createDom({ url });
  dom.window.document.body.innerHTML = bodyHtml;
  const chrome = installChrome(dom.window);
  loadScripts(dom.window, [
    "messages",
    "sites",
    "companyExtractor",
    "jobExtractor",
    "content"
  ]);
  return { dom, chrome };
}

const BOSS_FULL_PAGE = `
  <div class="job-banner">
    <div class="name"><h1>前端开发工程师 15-25K</h1></div>
    <div class="company-info">
      <h3><a href="/gongsi/abc.html">北京示例科技有限公司</a></h3>
    </div>
  </div>
  <div class="job-detail">
    <div class="section-content">负责招聘平台前端开发，要求熟悉 JavaScript。</div>
  </div>
`;

test("内容脚本：BOSS 详情页返回公司名", async () => {
  const { dom, chrome } = setupContent(BOSS_DETAIL_URL, BOSS_FULL_PAGE);

  const response = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_COMPANY" });

  assert.equal(response.ok, true);
  assert.equal(response.data.companyName, "北京示例科技有限公司");
  assert.equal(dom.window.JH.sites.isDetailPage(
    dom.window.JH.sites.getSiteByHost(dom.window.location.hostname),
    dom.window.location
  ), true);
});

test("内容脚本：详情页返回岗位名与 JD", async () => {
  const { dom, chrome } = setupContent(BOSS_DETAIL_URL, BOSS_FULL_PAGE);

  const response = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_JOB_CONTEXT" });

  assert.equal(response.ok, true);
  assert.equal(response.data.jobTitle, "前端开发工程师");
  assert.equal(response.data.jd, "负责招聘平台前端开发，要求熟悉 JavaScript。");
  assert.equal(response.data.url, BOSS_DETAIL_URL);
});

test("内容脚本：列表页拒绝企业查询与岗位读取", async () => {
  const { chrome } = setupContent(BOSS_LIST_URL, BOSS_FULL_PAGE);

  const company = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_COMPANY" });
  const job = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_JOB_CONTEXT" });

  assert.equal(company.ok, false);
  assert.equal(company.error.code, "UNSUPPORTED_PAGE");
  assert.equal(job.ok, false);
  assert.equal(job.error.code, "UNSUPPORTED_PAGE");
});

test("内容脚本：未知站点返回不支持", async () => {
  const { chrome } = setupContent("https://example.com/job/1", BOSS_FULL_PAGE);

  const response = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_JOB_CONTEXT" });

  assert.equal(response.ok, false);
  assert.equal(response.error.code, "UNSUPPORTED_PAGE");
});

test("内容脚本：公司名缺失返回 COMPANY_NOT_FOUND", async () => {
  const { chrome } = setupContent(BOSS_DETAIL_URL, `
    <div class="job-banner"><div class="name"><h1>前端开发工程师</h1></div></div>
  `);

  const response = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_COMPANY" });

  assert.equal(response.ok, false);
  assert.equal(response.error.code, "COMPANY_NOT_FOUND");
});

test("内容脚本：岗位名缺失返回 JOB_TITLE_NOT_FOUND", async () => {
  const { chrome } = setupContent(BOSS_DETAIL_URL, `
    <div class="job-detail"><div class="section-content">负责招聘平台前端开发，要求熟悉 JavaScript。</div></div>
  `);

  const response = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_JOB_CONTEXT" });

  assert.equal(response.ok, false);
  assert.equal(response.error.code, "JOB_TITLE_NOT_FOUND");
});

test("内容脚本：JD 缺失返回 JD_NOT_FOUND", async () => {
  const { chrome } = setupContent(BOSS_DETAIL_URL, `
    <div class="job-banner"><div class="name"><h1>前端开发工程师</h1></div></div>
  `);

  const response = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_JOB_CONTEXT" });

  assert.equal(response.ok, false);
  assert.equal(response.error.code, "JD_NOT_FOUND");
});

test("内容脚本：猎聘优先读取 data-selector 的完整 JD（不受 innerText 截断影响）", async () => {
  const { dom, chrome } = setupContent(LIEPIN_DETAIL_URL, `
    <div class="name-box"><span class="name">AI 产品经理</span></div>
    <div class="job-intro-container">
      <dl class="paragraph">
        <dt>职位介绍</dt>
        <dd data-selector="job-intro-content" id="jd">负责 AI 产品的需求分析、方案设计与项目推进，要求具备良好的沟通能力。</dd>
      </dl>
    </div>
  `);

  const jdElement = dom.window.document.getElementById("jd");
  Object.defineProperty(jdElement, "innerText", {
    value: "负责 AI 产品",
    configurable: true
  });

  const response = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_JOB_CONTEXT" });

  assert.equal(response.ok, true);
  assert.equal(response.data.jobTitle, "AI 产品经理");
  assert.equal(
    response.data.jd,
    "负责 AI 产品的需求分析、方案设计与项目推进，要求具备良好的沟通能力。"
  );
});

test("内容脚本：JD 异步渲染时重试后成功", async () => {
  const { dom, chrome } = setupContent(LIEPIN_DETAIL_URL, `
    <div class="name-box"><span class="name">数据分析师</span></div>
    <div class="job-intro-container"></div>
  `);

  const pending = sendContentMessage(chrome.contentHandlers, { type: "JH_GET_JOB_CONTEXT" });
  setTimeout(() => {
    dom.window.document.querySelector(".job-intro-container").innerHTML = `
      <div class="job-description">负责业务数据分析与报表体系建设，熟悉 SQL 与数据可视化。</div>
    `;
  }, 900);

  const response = await pending;

  assert.equal(response.ok, true);
  assert.equal(response.data.jobTitle, "数据分析师");
  assert.match(response.data.jd, /负责业务数据分析/);
});

test("内容脚本：猎聘通过 compName 返回公司名", async () => {
  const { chrome } = setupContent(LIEPIN_DETAIL_URL, `
    <script>window.__INITIAL_STATE__ = {"compName":"猎聘示例信息技术有限公司"};</script>
    <div class="name-box"><span class="name">产品经理</span></div>
    <div class="job-intro-container">
      <div class="job-description">负责产品需求分析与项目推进工作。</div>
    </div>
  `);

  const company = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_COMPANY" });
  const job = await sendContentMessage(chrome.contentHandlers, { type: "JH_GET_JOB_CONTEXT" });

  assert.equal(company.ok, true);
  assert.equal(company.data.companyName, "猎聘示例信息技术有限公司");
  assert.equal(job.ok, true);
  assert.equal(job.data.jobTitle, "产品经理");
});
