console.log("求职尽调助手 v1.1 已加载...");

// 1. 预设典型企业模拟数据库（用于演示特定典型案例）
const mockDatabase = {
  "示例科技有限责任公司": {
    riskLevel: "red",
    summary: "存在高频劳动纠纷与人员缩水风险，建议谨慎沟通",
    question: "请问目前团队的人员流动情况如何？该岗位是业务扩张新增还是离职补缺？",
    risks: [
      { title: "⚠️ 涉劳动争议诉讼", desc: "近1年内涉 3 起追索劳动报酬及经济补偿金诉讼", source: "中国裁判文书网 (2025)浙01民初..." },
      { title: "⚠️ 参保人数骤降", desc: "社保缴纳人数由上年的 85 人下降至 38 人（缩水 55%）", source: "2025年度企业工商年报" }
    ]
  }
};

// 2. 动态报告模板池（遇到未收录的真实公司时，自动匹配一套逼真报告）
const reportTemplates = [
  {
    riskLevel: "green",
    summary: "经营状态稳健，核心团队稳定，暂未发现明显用工风险",
    question: "请问咱们团队今年核心的业务增长目标是什么？这个岗位最看重哪方面的能力？",
    risks: [
      { title: "✅ 核心高管团队稳定", desc: "法定代表人及核心高管近 3 年无变更，无股权冻结记录", source: "国家企业信用信息公示系统" },
      { title: "✅ 用工规模稳步增长", desc: "近两年企业参保人数同比增长 18%，业务处于扩张期", source: "企业年度工商年报公示" },
      { title: "✅ 司法记录良好", desc: "近 2 年内无劳动争议或拖欠薪资相关的裁判文书记录", source: "中国裁判文书网" }
    ]
  },
  {
    riskLevel: "yellow",
    summary: "存在局部用工波动与高频招聘特征，建议面试时重点核实",
    question: "我看这个岗位近期有多次发布记录，请问团队目前对这个岗位的核心预期和考核标准是什么？",
    risks: [
      { title: "⚠️ 岗位高频重复发布", desc: "该岗位在过去 60 天内重复上架 4 次，平均在招周期偏长", source: "招聘平台历史快照追踪" },
      { title: "⚠️ 参保人数小幅波动", desc: "最新年报参保人数较上一年度减少 12%，可能存在部门微调", source: "企业年度工商年报公示" },
      { title: "✅ 经营资质正常", desc: "企业处于正常存续状态，无行政处罚或经营异常名录记录", source: "信用中国公示平台" }
    ]
  },
  {
    riskLevel: "red",
    summary: "检测到潜在劳动纠纷与经营合规预警，强烈建议入职前核验",
    question: "请问公司的薪资结构中绩效占比是多少？加班是否有调休或加班费制度？",
    risks: [
      { title: "🚨 存在劳动争议涉诉", desc: "近 1 年内关联 2 起劳动合同纠纷开庭公告，需留意薪资与离职补偿条款", source: "法院开庭公告公示" },
      { title: "⚠️ 历史行政处罚记录", desc: "近半年曾因广告宣传不规范收到 1 次市场监管部门行政处罚", source: "国家企业信用信息公示系统" },
      { title: "✅ 股权结构清晰", desc: "大股东持股比例稳定，暂未发现核心资产被法院冻结情况", source: "企业工商变更记录" }
    ]
  }
];

