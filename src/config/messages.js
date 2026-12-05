(() => {
  const MESSAGES = Object.freeze({
    GET_COMPANY: "JH_GET_COMPANY",
    GET_JOB_CONTEXT: "JH_GET_JOB_CONTEXT",
    OPEN_QCC: "JH_OPEN_QCC",
    GENERATE_GREETING: "JH_GENERATE_GREETING",
    GET_LLM_STATUS: "JH_GET_LLM_STATUS",
    CLOSE_PANEL: "JH_CLOSE_PANEL",
    PIN_PANEL: "JH_PIN_PANEL",
    UNPIN_PANEL: "JH_UNPIN_PANEL"
  });

  const ERROR_CODES = Object.freeze({
    UNSUPPORTED_PAGE: "UNSUPPORTED_PAGE",
    COMPANY_NOT_FOUND: "COMPANY_NOT_FOUND",
    JOB_TITLE_NOT_FOUND: "JOB_TITLE_NOT_FOUND",
    JD_NOT_FOUND: "JD_NOT_FOUND",
    RESUME_MISSING: "RESUME_MISSING",
    RESUME_PARSE_FAILED: "RESUME_PARSE_FAILED",
    RESUME_FILE_TOO_LARGE: "RESUME_FILE_TOO_LARGE",
    RESUME_NO_TEXT: "RESUME_NO_TEXT",
    RESUME_SAVE_FAILED: "RESUME_SAVE_FAILED",
    RESUME_LOAD_FAILED: "RESUME_LOAD_FAILED",
    UNSUPPORTED_FILE: "UNSUPPORTED_FILE",
    LLM_NOT_CONFIGURED: "LLM_NOT_CONFIGURED",
    LLM_AUTH_FAILED: "LLM_AUTH_FAILED",
    LLM_REQUEST_FAILED: "LLM_REQUEST_FAILED",
    QCC_OPEN_FAILED: "QCC_OPEN_FAILED"
  });

  const ERROR_MESSAGES = Object.freeze({
    [ERROR_CODES.UNSUPPORTED_PAGE]: "当前页面不支持，请在 BOSS 直聘或猎聘岗位详情页使用",
    [ERROR_CODES.COMPANY_NOT_FOUND]: "未识别到公司名称，请确认当前为岗位详情页",
    [ERROR_CODES.JOB_TITLE_NOT_FOUND]: "未识别到岗位名称，请刷新页面后重试",
    [ERROR_CODES.JD_NOT_FOUND]: "未识别到岗位描述，请展开 JD 后重试",
    [ERROR_CODES.RESUME_MISSING]: "请先上传简历",
    [ERROR_CODES.RESUME_PARSE_FAILED]: "简历解析失败，请检查文件后重试",
    [ERROR_CODES.RESUME_FILE_TOO_LARGE]: "简历文件不能超过 10MB",
    [ERROR_CODES.RESUME_NO_TEXT]: "未从简历中提取到文本，扫描版 PDF 暂不支持",
    [ERROR_CODES.RESUME_SAVE_FAILED]: "简历保存失败，请重试",
    [ERROR_CODES.RESUME_LOAD_FAILED]: "读取本地简历失败，请重新上传",
    [ERROR_CODES.UNSUPPORTED_FILE]: "仅支持 PDF、DOCX 格式",
    [ERROR_CODES.LLM_NOT_CONFIGURED]: "模型服务未配置，请检查扩展配置",
    [ERROR_CODES.LLM_AUTH_FAILED]: "模型密钥无效或权限不足，请检查扩展配置",
    [ERROR_CODES.LLM_REQUEST_FAILED]: "生成失败，请稍后重试",
    [ERROR_CODES.QCC_OPEN_FAILED]: "打开企查查失败，请稍后重试"
  });

  function ok(data) {
    return { ok: true, data };
  }

  function fail(code, message) {
    return {
      ok: false,
      error: {
        code,
        message: message || ERROR_MESSAGES[code] || "操作失败，请稍后重试"
      }
    };
  }

  globalThis.JH = globalThis.JH || {};
  Object.assign(globalThis.JH, {
    MESSAGES,
    ERROR_CODES,
    ERROR_MESSAGES,
    ok,
    fail
  });
})();
