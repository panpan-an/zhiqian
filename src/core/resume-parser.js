(() => {
  const MAX_FILE_SIZE = 10 * 1024 * 1024;
  const MAX_TEXT_LENGTH = 200000;
  const SUPPORTED_EXTENSIONS = [".pdf", ".docx"];

  const SECTION_DEFINITIONS = [
    {
      key: "education",
      pattern: /^(?:(?:教育经历|教育背景|学习经历|教育情况)(?:\s*[|/·-]?\s*education)?|education)$/i
    },
    {
      key: "work",
      pattern: /^(?:(?:工作经历|工作经验|职业经历|实习经历|工作履历)(?:\s*[|/·-]?\s*(?:work\s*experience|experience))?|work\s*experience|experience)$/i
    },
    {
      key: "projects",
      pattern: /^(?:(?:项目经历|项目经验|项目实践)(?:\s*[|/·-]?\s*projects?)?|projects?)$/i
    },
    {
      key: "skills",
      pattern: /^(?:(?:专业技能|技能特长|技能清单|技能|专业能力)(?:\s*[|/·-]?\s*skills?)?|skills?)$/i
    },
    {
      key: "other",
      pattern: /^(?:自我评价|个人总结|个人简介|证书|荣誉奖项|获奖经历|其他|summary|profile)$/i
    }
  ];

  const DATE_RANGE_RE = /(?:19|20)\d{2}\s*(?:[.\-/年]\s*\d{1,2}\s*月?)?\s*(?:-|–|—|~|至|到)\s*(?:(?:19|20)\d{2}\s*(?:[.\-/年]\s*\d{1,2}\s*月?)?|至今|现在|present|now)/i;

  const PERSONAL_FIELD_LINE_RE = /^[ \t]*(?:姓\s*名|性\s*别|年\s*龄|出生(?:年月|日期)?|生\s*日|民\s*族|籍\s*贯|政治面貌|婚姻状况|身份证(?:号码|号)?|住\s*址|现居(?:地|地址)?|居住地|地\s*址|联系方式|联系(?:电话|方式)|电\s*话|手机(?:号码|号)?|电子邮箱|邮\s*箱|微信号?|QQ(?:号)?|wechat|weixin|e-?mail|phone|mobile|tel|address)(?:[ \t]*[:：][ \t]*|[ \t]+)[^\n]*$/gim;
  const NAME_LABEL_RE = /^[ \t]*(?:姓\s*名|name)\s*[:：][^\n]*/gim;
  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const ID_CARD_RE = /(?<!\d)\d{17}[\dXx](?!\d)/g;
  const MOBILE_RE = /(?<!\d)1[3-9]\d(?:[\s-]?\d{4}){2}(?!\d)/g;
  const LANDLINE_RE = /(?<!\d)0\d{2,3}[- ]\d{7,8}(?!\d)/g;
  const WECHAT_RE = /(?:微信号?|wechat(?:\s*id)?|wx(?:id)?)\s*[:：]?\s*[A-Za-z][-_A-Za-z0-9]{5,19}/gi;
  const QQ_RE = /QQ\s*(?:号)?\s*[:：]?\s*\d{5,12}/gi;

  const PERSONAL_HEADER_RE = /^(?:个人简历|求职简历|简历|resume|curriculum\s+vitae|基本信息|个人信息|个人资料|联系方式|求职意向|求职目标|应聘职位|目标岗位)$/i;

  const SCRIPT_BASE = (() => {
    if (typeof document === "undefined") return "";
    const script = document.currentScript;
    if (!script || !script.src) return "";
    return new URL(".", script.src).href;
  })();

  function getErrorCode(name) {
    return (globalThis.JH && JH.ERROR_CODES && JH.ERROR_CODES[name]) || name;
  }

  function getErrorMessage(code, fallback) {
    return (globalThis.JH && JH.ERROR_MESSAGES && JH.ERROR_MESSAGES[code]) || fallback;
  }

  function createError(codeName, fallback) {
    const code = getErrorCode(codeName);
    const error = new Error(getErrorMessage(code, fallback || "简历处理失败，请重试"));
    error.code = code;
    return error;
  }

  function getAssetUrl(relativePath) {
    if (globalThis.chrome && chrome.runtime && chrome.runtime.getURL) {
      return chrome.runtime.getURL(`src/vendor/pdfjs/${relativePath}`);
    }
    if (SCRIPT_BASE) {
      return new URL(`../vendor/pdfjs/${relativePath}`, SCRIPT_BASE).href;
    }
    return relativePath;
  }

  function getExtension(fileName) {
    const lowerName = String(fileName || "").toLowerCase();
    return SUPPORTED_EXTENSIONS.find((extension) => lowerName.endsWith(extension)) || "";
  }

  function normalizeText(value) {
    return String(value || "")
      .replace(/\r\n?/g, "\n")
      .replace(/\u00a0/g, " ")
      .replace(/[\u200b-\u200d\ufeff]/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function joinTextItems(items) {
    const textItems = (items || []).filter(
      (item) => item && typeof item.str === "string" && item.str.length > 0
    );
    let text = "";
    let lastY = null;

    for (let index = 0; index < textItems.length; index++) {
      const item = textItems[index];
      const currentY = getItemY(item);
      const lineChanged = lastY !== null && currentY !== null && Math.abs(currentY - lastY) > 3;

      if (lineChanged && !text.endsWith("\n")) text += "\n";
      text += item.str;

      if (item.hasEOL) {
        if (!text.endsWith("\n")) text += "\n";
      } else {
        const next = textItems[index + 1];
        const nextY = next ? getItemY(next) : null;
        const sameLine = nextY === null || currentY === null || Math.abs(currentY - nextY) <= 3;
        if (sameLine && next && shouldInsertSpace(item.str, next.str)) text += " ";
      }

      if (currentY !== null) lastY = currentY;
    }

    return text;
  }

  function getItemY(item) {
    const transform = item && item.transform;
    if (!Array.isArray(transform) || transform.length < 6) return null;
    const y = Number(transform[5]);
    return Number.isFinite(y) ? y : null;
  }

  function shouldInsertSpace(current, next) {
    const last = current.slice(-1);
    const first = next.charAt(0);
    if (!last || !first) return false;
    if (/\s/.test(last) || /\s/.test(first)) return false;
    if (/[\u3400-\u9fff\uf900-\ufaff]/.test(last) || /[\u3400-\u9fff\uf900-\ufaff]/.test(first)) {
      return false;
    }
    return /[A-Za-z0-9,.!?;:'")\]]/.test(last) && /[A-Za-z0-9(\["']/.test(first);
  }

  async function extractPdfText(arrayBuffer) {
    const pdfjs = globalThis.pdfjsLib;
    if (!pdfjs || typeof pdfjs.getDocument !== "function") {
      throw createError("RESUME_PARSE_FAILED");
    }

    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = getAssetUrl("pdf.worker.min.js");
    }

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer),
      cMapUrl: getAssetUrl("cmaps/"),
      cMapPacked: true,
      standardFontDataUrl: getAssetUrl("standard_fonts/"),
      isEvalSupported: false
    });

    const pdf = await loadingTask.promise;
    const pageTexts = [];

    try {
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        pageTexts.push(joinTextItems(content.items));
        page.cleanup();
      }
    } finally {
      await pdf.destroy();
    }

    return pageTexts.join("\n\n");
  }

  async function extractDocxText(arrayBuffer) {
    const lib = globalThis.mammoth;
    if (!lib || typeof lib.extractRawText !== "function") {
      throw createError("RESUME_PARSE_FAILED");
    }

    const result = await lib.extractRawText({ arrayBuffer });
    return (result && result.value) || "";
  }

  function parseSectionHeading(line) {
    const trimmed = line.trim();
    const colonMatch = trimmed.match(/^(.{2,14}?)[：:]\s*(.*)$/);
    const candidate = (colonMatch ? colonMatch[1] : trimmed)
      .replace(/^[\s\-–—*•·●○◆◇■□▪▫【\[（(]+/, "")
      .replace(/^[\d一二三四五六七八九十]+[、.．)）\-\s]*/, "")
      .replace(/[\s\-–—*•·●○◆◇■□▪▫】\]）)]+$/, "")
      .trim();

    if (!candidate || candidate.length > 24) return null;

    const key = SECTION_DEFINITIONS.find((section) => section.pattern.test(candidate))?.key;
    if (!key) return null;

    return {
      key,
      rest: colonMatch && colonMatch[2] ? colonMatch[2].trim() : ""
    };
  }

  function isLikelyName(line) {
    const value = line.trim();
    if (!value || value.length > 20) return false;
    if (/[0-9@:：|｜,，;；()（）]/.test(value)) return false;
    if (PERSONAL_HEADER_RE.test(value)) return false;
    if (parseSectionHeading(value)) return false;
    if (/(?:大学|学院|学校|公司|集团|科技|有限|简历)$/.test(value)) return false;
    if (/^[\u4e00-\u9fa5]{2,4}$/.test(value)) return true;
    return /^[A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+){1,2}$/.test(value);
  }

  function stripInlineName(line) {
    const match = line.match(
      /^([\u4e00-\u9fa5]{2,4}|[A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+){1,2})[ \t]*(?:[|｜·•]|\t| {2,}|[-–—])[ \t]*(.+)$/
    );
    if (!match) return line;

    const candidate = match[1];
    if (parseSectionHeading(candidate)) return line;
    if (/^(?:求职意向|求职目标|应聘岗位|目标岗位|项目名称|公司名称|岗位名称)$/.test(candidate)) return line;
    if (/(?:大学|学院|学校|公司|集团|科技|有限|简历|专业)$/.test(candidate)) return line;
    return match[2].trim();
  }

  function redactLeadingName(text) {
    const lines = text.split("\n");
    let inspected = 0;

    for (let index = 0; index < lines.length && inspected < 6; index++) {
      const line = lines[index].trim();
      if (!line) continue;

      inspected++;
      if (PERSONAL_HEADER_RE.test(line)) continue;
      if (parseSectionHeading(line)) break;
      if (isLikelyName(line)) {
        lines[index] = "";
        break;
      }

      const withoutName = stripInlineName(line);
      if (withoutName !== line) {
        lines[index] = withoutName;
        break;
      }

      break;
    }

    return lines.join("\n");
  }

  function redactSensitiveInfo(text) {
    const redacted = normalizeText(text)
      .replace(PERSONAL_FIELD_LINE_RE, "")
      .replace(NAME_LABEL_RE, "")
      .replace(WECHAT_RE, "")
      .replace(QQ_RE, "")
      .replace(EMAIL_RE, "")
      .replace(ID_CARD_RE, "")
      .replace(MOBILE_RE, "")
      .replace(LANDLINE_RE, "")
      .split("\n")
      .map((line) =>
        line
          .replace(/[ \t]{2,}/g, " ")
          .replace(/^[ \t|｜,，;；]+|[ \t|｜,，;；]+$/g, "")
      )
      .join("\n");

    return normalizeText(redactLeadingName(redacted));
  }

  function makeEntry(lines) {
    const first = lines[0] || "";
    const match = first.match(DATE_RANGE_RE);
    const period = match ? match[0].trim() : "";
    const title = (match ? first.replace(match[0], "") : first)
      .replace(/^[\s\-–—:：|]+/, "")
      .replace(/[|｜]\s*$/, "")
      .trim();
    const details = lines.slice(1).join("\n").trim();

    return { period, title, details };
  }

  function buildEntries(lines) {
    const groups = [];
    let current = [];
    const hasDateEntries = lines.some((line) => DATE_RANGE_RE.test(line));

    function flush() {
      if (current.some((line) => line.trim())) groups.push(current);
      current = [];
    }

    for (const line of lines) {
      if (!line.trim()) {
        if (!hasDateEntries) flush();
        continue;
      }
      if (hasDateEntries && DATE_RANGE_RE.test(line) && current.length > 0) flush();
      current.push(line.trim());
    }
    flush();

    if (groups.length === 0) return [];

    if (groups.length === 1 && groups[0].length > 3 && !groups[0].some((line) => DATE_RANGE_RE.test(line))) {
      return groups[0].map((line) => makeEntry([line]));
    }

    return groups.map(makeEntry);
  }

  function buildSkills(lines) {
    const values = lines
      .join("\n")
      .split(/[\n,，、;；|｜]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    return Array.from(new Set(values)).slice(0, 200);
  }

  function structureResume(text) {
    const buckets = {
      education: [],
      work: [],
      projects: [],
      skills: [],
      other: []
    };
    let currentKey = "other";
    let hasStructuredSections = false;

    const lines = redactSensitiveInfo(text).split("\n").map((line) => line.trim());

    for (const line of lines) {
      if (!line) {
        buckets[currentKey].push("");
        continue;
      }

      const heading = parseSectionHeading(line);
      if (heading) {
        currentKey = heading.key;
        if (heading.key !== "other") hasStructuredSections = true;
        if (heading.rest) buckets[currentKey].push(heading.rest);
        continue;
      }

      buckets[currentKey].push(line);
    }

    const education = buildEntries(buckets.education);
    const work = buildEntries(buckets.work);
    const projects = buildEntries(buckets.projects);
    const skills = buildSkills(buckets.skills);
    const other = buildEntries(buckets.other);

    return {
      education,
      work,
      projects,
      skills,
      other,
      hasStructuredSections,
      counts: {
        education: education.length,
        work: work.length,
        projects: projects.length,
        skills: skills.length,
        other: other.length
      }
    };
  }

  async function parseResumeFile(file) {
    if (!file || typeof file.arrayBuffer !== "function") {
      throw createError("RESUME_PARSE_FAILED");
    }

    const extension = getExtension(file.name);
    if (!extension) throw createError("UNSUPPORTED_FILE");
    if (typeof file.size === "number" && file.size > MAX_FILE_SIZE) {
      throw createError("RESUME_FILE_TOO_LARGE");
    }

    let arrayBuffer;
    try {
      arrayBuffer = await file.arrayBuffer();
    } catch (error) {
      throw createError("RESUME_PARSE_FAILED");
    }

    let text;
    try {
      text = extension === ".pdf"
        ? await extractPdfText(arrayBuffer)
        : await extractDocxText(arrayBuffer);
    } catch (error) {
      if (error && error.code) throw error;
      throw createError("RESUME_PARSE_FAILED");
    }

    const normalized = normalizeText(text);
    if (!normalized || normalized.length < 20) {
      throw createError("RESUME_NO_TEXT");
    }

    const redacted = redactSensitiveInfo(normalized);
    if (!redacted || redacted.length < 20) {
      throw createError("RESUME_NO_TEXT");
    }
    const clippedText = redacted.slice(0, MAX_TEXT_LENGTH);
    const structured = structureResume(clippedText);

    return {
      version: 1,
      fileName: file.name,
      fileType: extension === ".pdf" ? "pdf" : "docx",
      fileSize: typeof file.size === "number" ? file.size : 0,
      uploadedAt: new Date().toISOString(),
      textLength: clippedText.length,
      textTruncated: redacted.length > MAX_TEXT_LENGTH,
      rawText: clippedText,
      structured
    };
  }

  globalThis.JH = globalThis.JH || {};
  globalThis.JH.resumeParser = {
    MAX_FILE_SIZE,
    MAX_TEXT_LENGTH,
    SUPPORTED_EXTENSIONS,
    normalizeText,
    redactSensitiveInfo,
    structureResume,
    parseResumeFile
  };
})();
