const test = require("node:test");
const assert = require("node:assert/strict");
const { createDom, loadScripts } = require("./helpers/harness");

function createCoreDom(url = "https://www.zhipin.com/job_detail/demo.html") {
  const dom = createDom({ url });
  loadScripts(dom.window, ["messages", "sites", "companyExtractor", "jobExtractor", "qcc"]);
  return dom;
}

test("站点识别：仅匹配受支持域名与详情页路径", () => {
  const dom = createCoreDom();
  const { JH } = dom.window;

  assert.equal(JH.sites.getSiteByHost("www.zhipin.com").id, "zhipin");
  assert.equal(JH.sites.getSiteByHost("zhipin.com").id, "zhipin");
  assert.equal(JH.sites.getSiteByHost("www.liepin.com").id, "liepin");
  assert.equal(JH.sites.getSiteByHost("evilzhipin.com"), null);
  assert.equal(JH.sites.getSiteByHost("example.com"), null);

  const zhipin = JH.sites.getSiteByHost("www.zhipin.com");
  assert.equal(JH.sites.isDetailPage(zhipin, { pathname: "/job_detail/abc.html" }), true);
  assert.equal(JH.sites.isDetailPage(zhipin, { pathname: "/web/geek/job/abc.html" }), true);
  assert.equal(JH.sites.isDetailPage(zhipin, { pathname: "/web/geek/job" }), false);
  assert.equal(JH.sites.isDetailPage(zhipin, { pathname: "/" }), false);

  const liepin = JH.sites.getSiteByHost("www.liepin.com");
  assert.equal(JH.sites.isDetailPage(liepin, { pathname: "/job/123.shtml" }), true);
  assert.equal(JH.sites.isDetailPage(liepin, { pathname: "/a/123.shtml" }), true);
  assert.equal(JH.sites.isDetailPage(liepin, { pathname: "/zhaopin/" }), false);
});

test("公司名提取：BOSS 优先命中公司链接并排除职位文本", () => {
  const dom = createCoreDom();
  const { JH, document } = dom.window;
  document.body.innerHTML = `
    <div class="job-banner">
      <div class="info-primary">
        <div class="name"><h1>高级前端开发工程师</h1></div>
      </div>
      <div class="company-info">
        <h3><a href="/gongsi/abc.html" title="北京示例科技有限公司">北京示例科技有限公司</a></h3>
        <span class="name">招聘者</span>
      </div>
    </div>
  `;

  const site = JH.sites.getSiteByHost("www.zhipin.com");
  assert.equal(JH.extractors.extractCompanyName(document, site), "北京示例科技有限公司");
});

test("公司名提取：BOSS 无链接时回退到公司名节点", () => {
  const dom = createCoreDom();
  const { JH, document } = dom.window;
  document.body.innerHTML = `
    <div class="job-banner">
      <div class="company-info">
        <h3 class="company-name">上海回退网络科技有限公司</h3>
      </div>
    </div>
  `;

  const site = JH.sites.getSiteByHost("www.zhipin.com");
  assert.equal(JH.extractors.extractCompanyName(document, site), "上海回退网络科技有限公司");
});

test("公司名提取：猎聘读取 script compName 并排除推荐区", () => {
  const dom = createCoreDom("https://www.liepin.com/job/123.shtml");
  const { JH, document } = dom.window;
  document.body.innerHTML = `
    <script>window.__INITIAL_STATE__ = {"compName":"猎聘示例信息技术有限公司"};</script>
    <div class="love-job-container">
      <a href="/company/other.html">推荐区干扰有限公司</a>
    </div>
  `;

  const site = JH.sites.getSiteByHost("www.liepin.com");
  assert.equal(JH.extractors.extractCompanyName(document, site), "猎聘示例信息技术有限公司");
});

test("公司名提取：推荐区链接不会被误判为公司名", () => {
  const dom = createCoreDom("https://www.liepin.com/job/123.shtml");
  const { JH, document } = dom.window;
  document.body.innerHTML = `
    <div class="love-job-container job-list-item">
      <a href="/company/other.html" title="推荐区干扰有限公司">推荐区干扰有限公司</a>
    </div>
  `;

  const site = JH.sites.getSiteByHost("www.liepin.com");
  assert.equal(JH.extractors.extractCompanyName(document, site), null);
});

