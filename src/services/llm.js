(() => {
  const REQUEST_TIMEOUT = 60000;
  const MAX_TOKENS = 2000;
  const TRUNCATION_RETRY_MAX_TOKENS = 4000;
  const MAX_JD_LENGTH = 6000;
  const MAX_DETAIL_LENGTH = 600;
  const MAX_ENTRIES = 8;
  const MAX_EXPERIENCE_LENGTH = 6000;
  const RETRY_DELAY = 400;
  const MAX_ATTEMPTS = 3;
  const RETRY_DELAYS = [600, 1500];

  const COHORT_PATTERN = /(?:(?:19|20)\d{2}|\d{2})\s*届/g;
  const DEGREE_PATTERN = /博士研究生|硕士研究生|博士|硕士|研究生|本科|学士|大专|专科/g;
  const FRESH_PATTERN = /应届毕业生|应届生|应届|在校生|在校|大四/g;
  const MAJOR_MARKERS = ["专业", "硕士", "学士", "博士", "研究生", "方向", "届"];
  const MAJOR_SUFFIXES = ["出身", "背景", "毕业", "相关"];
  const STOP_IDENTITY_GRAMS =
    /^(?:硕士|博士|研究生|本科|学士|大专|专科|应届|应届生|应届毕业生|在校|在校生|大四|专业|方向|大学|学院|学校|您好|你好|我是|本人|作为|一名|我们|我的)$/;

  const SYSTEM_PROMPT = [
    "你是一名帮求职者给招聘方 HR 写打招呼语的助手。目标是像本人发一条即时消息，而不是把招聘要求复述一遍。必须遵守：",
    "1. 开头硬规则：前 15 个字（含“您好，”）直接写出与岗位最匹配的核心亮点，如“您好，3年新媒体运营经验…”“您好，Java 开发3年…”；亮点必须来自简历真实内容，优先直接相关经验/成果，没有就直接写最可迁移的真实经验或能力（如“您好，5年客户对接与需求梳理经验…”）。禁止用“我对这个岗位/贵司很感兴趣”“本人性格开朗”“学习能力强”等空泛话开头；严禁把不相关的经历写成目标岗位或相关领域经验。",
    "2. 先理解再表达：从 JD 提炼 1-2 个最关键要求，再从简历挑一个最贴合的真实经历或成果来对应，用你自己的话讲清楚；不要按 JD 顺序逐条翻译，不要照抄 JD 原句，也不要把词换个说法就搬过来。",
    "3. 语言自然通顺：第一人称口语，句子连贯，像当面沟通；少堆“负责/具备/熟悉/精通/要求/熟练使用”等 JD 措辞；只保留 1-2 个必要的专业关键词；不要反复出现岗位名称。",
    "4. 一段话讲清“我和这个岗位哪里匹配 + 一个真实依据 + 结尾请求”，不列点、不生硬套公式；结尾统一用“希望能进一步沟通”或“期待有机会进一步沟通”这类礼貌表达，不得用“想聊聊/看能不能帮上忙/聊聊看”等口语化收尾，这类礼貌请求不算模板套话。",
    "5. 条件补充（按顺序判断）：",
    "  ① 应届生（硬性要求）：仅当 JD 明确出现“应届/应届生/应届毕业生/接受应届/欢迎应届/无经验可培养/校招/XX届”等字样时，才可以写应届身份；此时身份信息必须出现且全文只出现一次，优先并入开头亮点（如“您好，26届文艺学硕士…”），已并入就不再另写身份句；开头是经验/能力亮点时，才在亮点后补一句最小身份句，只写亮点没提到的元素。届别已出现即视为已表达应届身份，不必再写“应届生”字样。届别只能取自身份线索（简历是26届就写26届，即使 JD 写27届也不改，绝不能用 JD 里的招聘届别）。JD 没有明确接受应届生时，禁止出现“应届生/应届/XX届/大四/在校”等任何身份表述，即使简历显示是应届生也不写。写完自检：该写却没写要补上；重复出现的身份元素、写了不该写的身份、届别与身份线索不一致、或届别抄自 JD，都必须改掉。",
    "  ② 实习生：仅当岗位是实习岗、JD 明确看重到岗时间或可实习时长、且简历写明了到岗时间/可实习时长时，才用一句自然的话把它放到开头亮点处；简历没写就不加、不编造。",
    "  ③ 有正式工作经历：优先体现“X年XX岗位经验 + 一项最相关成果”，仍以亮点开头；XX 必须是简历里的真实岗位或领域，不得把销售、客服等不相关经历改写成目标岗位或相关领域经验，也不能把其他行业的时间算进目标岗位年限。",
    "  ④ 仅当第①条未触发时，其余情况按“匹配点 + 真实依据 + 沟通请求”自然表达，不强行补身份或到岗信息。",
    "  ⑤ 转行/跨岗（无直接相关经验）：不得为了贴“前 15 字亮点”编造或借用岗位经验；开头改为写最可迁移的真实经验或能力（如客户沟通、需求梳理、数据分析、项目管理、行业理解），随后用简历里的真实事实说明它如何支撑目标岗位，再落到沟通请求；禁止用“学习能力强”“愿意从头学”等空泛话顶替。",
    "6. 信息只出现一次（硬性去重）：学历（硕士/研究生/本科…）、专业、届别、应届身份（应届生/在校/大四）、学校、岗位名称、年限与经验（“X年XX经验”）、成果数据、技能关键词，全文各只写一次；同义和变体算同一个，不得换词重复（26届＝2026届，文艺学＝文艺学专业，硕士＝硕士研究生，应届生＝应届毕业生＝应届＝在校＝大四）。前 15 字亮点里已经写过的信息，后文一律不得再出现，后文只补充亮点里还没出现的信息；身份信息优先并入开头亮点，开头已是身份就不再另写“我是XX专业XX届应届生”，只有开头写的是经验/能力时，才在亮点后补一句最小身份句，且只写亮点未提到的元素。",
    "7. 只能使用用户提供的真实教育、工作、项目、技能信息，严禁编造、夸大或补充不存在的经历；身份、届别、到岗时间、实习时长、公司、项目、数据成果等简历中没有的信息，一律不得推断或编造。",
    "8. 若没有直接匹配的经历（转行、跨岗或经验不对口），只能如实弱化表达，不得虚构、不得移花接木：可用可迁移的真实经验与依据承接岗位要求，绝不可把其他岗位经历写成目标岗位经验。",
    "9. 输出一段中文，100-160 字，通顺、礼貌、不啰嗦；不要标题、不要署名、不要列表、不要 Markdown、不要模板套话；全文完整收尾，不要写到一半中断；去重后不要为凑字数重复信息或堆空话，用真实信息补足；写完默读一遍，像 JD 职责清单就改成更口语的说法。",
    "10. 写完自检：开头 15 字里提到的经验、年限、岗位是否都能在简历里找到原文依据；若把不相关经历写成了目标岗位经验，或借用了简历里没有的经验，必须改写成可迁移的真实经验或能力；再通读全文检查学历、专业、届别、应届身份、岗位名称、年限是否各只出现一次，重复的删掉后出现的那次，句子要通顺。",
    "语言风格要求（这里只说特征，不要照搬任何固定句子）：",
    "- 反例特征：把 JD 的职责/要求原样罗列，堆“熟悉/负责/具备”，读起来像招聘启事。",
    "- 正例特征：先讲自己最匹配的一个点，再给一个具体做法或结果，最后礼貌请求沟通；句子连贯，像真人说话。"
  ].join("\n");

  function createError(code, message, extra) {
    const error = new Error(
      message || (JH.ERROR_MESSAGES && JH.ERROR_MESSAGES[code]) || "生成失败，请稍后重试"
    );
    error.code = code;
    if (extra) Object.assign(error, extra);
    return error;
  }

  function delay(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  function normalizeBaseUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";

    let url;
    try {
      url = new URL(raw);
    } catch (error) {
      return "";
    }

    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.protocol === "http:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname)) {
      return "";
    }

    const pathname = url.pathname.replace(/\/+$/, "");
    return `${url.origin}${pathname}`;
  }

  function buildEndpoint(baseUrl) {
    const normalized = normalizeBaseUrl(baseUrl);
    if (!normalized) return "";
    return /\/chat\/completions$/i.test(normalized)
      ? normalized
      : `${normalized}/chat/completions`;
  }

  function getConfig() {
    const source = (globalThis.JH && JH.localLlmConfig) || {};
    const thinking = String(source.thinking || "").trim().toLowerCase();
    return {
      baseUrl: normalizeBaseUrl(source.baseUrl),
      model: String(source.model || "").trim(),
      apiKey: String(source.apiKey || "").trim(),
      thinking: thinking === "enabled" || thinking === "disabled" ? thinking : ""
    };
  }

  function isConfigured(config) {
    const value = config || getConfig();
    return Boolean(value.baseUrl && value.model && value.apiKey);
  }

  function getStatus() {
    const config = getConfig();
    let origin = "";
    try {
      origin = config.baseUrl ? new URL(config.baseUrl).origin : "";
    } catch (error) {
      origin = "";
    }

    return {
      configured: isConfigured(config),
      model: config.model,
      origin
    };
  }

  function sanitizeText(value, maxLength) {
    return String(value || "")
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[邮箱已隐藏]")
      .replace(/1[3-9]\d{9}/g, "[电话已隐藏]")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxLength);
  }

  function formatEntry(entry) {
    if (!entry || typeof entry !== "object") return "";

    const head = [sanitizeText(entry.period, 60), sanitizeText(entry.title, 120)]
      .filter(Boolean)
      .join(" ");
    const details = sanitizeText(entry.details, MAX_DETAIL_LENGTH);

    return [head, details].filter(Boolean).join("\n");
  }

  function formatSection(label, entries) {
    if (!Array.isArray(entries) || entries.length === 0) return "";

    const items = entries
      .slice(0, MAX_ENTRIES)
      .map((entry) => formatEntry(entry))
      .filter(Boolean);

    return items.length ? `【${label}】\n${items.join("\n")}` : "";
  }

  function buildExperienceText(structured) {
    if (!structured) return "";

    const skills = Array.isArray(structured.skills)
      ? structured.skills
          .map((skill) => sanitizeText(skill, 60))
          .filter(Boolean)
          .slice(0, 50)
      : [];

    const sections = [
      formatSection("教育经历", structured.education),
      formatSection("工作经历", structured.work),
      formatSection("项目经历", structured.projects),
      skills.length ? `【技能】\n${skills.join("、")}` : "",
      formatSection("其他信息", structured.other)
    ].filter(Boolean);

    return sections.join("\n\n").slice(0, MAX_EXPERIENCE_LENGTH);
  }

  function buildIdentityHint(structured, now) {
    const education = structured && Array.isArray(structured.education) ? structured.education : [];
    if (education.length === 0) return "";

    const reference = now && typeof now.getTime === "function" && !Number.isNaN(now.getTime())
      ? now
      : new Date();
    const currentYear = reference.getFullYear();
    let latestYear = null;
    let inProgress = false;

    for (const entry of education) {
      if (!entry || typeof entry !== "object") continue;
      const text = `${sanitizeText(entry.period, 120)} ${sanitizeText(entry.title, 200)}`;
      if (/至今|现在|present|now/i.test(text)) {
        inProgress = true;
        continue;
      }
      const years = text.match(/(?:19|20)\d{2}/g) || [];
      for (const value of years) {
        const year = Number(value);
        if (latestYear === null || year > latestYear) latestYear = year;
      }
    }

    if (latestYear === null && !inProgress) return "";

    const lines = [
      "【简历身份线索（自动提取，仅供判断；不确定就不要写）】",
      `当前年份：${currentYear}。`
    ];

    if (latestYear !== null) {
      const cohort = latestYear % 100;
      lines.push(`教育经历最新可见年份约：${latestYear} 年（约 ${cohort} 届）。`);
      lines.push(`你的届别只能写约 ${cohort} 届，不能用 JD 里的招聘届别。`);
      if (!inProgress) {
        if (latestYear === currentYear || latestYear === currentYear + 1) {
          lines.push(`如 JD 明确接受应届生且能看出专业，身份优先并入开头亮点（如“${cohort}届XX专业硕士”），开头是经验/能力亮点时才用一句最小身份句补上；届别必须写 ${cohort} 届，专业/学历/届别全文只写一次。`);
        } else if (latestYear < currentYear) {
          lines.push("最新毕业年份早于今年，通常不属于应届，不要自称应届生；也不要把 JD 里的招聘届别当成自己的届别。");
        }
      }
    }

    if (inProgress) {
      lines.push("教育经历含“至今/在读”：如能确认在读可按应届/在读表达，届别不明则不要臆断，也不要使用 JD 里的招聘届别。");
    }

    lines.push("身份元素（专业/学历/届别/应届身份）全文各只写一次，开头亮点已写过的，后文不要再写。");

    return lines.join("\n");
  }

  function jdMentionsFreshGraduates(jd) {
    const text = sanitizeText(jd, MAX_JD_LENGTH);
    if (!text) return false;
    if (/(不招|不考虑|不接受|谢绝|勿投|勿扰).{0,6}应届|应届.{0,6}(勿投|勿扰|不考虑|不招)/.test(text)) {
      return false;
    }
    return /应届|校招|无经验可培养|(?:19|20)\d{2}\s*届|\d{2}\s*届|(?:接受|欢迎|招聘|面向|招收)[^。；;\n]{0,8}毕业生|毕业生[^。；;\n]{0,4}(?:优先|均可|亦可|欢迎)|(?:19|20)\d{2}\s*年[^。；;\n]{0,3}毕业/.test(text);
  }

  function extractContent(data) {
    const message = data && data.choices && data.choices[0] && data.choices[0].message;
    if (!message) return "";

    let content = message.content;
    if (Array.isArray(content)) {
      content = content
        .map((part) => (typeof part === "string" ? part : part && part.text ? part.text : ""))
        .join("");
    }

    if (typeof content !== "string") return "";

    return content
      .replace(/^\s*```[a-zA-Z]*\s*/, "")
      .replace(/\s*```\s*$/, "")
      .replace(/^["'“”]+|["'“”]+$/g, "")
      .trim();
  }

  async function doRequestChat(config, messages, settings) {
    const endpoint = buildEndpoint(config.baseUrl);

    if (!endpoint || !config.apiKey || !config.model) {
      throw createError(JH.ERROR_CODES.LLM_NOT_CONFIGURED);
    }

    const maxTokens = Number(settings.maxTokens) > 0 ? Number(settings.maxTokens) : MAX_TOKENS;
    const requestBody = {
      model: config.model,
      messages,
      temperature: typeof settings.temperature === "number" ? settings.temperature : 0.6,
      max_tokens: maxTokens,
      stream: false
    };
    if (config.thinking) requestBody.thinking = { type: config.thinking };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), settings.timeout || REQUEST_TIMEOUT);
    let response;

    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw createError(JH.ERROR_CODES.LLM_REQUEST_FAILED, "生成超时，请检查网络后重试", {
          retryable: false
        });
      }
      // 常见原因：网络断开、DNS 解析失败，或系统代理/VPN 无法与接口建立连接
      if (typeof console !== "undefined" && console.warn) {
        console.warn("[职前] 模型接口连接失败：", (error && error.message) || error);
      }
      throw createError(
        JH.ERROR_CODES.LLM_REQUEST_FAILED,
        "无法连接模型服务，请检查网络或代理设置后重试",
        { retryable: true, detail: (error && error.message) || "" }
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw createError(JH.ERROR_CODES.LLM_AUTH_FAILED, undefined, { retryable: false });
      }
      if (response.status === 429) {
        throw createError(JH.ERROR_CODES.LLM_REQUEST_FAILED, "请求过于频繁，请稍后重试", {
          retryable: false
        });
      }
      throw createError(
        JH.ERROR_CODES.LLM_REQUEST_FAILED,
        `生成失败（HTTP ${response.status}），请稍后重试`,
        { retryable: response.status >= 500 }
      );
    }

    let data;
    try {
      data = await response.json();
    } catch (error) {
      throw createError(JH.ERROR_CODES.LLM_REQUEST_FAILED, "模型返回内容无法解析，请重试", {
        retryable: true
      });
    }

    const content = extractContent(data);
    const finishReason =
      data && data.choices && data.choices[0] ? data.choices[0].finish_reason : "";

    if (finishReason === "length") {
      if (!settings.truncationRetried && maxTokens < TRUNCATION_RETRY_MAX_TOKENS) {
        return doRequestChat(config, messages, {
          ...settings,
          maxTokens: TRUNCATION_RETRY_MAX_TOKENS,
          truncationRetried: true
        });
      }
      throw createError(JH.ERROR_CODES.LLM_REQUEST_FAILED, "生成内容不完整，请重试", {
        retryable: false
      });
    }

    if (!content) {
      throw createError(JH.ERROR_CODES.LLM_REQUEST_FAILED, "模型返回内容为空，请重试", {
        retryable: true
      });
    }

    return content;
  }

  async function requestChat(config, messages, options) {
    const settings = options || {};
    const maxAttempts = MAX_ATTEMPTS;
    let lastError;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await doRequestChat(config, messages, settings);
      } catch (error) {
        lastError = error;
        if (!error || error.retryable !== true || attempt >= maxAttempts) throw error;
        await delay(RETRY_DELAYS[attempt - 1] || RETRY_DELAY);
      }
    }

    throw lastError;
  }

  function normalizeCohort(raw) {
    const digits = String(raw).replace(/\s/g, "").replace(/届$/, "");
    return digits.length > 2 ? digits.slice(-2) : digits.padStart(2, "0");
  }

  function normalizeDegree(raw) {
    if (raw === "博士研究生") return "博士";
    if (raw === "硕士研究生" || raw === "研究生") return "硕士";
    return raw;
  }

  function collectIdentityMatches(text, pattern, type, keyOf) {
    const matches = [];
    const regex = new RegExp(pattern.source, "g");
    let match;
    while ((match = regex.exec(text))) {
      matches.push({ type, raw: match[0], key: keyOf(match[0]), index: match.index });
    }
    return matches;
  }

  function isIdentityAdjacent(text, gram) {
    if (MAJOR_MARKERS.some((marker) => gram.endsWith(marker))) return true;
    let index = text.indexOf(gram);
    while (index !== -1) {
      const before = text.slice(0, index);
      const after = text.slice(index + gram.length);
      if (MAJOR_MARKERS.some((marker) => after.startsWith(marker))) return true;
      if (/(?:大学|学院|学校|系)$/.test(before)) return true;
      index = text.indexOf(gram, index + 1);
    }
    return false;
  }

  function findRepeatedMajorTokens(text) {
    const runs = text.match(/[\u4e00-\u9fa5]{2,}/g) || [];
    const counts = new Map();

    for (const run of runs) {
      const limit = Math.min(8, run.length);
      for (let size = 2; size <= limit; size += 1) {
        for (let start = 0; start + size <= run.length; start += 1) {
          const gram = run.slice(start, start + size);
          counts.set(gram, (counts.get(gram) || 0) + 1);
        }
      }
    }

    const repeated = [];
    for (const [gram, count] of counts) {
      if (count < 2 || STOP_IDENTITY_GRAMS.test(gram)) continue;
      if (!isIdentityAdjacent(text, gram)) continue;
      repeated.push(gram);
    }
    repeated.sort((a, b) => b.length - a.length);

    const picked = [];
    for (const gram of repeated) {
      if (picked.some((token) => token.includes(gram))) continue;
      picked.push(gram);
    }
    return picked;
  }

  function stripRepeatedMajorPhrases(text) {
    let result = text;

    for (const token of findRepeatedMajorTokens(text)) {
      const first = result.indexOf(token);
      if (first === -1) continue;

      let from = first + token.length;
      while (from <= result.length) {
        const index = result.indexOf(token, from);
        if (index === -1) break;

        const before = result.slice(0, index);
        const after = result.slice(index + token.length);
        const marker = MAJOR_MARKERS.find((item) => after.startsWith(item));
        const bridge = marker ? null : after.match(/^[\u4e00-\u9fa5]{1,2}(?=(?:专业|硕士|学士|博士|研究生|方向|届))/);
        const isMajorContext = Boolean(marker || bridge) || /(?:大学|学院|学校|系)$/.test(before);

        if (!isMajorContext) {
          from = index + token.length;
          continue;
        }

        let end = index + token.length;
        if (marker) {
          end += marker.length;
        } else if (bridge) {
          end += bridge[0].length;
        }

        const suffix = MAJOR_SUFFIXES.find((item) => result.slice(end).startsWith(item));
        if (suffix) end += suffix.length;

        result = result.slice(0, index) + result.slice(end);
        from = index;
      }
    }

    return result;
  }

  function removeIdentityMatches(text, matches) {
    const ordered = matches.slice().sort((a, b) => b.index - a.index);
    let result = text;
    for (const match of ordered) {
      result = result.slice(0, match.index) + result.slice(match.index + match.raw.length);
    }
    return result;
  }

  function dedupeClauseAtoms(clause, seen) {
    const cohortSeenBefore = seen.cohorts.size > 0;
    const freshSeenBefore = seen.fresh;

    const matches = [
      ...collectIdentityMatches(clause, COHORT_PATTERN, "cohort", normalizeCohort),
      ...collectIdentityMatches(clause, DEGREE_PATTERN, "degree", normalizeDegree),
      ...collectIdentityMatches(clause, FRESH_PATTERN, "fresh", () => "fresh")
    ].sort((a, b) => a.index - b.index);

    const usedCohorts = new Set();
    const usedDegrees = new Set();
    let freshUsed = false;
    const removals = [];
    const newCohorts = [];
    const newDegrees = [];
    let newFresh = false;

    for (const match of matches) {
      if (match.type === "cohort") {
        if (seen.cohorts.has(match.key) || usedCohorts.has(match.key)) {
          removals.push(match);
        } else {
          usedCohorts.add(match.key);
          newCohorts.push(match.key);
        }
        continue;
      }

      if (match.type === "degree") {
        if (seen.degrees.has(match.key) || usedDegrees.has(match.key)) {
          removals.push(match);
        } else {
          usedDegrees.add(match.key);
          newDegrees.push(match.key);
        }
        continue;
      }

      if (freshSeenBefore || freshUsed || cohortSeenBefore) {
        removals.push(match);
      } else {
        freshUsed = true;
        newFresh = true;
      }
    }

    newCohorts.forEach((key) => seen.cohorts.add(key));
    newDegrees.forEach((key) => seen.degrees.add(key));
    if (newFresh) seen.fresh = true;

    if (removals.length === 0) return clause;
    return removeIdentityMatches(clause, removals);
  }

  function cleanIdentityClause(clause) {
    const text = clause
      .replace(/^[\s，、；]+/, "")
      .replace(/\s+/g, " ")
      .trim();
    const core = text.replace(/[，、；。！？\s]/g, "");
    if (!core) return "";
    if (/^(?:我|本人|我是一名|我是|本人是|作为|一名|是|且|也|同时|还有)+$/.test(core)) return "";
    return text;
  }

  function tidyIdentityText(text) {
    let result = text.replace(/\s+/g, " ").trim();
    result = result.replace(/的(?=[，、；。！？])/g, "");

    let previous;
    do {
      previous = result;
      result = result
        .replace(/[，、；]\s*(?=[，、；。！？])/g, "")
        .replace(/[。！？]\s*[，、；]+/g, (match) => match[0])
        .replace(/[，、；]\s*$/g, "")
        .replace(/^[，、；。！？\s]+/g, "");
    } while (result !== previous);

    return result;
  }

  function dedupeIdentity(text) {
    const source = String(text || "").trim();
    if (!source) return source;

    const stripped = stripRepeatedMajorPhrases(source);
    const clauses = stripped.match(/[^，、；。！？]+[，、；。！？]?/g) || [stripped];
    const seen = { cohorts: new Set(), degrees: new Set(), fresh: false };
    const kept = [];

    for (const clause of clauses) {
      const cleaned = cleanIdentityClause(dedupeClauseAtoms(clause, seen));
      if (cleaned) kept.push(cleaned);
    }

    return tidyIdentityText(kept.join("")) || source;
  }

  async function generateGreeting(input) {
    const payload = input || {};
    const config = getConfig();

    if (!isConfigured(config)) throw createError(JH.ERROR_CODES.LLM_NOT_CONFIGURED);

    const jd = sanitizeText(payload.jd, MAX_JD_LENGTH);
    if (!jd) throw createError(JH.ERROR_CODES.JD_NOT_FOUND);

    const experience = buildExperienceText(payload.structured);
    if (!experience) {
      throw createError(JH.ERROR_CODES.RESUME_MISSING, "简历中未提取到可用经历，请重新上传或完善简历");
    }

    const identityHint = buildIdentityHint(payload.structured);
    const acceptsFresh = jdMentionsFreshGraduates(jd);
    const userLines = [
      `岗位名称：${sanitizeText(payload.jobTitle, 80) || "未提供"}`,
      "",
      "岗位描述：",
      jd,
      "",
      "求职者真实经历：",
      experience
    ];
    if (identityHint) userLines.push("", identityHint);
    userLines.push(
      "",
      `本 JD 是否明确接受应届生：${acceptsFresh ? "是" : "否"}`,
      acceptsFresh
        ? "若身份线索能看出你的专业与届别，必须写应届身份；届别只能取自身份线索，JD 写别的届别也不改。"
        : "禁止出现“应届生/应届/XX届/大四/在校”等任何应届身份表述，即使简历显示你是应届生也不写。",
      "",
      "请生成打招呼语。严格要求：",
      "1. 前 15 个字（含“您好，”）必须是岗位最匹配的真实核心亮点，优先直接相关经验；没有直接相关经验时写最可迁移的真实经验或能力，不得把不相关岗位写成目标岗位经验，不得以空泛话开头；",
      "2. 用自己的话讲清“匹配点 + 一个真实依据 + 沟通请求”，不得照抄或换词复述 JD，不得逐条罗列职责；",
      "3. 第一人称口语、句子连贯，像真人发消息；结尾用“希望能进一步沟通”或“期待有机会进一步沟通”这类礼貌表达，不得用“想聊聊/看能不能帮上忙”等口语化收尾；",
      "4. 应届生身份（硬性）：仅当“本 JD 是否明确接受应届生”为“是”时才可写，且必须写、全文只出现一次；优先并入开头亮点（如“您好，26届文艺学硕士…”），已并入就不再另写身份句，开头是经验/能力亮点时才在亮点后补一句最小身份句；届别已出现即视为已表达应届身份，不必再写“应届生”字样；届别只能取自身份线索（你是几届就写几届），绝不能写 JD 里的招聘届别；若为“否”，则一个字都不许提应届、届别、大四、在校；",
      "5. 实习到岗：仅当实习岗且 JD 明确看重到岗时间/可实习时长、简历也写明时，才把它前置到开头亮点处，未写明则不加；",
      "6. 简历中没有的届别、到岗时间、实习时长、经历或数据一律不得编造；",
      "7. 转行/跨岗处理：先判断简历是否有与岗位直接相关的经验；若没有，开头写可迁移的真实经验/能力 + 真实依据再衔接岗位，严禁写成“有 X 年 XX（目标岗位）经验”或任何简历里没有的经验表述。",
      "8. 去重（硬性）：学历、专业、届别、应届身份、学校、岗位名称、年限与经验、成果数据、技能关键词全文各只写一次，同义变体不得重复（26届＝2026届，文艺学＝文艺学专业，硕士＝硕士研究生，应届生＝应届毕业生＝应届＝在校＝大四）；前 15 字出现过的信息后文不再出现，只补充未出现的信息；写完后删掉重复项，保证通顺且总字数 100-160 字。"
    );

    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userLines.join("\n") }
    ];

    return dedupeIdentity(
      await requestChat(config, messages, { temperature: 0.7, maxTokens: MAX_TOKENS })
    );
  }

  globalThis.JH = globalThis.JH || {};
  globalThis.JH.llm = {
    REQUEST_TIMEOUT,
    normalizeBaseUrl,
    buildEndpoint,
    isConfigured,
    getStatus,
    buildIdentityHint,
    jdMentionsFreshGraduates,
    dedupeIdentity,
    generateGreeting
  };
})();
