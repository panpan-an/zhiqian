(() => {
  const REQUEST_TIMEOUT = 30000;
  const MAX_TOKENS = 800;
  const TRUNCATION_RETRY_MAX_TOKENS = 1200;
  const MAX_JD_LENGTH = 6000;
  const MAX_DETAIL_LENGTH = 600;
  const MAX_ENTRIES = 8;
  const MAX_EXPERIENCE_LENGTH = 6000;
  const RETRY_DELAY = 400;

  const SYSTEM_PROMPT = [
    "你是一名帮助求职者给招聘方 HR 写打招呼语的助手。必须遵守：",
    "1. 只能使用用户提供的真实教育、工作、项目、技能信息，严禁编造、夸大或补充不存在的经历；",
    "2. 必须结合岗位要求，选择 1-2 段最相关的真实经历作为切入点；",
    "3. 若没有直接匹配的经历，只能如实弱化表达，不得虚构；",
    "4. 输出一段中文，120-200 字，自然、礼貌、简洁，像即时沟通的开场白；",
    "5. 不要标题、不要署名、不要列表、不要 Markdown、不要模板套话；",
    "6. 全文必须控制在 200 字以内并完整收尾，不要写到一半中断。"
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
    return {
      baseUrl: normalizeBaseUrl(source.baseUrl),
      model: String(source.model || "").trim(),
      apiKey: String(source.apiKey || "").trim()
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
      skills.length ? `【技能】\n${skills.join("、")}` : ""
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
        body: JSON.stringify({
          model: config.model,
          messages,
          temperature: typeof settings.temperature === "number" ? settings.temperature : 0.6,
          max_tokens: maxTokens,
          stream: false
        }),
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
    if (!content) {
      throw createError(JH.ERROR_CODES.LLM_REQUEST_FAILED, "模型返回内容为空，请重试", {
        retryable: true
      });
    }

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
          "请生成打招呼语。"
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