test("公司名提取：缺失或不可靠文本返回 null", () => {
  const dom = createCoreDom();
  const { JH, document } = dom.window;
  const site = JH.sites.getSiteByHost("www.zhipin.com");

  document.body.innerHTML = `<div class="company-info"><span class="name">查看全部</span></div>`;
  assert.equal(JH.extractors.extractCompanyName(document, site), null);

  document.body.innerHTML = `<div class="company-info"><span class="name">前端工程师</span></div>`;
  assert.equal(JH.extractors.extractCompanyName(document, site), null);

  document.body.innerHTML = "";
  assert.equal(JH.extractors.extractCompanyName(document, site), null);
});

test("岗位提取：标题清洗薪资尾部，JD 合并多段", () => {
  const dom = createCoreDom();
  const { JH, document } = dom.window;
  document.body.innerHTML = `
    <div class="job-banner">
      <div class="name"><h1>前端开发工程师 15-25K·14薪</h1></div>
    </div>
    <div class="job-detail">
      <div class="section-content">负责招聘平台前端开发工作。</div>
      <div class="section-content">要求熟悉 JavaScript 与 React。</div>
    </div>
  `;

  const site = JH.sites.getSiteByHost("www.zhipin.com");
  assert.equal(JH.extractors.extractJobTitle(document, site), "前端开发工程师");
  assert.equal(
    JH.extractors.extractJobDescription(document, site),
    "负责招聘平台前端开发工作。\n要求熟悉 JavaScript 与 React。"
  );
});

test("岗位提取：猎聘字段与展开按钮", () => {
  const dom = createCoreDom("https://www.liepin.com/job/123.shtml");
  const { JH, document } = dom.window;
  document.body.innerHTML = `
    <div class="name-box"><span class="name">产品经理</span></div>
    <div class="job-intro-container">
      <div class="job-description">负责产品需求分析与项目推进工作。</div>
      <button class="show-more">展开更多</button>
    </div>
  `;

  const site = JH.sites.getSiteByHost("www.liepin.com");
  let clicked = false;
  document.querySelector(".show-more").addEventListener("click", () => {
    clicked = true;
  });

  assert.equal(JH.extractors.extractJobTitle(document, site), "产品经理");
  assert.equal(JH.extractors.extractJobDescription(document, site), "负责产品需求分析与项目推进工作。");
  assert.equal(JH.extractors.expandJd(document, site), true);
  assert.equal(clicked, true);
});

test("岗位提取：展开按钮文案不匹配时不点击", () => {
  const dom = createCoreDom();
  const { JH, document } = dom.window;
  document.body.innerHTML = `<div class="job-detail"><button class="btn-more">收藏</button></div>`;

  const site = JH.sites.getSiteByHost("www.zhipin.com");
  let clicked = false;
  document.querySelector(".btn-more").addEventListener("click", () => {
    clicked = true;
  });

  assert.equal(JH.extractors.expandJd(document, site), false);
  assert.equal(clicked, false);
});

test("企查查 URL：空公司名抛错，中文正确编码", () => {
  const dom = createCoreDom();
  const { JH } = dom.window;

  assert.throws(() => JH.qcc.buildSearchUrl("  "), /companyName is required/);
  assert.equal(
    JH.qcc.buildSearchUrl("北京示例科技有限公司"),
    `https://www.qcc.com/web/search?key=${encodeURIComponent("北京示例科技有限公司")}`
  );
});

test("统一消息结构：成功与失败均包含稳定字段", () => {
  const dom = createCoreDom();
  const { JH } = dom.window;

  assert.deepEqual(JSON.parse(JSON.stringify(JH.ok({ value: 1 }))), {
    ok: true,
    data: { value: 1 }
  });
  const failure = JH.fail(JH.ERROR_CODES.COMPANY_NOT_FOUND);
  assert.equal(failure.ok, false);
  assert.equal(failure.error.code, "COMPANY_NOT_FOUND");
  assert.equal(failure.error.message, JH.ERROR_MESSAGES.COMPANY_NOT_FOUND);
  assert.equal(JH.fail("CUSTOM_CODE", "自定义提示").error.message, "自定义提示");
});
