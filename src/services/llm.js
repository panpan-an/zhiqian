(() => {
  const REQUEST_TIMEOUT = 60000;
  const MAX_TOKENS = 2000;
  const TRUNCATION_RETRY_MAX_TOKENS = 4000;
  const MAX_JD_LENGTH = 6000;
  const MAX_DETAIL_LENGTH = 600;
  const MAX_ENTRIES = 8;
  const MAX_EXPERIENCE_LENGTH = 6000;
  const RETRY_DELAY = 400;

  const SYSTEM_PROMPT = [
    "你是一名帮助求职者给招聘方 HR 写打招呼语的助手。必须遵守：",
    "1. 开头硬规则：前 15 个字（含“您好，”）必须直接写出与岗位最匹配的核心亮点，如“您好，3年新媒体运营经验…”“您好，Java 开发3年…”；禁止以“我对这个岗位/贵司很感兴趣”“本人性格开朗”“学习能力强”等空泛话开头；",
    "2. 固定结构公式：岗位匹配优势 + 核心经验/技能 + 求职状态/行动请求；先亮匹配点，再补 1-2 条与岗位要求直接对应的真实经历或数据成果，最后表达沟通或面试请求；",
    "3. 紧扣岗位描述（JD）：识别 JD 最看重的技能或经验，直接点明自己具备这些能力，优先复用 JD 中的关键词；",
    "4. 身份模板按条件使用，不得硬套：简历明确显示有工作经历时，可参考职场人写法（X年XX岗位经验 + 擅长技能 + 公司/项目 + 数据成果 + 请求沟通）；简历明确显示在读/应届/实习且无正式工作经历时，可参考应届生/实习生写法（学校专业年级 + 相关实习/项目 + 技能工具，简历中有到岗时间或实习时长则前置说明）；若无法从简历明确判断身份，禁止套用以上任一模板，直接按第 2 条公式生成；",
    "5. 只能使用用户提供的真实教育、工作、项目、技能信息，严禁编造、夸大或补充不存在的经历；身份、到岗时间、实习时长、公司、项目、数据成果等简历中没有的信息一律不得推断或编造；",
    "6. 若没有直接匹配的经历，只能如实弱化表达，不得虚构；",
    "7. 输出一段中文，120-200 字，自然、礼貌、简洁，像即时沟通的开场白；",
    "8. 不要标题、不要署名、不要列表、不要 Markdown、不要模板套话；",
    "9. 全文必须控制在 200 字以内并完整收尾，不要写到一半中断。"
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
      throw createError(JH.ERROR_CODES.LLM_REQUEST_FAILED, "无法连接模型服务，请检查网络与接口地址", {
        retryable: true
      });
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
    const maxAttempts = 2;
    let lastError;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await doRequestChat(config, messages, settings);
      } catch (error) {
        lastError = error;
        if (!error || error.retryable !== true || attempt >= maxAttempts) throw error;
        await delay(RETRY_DELAY);
      }
    }

    throw lastError;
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

    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          `岗位名称：${sanitizeText(payload.jobTitle, 80) || "未提供"}`,
          "",
          "岗位描述：",
          jd,
          "",
          "求职者真实经历：",
          experience,
          "",
          "请生成打招呼语。严格要求：",
          "1. 前 15 个字（含“您好，”）必须是岗位最匹配的核心亮点，不得以“对这个岗位/贵司感兴趣”等空话开头；",
          "2. 按“岗位匹配优势 + 核心经验/技能 + 求职状态/行动请求”组织；",
          "3. 仅当简历能明确判断身份时才参考职场人或应届生/实习生写法，判断不出则按上述公式生成，不得硬套模板；",
          "4. 简历中没有的身份、到岗时间、实习时长、经历或数据一律不得编造。"
        ].join("\n")
      }
    ];

    return requestChat(config, messages, { temperature: 0.6, maxTokens: MAX_TOKENS });
  }

  globalThis.JH = globalThis.JH || {};
  globalThis.JH.llm = {
    REQUEST_TIMEOUT,
    normalizeBaseUrl,
    buildEndpoint,
    isConfigured,
    getStatus,
    generateGreeting
  };
})();
