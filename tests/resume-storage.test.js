const test = require("node:test");
const assert = require("node:assert/strict");
const { createDom, loadScripts, installChrome } = require("./helpers/harness");

const RESUME_TEXT = [
  "张三",
  "教育经历",
  "2019.09-2023.06 示例大学 计算机科学与技术",
  "工作经历",
  "2023.07-至今 示例网络科技有限公司 前端开发工程师",
  "负责招聘平台前端开发与组件库维护",
  "项目经历",
  "2023.08-2024.01 招聘平台重构项目",
  "使用 TypeScript 与 React 重构核心页面",
  "专业技能",
  "JavaScript、React、TypeScript"
].join("\n");

const PII_RESUME_TEXT = [
  "李四",
  "电话：138 0013 8000",
  "邮箱：lisi@example.com",
  "微信：lisi_wx",
  "QQ：123456789",
  "身份证号：110101199001011234",
  "现居地：北京市朝阳区示例路 1 号",
  "教育经历",
  "2019.09-2023.06 示例大学 计算机科学与技术",
  "工作经历",
  "2023.07-至今 示例网络科技有限公司 前端开发工程师",
  "负责招聘平台前端开发与组件库维护",
  "专业技能",
  "JavaScript、React、TypeScript"
].join("\n");

const PII_PATTERN =
  /李四|138\s?0013\s?8000|lisi@example\.com|lisi_wx|123456789|110101199001011234|北京市朝阳区/;

function setupResume(options = {}) {
  const dom = createDom({ url: "https://extension.invalid/popup.html" });
  const chrome = options.withChrome === false ? null : installChrome(dom.window, options.chrome);
  loadScripts(dom.window, ["messages", "storage", "resumeParser"]);
  return { dom, chrome };
}

function makeFile(name, content, overrides = {}) {
  return {
    name,
    size: content.length,
    arrayBuffer: async () => new TextEncoder().encode(content).buffer,
    ...overrides
  };
}

test("简历解析：文本归一化与中文分段结构化", () => {
  const { dom } = setupResume();
  const { JH } = dom.window;

  const profile = JH.resumeParser.structureResume(RESUME_TEXT);

  assert.equal(profile.hasStructuredSections, true);
  assert.equal(profile.counts.education, 1);
  assert.equal(profile.counts.work, 1);
  assert.equal(profile.counts.projects, 1);
  assert.equal(profile.counts.skills, 3);
  assert.equal(profile.work[0].period, "2023.07-至今");
  assert.match(profile.work[0].title, /前端开发工程师/);
  assert.match(profile.work[0].details, /组件库维护/);
  assert.deepEqual([...profile.skills], ["JavaScript", "React", "TypeScript"]);

  assert.equal(JH.resumeParser.normalizeText("  a\r\n\r\n\r\n b  "), "a\n\n b");
});

test("简历解析：无分段标题时保留原文兜底", () => {
  const { dom } = setupResume();
  const { JH } = dom.window;

  const profile = JH.resumeParser.structureResume("一段没有章节标题的简历文本，包含足够长度的个人介绍内容。");

  assert.equal(profile.hasStructuredSections, false);
  assert.equal(profile.counts.other, 1);
  assert.match(profile.other[0].title, /个人介绍/);
});

test("简历解析：解析前移除姓名、电话、邮箱、微信、QQ、身份证与住址", () => {
  const { dom } = setupResume();
  const parser = dom.window.JH.resumeParser;

  const redacted = parser.redactSensitiveInfo(PII_RESUME_TEXT);
  const structured = parser.structureResume(PII_RESUME_TEXT);

  assert.doesNotMatch(redacted, PII_PATTERN);
  assert.doesNotMatch(JSON.stringify(structured), PII_PATTERN);
  assert.match(redacted, /示例大学/);
  assert.match(redacted, /前端开发工程师/);
  assert.match(redacted, /组件库维护/);

  const inline = parser.redactSensitiveInfo(
    "王五 | 前端开发工程师\n教育经历\n2019.09-2023.06 示例大学 计算机科学与技术"
  );
  assert.doesNotMatch(inline, /王五/);
  assert.match(inline, /前端开发工程师/);
  assert.match(inline, /示例大学/);

  const labeled = parser.redactSensitiveInfo(
    "Name: John Smith\nProject Name: Atlas\n工作经历\n2022.07-至今 示例公司 后端开发"
  );
  assert.doesNotMatch(labeled, /John Smith/);
  assert.match(labeled, /Project Name: Atlas/);
  assert.match(labeled, /后端开发/);
});

