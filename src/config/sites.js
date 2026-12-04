(() => {
  const SITES = [
    {
      id: "zhipin",
      label: "BOSS直聘",
      hostSuffixes: ["zhipin.com"],
      detailPathPattern: /^\/(?:job_detail\/[^/]+\.html|web\/geek\/job\/[^/]+\.html)/,
      company: {
        selectors: [
          [".job-banner .company-info a[href*='/gongsi/']", 20],
          [".job-banner .company-info .company-name", 20],
          [".job-banner .company-info h3 a", 18],
          [".job-banner .company-info h3", 18],
          [".job-banner .company-info .name", 18],
          [".sider-company .company-name a", 16],
          [".sider-company .company-name", 16],
          [".sider-company .company-info .name", 14],
          [".job-sec-company a[href*='/gongsi/']", 14],
          [".job-sec-company .name", 14],
          [".company-banner a[href*='/gongsi/']", 14],
          [".company-banner .name", 14],
          [".company-detail .company-name", 12],
          [".job-detail-company .company-name", 12],
          [".company-info a[href*='/gongsi/']", 12],
          [".company-info .company-name", 12],
          [".company-info .name", 10],
          [".brand-figure + div .name", 10],
          ["a[href*='/gongsi/']", 0]
        ],
        linkSelector: "a[href*='/gongsi/']",
        contextSelectors: [
          ".company-info",
          ".sider-company",
          ".company-detail",
          ".job-sec-company",
          ".company-banner"
        ],
        excludeContextSelectors: [],
        jobContainers: [".job-name", ".job-title", ".job-status", ".salary", ".job-banner .job-name"],
        excludeWords: /(职位|岗位|薪资|招聘者|BOSS直聘)/i
      },
      job: {
        jobTitle: [
          ".job-banner .info-primary .name h1",
          ".job-banner .name h1",
          ".job-banner .name",
          ".job-primary .name",
          ".job-name",
          "h1"
        ],
        jd: [
          ".job-detail .section-content",
          ".job-detail .job-sec-text",
          ".job-sec-text",
          ".job-detail-section .job-detail",
          ".job-detail",
          ".job-sec .text"
        ],
        jdExpand: [
          ".job-detail .show-more",
          ".job-detail .btn-more",
          ".job-detail .look-more",
          ".job-detail [class*='more']",
          ".job-detail [class*='expand']"
        ]
      }
    },
    {
      id: "liepin",
      label: "猎聘",
      hostSuffixes: ["liepin.com"],
      detailPathPattern: /^\/(?:job|a)\/[^/]+\.shtml/,
      company: {
        scriptKey: "compName",
        selectors: [
          [".recruiter-container .title-box a[href*='/company/']", 30],
          [".recruiter-container .title-box a", 28],
          [".recruiter-container .company-name", 24],
          [".job-apply-container .company-name", 20],
          [".company-info .company-name", 16],
          [".company-info .name", 14],
          ["a[href*='/company/']", 0]
        ],
        linkSelector: "a[href*='/company/']",
        contextSelectors: [
          ".recruiter-container",
          ".job-apply-container",
          ".company-info",
          ".company-intro-container"
        ],
        excludeContextSelectors: [
          ".love-job-container",
          ".job-list-item",
          ".job-card-pc-container",
          ".recommend"
        ],
        jobContainers: [".job-title", ".job-title-box", ".salary", ".job-salary"],
        excludeWords: /(职位|岗位|薪资)/i
      },
      job: {
        jobTitle: [
          ".name-box .name",
          ".job-title-box .name",
          ".job-title-box .job-title",
          ".title-info h1",
          "h1.name",
          ".job-title",
          "h1"
        ],
        jd: [
          ".job-intro-container [data-selector='job-intro-content']",
          ".job-intro-container .job-description",
          ".job-intro-container .paragraph",
          ".job-description",
          ".job-intro-container .text",
          ".detail-box .job-description",
          ".job-detail-box"
        ],
        jdExpand: [
          ".job-intro-container .show-more",
          ".job-intro-container .toggle-more",
          ".job-intro-container [class*='more']",
          ".job-intro-container [class*='expand']"
        ]
      }
    }
  ];

  function getSiteByHost(hostname) {
    const host = String(hostname || "").toLowerCase();
    return SITES.find((site) =>
      site.hostSuffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
    ) || null;
  }

  function isDetailPage(site, locationLike) {
    if (!site) return false;
    if (!site.detailPathPattern) return true;
    const pathname = (locationLike && locationLike.pathname) || "";
    return site.detailPathPattern.test(pathname);
  }

  globalThis.JH = globalThis.JH || {};
  globalThis.JH.sites = { list: SITES, getSiteByHost, isDetailPage };
})();