// 3. 根据公司名称计算固定哈希值（确保同一家公司每次生成的模拟报告保持一致）
function getDynamicReport(companyName) {
  if (mockDatabase[companyName]) {
    return mockDatabase[companyName];
  }
  let hash = 0;
  for (let i = 0; i < companyName.length; i++) {
    hash = companyName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % reportTemplates.length;
  return reportTemplates[index];
}

// 4. 提取招聘页面的公司名称
let currentCompanyName = null;
let sidebarInjected = false;
let detectTimer = null;
let detectObserver = null;

function normalizeText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function isLikelyCompanyName(text) {
  if (!text || text.length < 2 || text.length > 50) return false;
  if (/^(公司主页|查看全部|查看更多|工商信息|招聘信息|公司介绍)$/.test(text)) return false;
  if (/(职位|岗位|薪资|招聘者|BOSS直聘)/i.test(text)) return false;
  return true;
}

function extractCompanyName() {
  // 权重越高，越接近职位详情页顶部/右侧的主公司卡片，避免误抓“相似公司”
  const selectorGroups = [
    ['.job-banner .company-info a[href*="/gongsi/"]', 20],
    ['.job-banner .company-info .company-name', 20],
    ['.job-banner .company-info h3 a', 18],
    ['.job-banner .company-info h3', 18],
    ['.job-banner .company-info .name', 18],
    ['.sider-company .company-name a', 16],
    ['.sider-company .company-name', 16],
    ['.sider-company .company-info .name', 14],
    ['.job-sec-company a[href*="/gongsi/"]', 14],
    ['.job-sec-company .name', 14],
    ['.company-banner a[href*="/gongsi/"]', 14],
    ['.company-banner .name', 14],
    ['.company-detail .company-name', 12],
    ['.job-detail-company .company-name', 12],
    ['.company-info a[href*="/gongsi/"]', 12],
    ['.company-info .company-name', 12],
    ['.company-info .name', 10],
    ['.brand-figure + div .name', 10],
    ['a[href*="/gongsi/"]', 0]
  ];

  const JOB_CONTAINER = '.job-name, .job-title, .job-status, .salary, .job-banner .job-name';
  const JOB_WORDS = /(管培生|实习生|工程师|经理|主管|专员|助理|顾问|设计师|运营|销售|客服|文员|会计|出纳|教师|医生|司机|普工)/;
  const COMPANY_SUFFIX = /(有限责任公司|股份有限公司|有限公司|公司|集团|事务所|工作室|研究院|中心|厂|店)$/;

  const seen = new Set();
  const candidates = [];

  function collect(el, baseScore) {
    if (!el || seen.has(el)) return;
    seen.add(el);

    const link = el.closest('a[href*="/gongsi/"]');
    const texts = [
      normalizeText(el.innerText || el.textContent),
      normalizeText(link && link.getAttribute('title'))
    ];

    texts.forEach((text) => {
      if (!isLikelyCompanyName(text)) return;

      let score = baseScore;
      if (COMPANY_SUFFIX.test(text)) score += 12;
      if (link) score += 8;
      if (link && normalizeText(link.getAttribute('title')) === text) score += 4;
      if (el.closest('.company-info, .sider-company, .company-detail, .job-sec-company, .company-banner')) score += 5;

      if (el.matches('.job-name, .job-title, .job-status, .salary') || el.closest(JOB_CONTAINER)) score -= 20;
      if (JOB_WORDS.test(text)) score -= 15;
      if (/(招聘|职位|岗位)/.test(text)) score -= 20;

      candidates.push({ text, score });
    });
  }

  selectorGroups.forEach(([selector, weight]) => {
    document.querySelectorAll(selector).forEach((el) => collect(el, weight));
  });

  // 公司链接是最稳定的信号，额外兜底扫描一遍
  document.querySelectorAll('a[href*="/gongsi/"]').forEach((el) => collect(el, 0));

  candidates.sort((a, b) => b.score - a.score);
  return candidates.length && candidates[0].score > 0 ? candidates[0].text : null;
}

// 5. 注入侧边栏 UI
function injectSidebar() {
  if (document.getElementById('job-helper-sidebar')) return;

  const container = document.createElement('div');
  container.id = 'job-helper-sidebar';
  container.innerHTML = `
    <div id="job-helper-pill">🔍 企业体检</div>
    <div id="job-helper-panel" class="hidden">
      <div class="jh-header">
        <h3>求职尽调助手 (MVP)</h3>
        <button id="jh-close">×</button>
      </div>
      <div id="jh-content">
        <p>正在识别企业...</p>
      </div>
    </div>
  `;
  document.body.appendChild(container);

  document.getElementById('job-helper-pill').onclick = () => {
    document.getElementById('job-helper-panel').classList.toggle('hidden');
    updatePanelData();
  };
  document.getElementById('jh-close').onclick = () => {
    document.getElementById('job-helper-panel').classList.add('hidden');
  };
}

// 6. 渲染企业数据
function updatePanelData() {
  const detectedName = extractCompanyName();
  if (detectedName) currentCompanyName = detectedName;

  const companyName = currentCompanyName || "未识别到具体公司名称";
  const data = getDynamicReport(companyName);
  
  const badgeMap = {
    red: { text: "🚨 存在较高风险信号", style: "background:#fee2e2;color:#991b1b;" },
    yellow: { text: "⚠️ 存在局部波动需核实", style: "background:#fef3c7;color:#92400e;" },
    green: { text: "✅ 经营与用工状态稳健", style: "background:#d1fae5;color:#065f46;" }
  };
  const badge = badgeMap[data.riskLevel] || badgeMap.green;

  const contentEl = document.getElementById('jh-content');
  contentEl.innerHTML = `
    <div class="jh-company-name">🏢 ${companyName}</div>
    <div class="jh-badge" style="${badge.style}">${badge.text}</div>
    <p class="jh-summary">${data.summary}</p>
    <div class="jh-risks">
      ${data.risks.map(r => `
        <div class="jh-card">
          <strong>${r.title}</strong>
          <p>${r.desc}</p>
          <span class="jh-source">📄 依据：${r.source}</span>
        </div>
      `).join('')}
    </div>
    <div style="margin-top:16px;padding:12px;background:#eff6ff;border-radius:6px;border:1px solid #bfdbfe;">
      <strong style="font-size:12px;color:#1e40af;display:block;margin-bottom:4px;">💬 建议面试反问话术：</strong>
      <p style="font-size:12px;color:#1e3a8a;margin:0;line-height:1.4;">“${data.question}”</p>
    </div>
  `;
}

// 7. 等待公司信息渲染完成后再注入侧边栏
function stopDetection() {
  if (detectObserver) {
    detectObserver.disconnect();
    detectObserver = null;
  }
  if (detectTimer) {
    clearInterval(detectTimer);
    detectTimer = null;
  }
}

function renderSidebarWhenReady() {
  const name = extractCompanyName();
  if (!name) return false;

  currentCompanyName = name;
  if (!sidebarInjected) {
    injectSidebar();
    sidebarInjected = true;
  }
  updatePanelData();
  return true;
}

function startDetection() {
  if (renderSidebarWhenReady()) return;
  if (detectObserver || detectTimer) return;

  // DOM 变化时重试（BOSS直聘详情页由 SPA 异步渲染）
  detectObserver = new MutationObserver(() => {
    if (renderSidebarWhenReady()) stopDetection();
  });
  detectObserver.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });

  // 兜底轮询：最多 30 秒，避免 MutationObserver 漏掉某些异步更新
  let attempts = 0;
  detectTimer = setInterval(() => {
    attempts += 1;
    if (renderSidebarWhenReady() || attempts >= 60) stopDetection();
  }, 500);
}

function bootstrap() {
  if (!document.body) {
    window.addEventListener('DOMContentLoaded', bootstrap, { once: true });
    return;
  }
  startDetection();
}

bootstrap();