test("简历解析：上传结果的原文与结构化经历均不含隐私字段", async () => {
  const { dom } = setupResume();
  dom.window.mammoth = {
    extractRawText: async () => ({ value: PII_RESUME_TEXT })
  };

  const profile = await dom.window.JH.resumeParser.parseResumeFile(
    makeFile("隐私简历.docx", "ignored")
  );

  assert.doesNotMatch(profile.rawText, PII_PATTERN);
  assert.doesNotMatch(JSON.stringify(profile.structured), PII_PATTERN);
  assert.match(profile.rawText, /示例大学/);
  assert.equal(profile.structured.counts.work, 1);
  assert.equal(profile.structured.counts.skills, 3);
});

test("简历解析：DOCX 文本解析并生成结构化结果", async () => {
  const { dom } = setupResume();
  dom.window.mammoth = {
    extractRawText: async () => ({ value: RESUME_TEXT })
  };

  const profile = await dom.window.JH.resumeParser.parseResumeFile(
    makeFile("我的简历.DOCX", "ignored")
  );

  assert.equal(profile.version, 1);
  assert.equal(profile.fileName, "我的简历.DOCX");
  assert.equal(profile.fileType, "docx");
  assert.equal(profile.structured.counts.work, 1);
  assert.equal(profile.uploadedAt.length > 0, true);
});

test("简历解析：PDF 文本解析（含文本层）", async () => {
  const { dom } = setupResume();
  dom.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({
            items: RESUME_TEXT.split("\n").map((line, index) => ({
              str: line,
              hasEOL: true,
              transform: [1, 0, 0, 1, 0, 100 - index * 12]
            }))
          }),
          cleanup() {}
        }),
        destroy: async () => {}
      })
    })
  };

  const profile = await dom.window.JH.resumeParser.parseResumeFile(
    makeFile("resume.pdf", "ignored")
  );

  assert.equal(profile.fileType, "pdf");
  assert.equal(profile.structured.counts.education, 1);
  assert.equal(profile.structured.counts.skills, 3);
});

test("简历解析：不支持格式、超大文件、无可读文本分别返回明确错误码", async () => {
  const { dom } = setupResume();
  const parser = dom.window.JH.resumeParser;

  await assert.rejects(
    parser.parseResumeFile(makeFile("resume.txt", "hello")),
    (error) => error.code === "UNSUPPORTED_FILE"
  );

  await assert.rejects(
    parser.parseResumeFile(
      makeFile("resume.pdf", "x", { size: parser.MAX_FILE_SIZE + 1 })
    ),
    (error) => error.code === "RESUME_FILE_TOO_LARGE"
  );

  dom.window.mammoth = { extractRawText: async () => ({ value: "太短" }) };
  await assert.rejects(
    parser.parseResumeFile(makeFile("resume.docx", "x")),
    (error) => error.code === "RESUME_NO_TEXT"
  );
});

test("简历解析：解析库缺失或文件读取失败返回解析失败", async () => {
  const { dom } = setupResume();
  const parser = dom.window.JH.resumeParser;

  await assert.rejects(
    parser.parseResumeFile(makeFile("resume.docx", "x")),
    (error) => error.code === "RESUME_PARSE_FAILED"
  );

  await assert.rejects(
    parser.parseResumeFile({
      name: "resume.docx",
      size: 10,
      arrayBuffer: async () => {
        throw new Error("read failed");
      }
    }),
    (error) => error.code === "RESUME_PARSE_FAILED"
  );
});

test("本地存储：保存、读取、清除简历", async () => {
  const { dom, chrome } = setupResume();
  const storage = dom.window.JH.storage;
  const profile = { fileName: "resume.pdf", structured: { work: [] } };

  await storage.saveResumeProfile(profile);
  assert.deepEqual(await storage.getResumeProfile(), profile);
  assert.deepEqual(chrome.store.jh_resumeProfile, profile);

  await storage.clearResumeProfile();
  assert.equal(await storage.getResumeProfile(), null);
});

test("本地存储：存储异常返回可识别错误码", async () => {
  const { dom } = setupResume({ chrome: { storageFailure: true } });
  const storage = dom.window.JH.storage;

  await assert.rejects(
    storage.getResumeProfile(),
    (error) => error.code === "RESUME_LOAD_FAILED"
  );
  await assert.rejects(
    storage.saveResumeProfile({ structured: {} }),
    (error) => error.code === "RESUME_SAVE_FAILED"
  );
});

test("本地存储：chrome.storage 不可用时拒绝操作", async () => {
  const { dom } = setupResume({ withChrome: false });

  await assert.rejects(
    dom.window.JH.storage.getResumeProfile(),
    /chrome\.storage\.local is unavailable/
  );
});
