const SUPPORTED_EXTENSIONS = [".pdf", ".docx"];

const queryCompanyBtn = document.getElementById("jh-query-company");
const companyStatus = document.getElementById("jh-company-status");
const uploadResumeBtn = document.getElementById("jh-upload-resume");
const resumeInput = document.getElementById("jh-resume-input");
const resumeStatus = document.getElementById("jh-resume-status");
const resumeSummary = document.getElementById("jh-resume-summary");
const generateBtn = document.getElementById("jh-generate");
const greetStatus = document.getElementById("jh-greet-status");
const copyBtn = document.getElementById("jh-copy");
const resultText = document.getElementById("jh-result-text");
const editTip = document.getElementById("jh-edit-tip");
const closePanelBtn = document.getElementById("jh-close-panel");

let hasStoredResume = false;
let storedProfile = null;
let hasGreeting = false;
let resumeLoading = true;
let llmStatus = null;
let llmPermissionGranted = false;

function postToPanel(type) {
  if (window.self === window.top) return;
  window.parent.postMessage({ type }, "*");
}

if (window.self !== window.top) {
  document.body.classList.add("jh-embedded");
  closePanelBtn.hidden = false;
  closePanelBtn.addEventListener("click", () => {
    postToPanel(JH.MESSAGES.CLOSE_PANEL);
  });
}

uploadResumeBtn.disabled = true;

function setStatus(element, message, type = "") {
  element.textContent = message;
  element.classList.toggle("is-error", type === "error");
  element.classList.toggle("is-success", type === "success");
}

function isSupportedResume(fileName) {
  const lowerName = fileName.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((extension) => lowerName.endsWith(extension));
}

function resetResumeSelection(message, type) {
  resumeInput.value = "";
  setStatus(resumeStatus, hasStoredResume ? `${message}；原简历仍保留` : message, type);
}

function getResumeErrorMessage(error) {
  const code = error && error.code;
  return (code && JH.ERROR_MESSAGES[code]) || (error && error.message) || "简历处理失败，请重试";
}

function renderResumeSummary(profile) {
  const structured = profile && profile.structured;
  if (!structured) {
    resumeSummary.replaceChildren();
    resumeSummary.hidden = true;
    return;
  }

  const counts = structured.counts || {
    education: (structured.education || []).length,
    work: (structured.work || []).length,
    projects: (structured.projects || []).length,
    skills: (structured.skills || []).length
  };

  const entries = [
    ["教育", counts.education],
    ["工作", counts.work],
    ["项目", counts.projects],
    ["技能", counts.skills]
  ].filter(([, count]) => count > 0);

  if (entries.length === 0) {
    resumeSummary.replaceChildren();
    resumeSummary.hidden = true;
    return;
  }

  const chips = entries.map(([label, count]) => {
    const chip = document.createElement("span");
    chip.className = "jh-resume-chip";
    chip.textContent = `${label} ${count}`;
    return chip;
  });

  resumeSummary.replaceChildren(...chips);
  resumeSummary.hidden = false;
}

function updateResumeStatus(profile) {
  storedProfile = profile || null;

  if (!profile) {
    hasStoredResume = false;
    setStatus(resumeStatus, "未上传简历");
    resumeStatus.removeAttribute("title");
    resumeSummary.replaceChildren();
    resumeSummary.hidden = true;
    uploadResumeBtn.textContent = "上传简历";
    return;
  }

  hasStoredResume = true;
  const uploadedAt = new Date(profile.uploadedAt);
  const dateText = Number.isNaN(uploadedAt.getTime())
    ? ""
    : ` · ${uploadedAt.toLocaleDateString("zh-CN")}`;
  setStatus(resumeStatus, `已保存：${profile.fileName}${dateText}`, "success");
  resumeStatus.title = profile.fileName;
  uploadResumeBtn.textContent = "重新上传";
}

async function loadStoredResume() {
  try {
    const profile = await JH.storage.getResumeProfile();
    updateResumeStatus(profile);
    renderResumeSummary(profile);
  } catch (error) {
    hasStoredResume = false;
    storedProfile = null;
    setStatus(resumeStatus, getResumeErrorMessage(error), "error");
    resumeSummary.replaceChildren();
    resumeSummary.hidden = true;
  } finally {
    resumeLoading = false;
    uploadResumeBtn.disabled = false;
  }
}

function isMissingReceiverError(error) {
  return /Receiving end does not exist|Could not establish connection/i.test(
    (error && error.message) || ""
  );
}

function createUiError(code, message) {
  const error = new Error(message || JH.ERROR_MESSAGES[code] || "操作失败，请稍后重试");
  error.code = code;
  return error;
}

async function readJobContext() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeTab = tabs[0];

  if (!activeTab || !activeTab.id) {
    throw createUiError(JH.ERROR_CODES.UNSUPPORTED_PAGE);
  }

  let response;
  try {
    response = await chrome.tabs.sendMessage(activeTab.id, {
      type: JH.MESSAGES.GET_JOB_CONTEXT
    });
  } catch (error) {
    throw createUiError(
      JH.ERROR_CODES.UNSUPPORTED_PAGE,
      isMissingReceiverError(error)
        ? JH.ERROR_MESSAGES[JH.ERROR_CODES.UNSUPPORTED_PAGE]
        : "读取岗位信息失败，请刷新页面后重试"
    );
  }

  if (!response || !response.ok) {
    const responseError = response && response.error;
    throw createUiError(
      (responseError && responseError.code) || JH.ERROR_CODES.JD_NOT_FOUND,
      responseError && responseError.message
    );
  }

  return response.data;
}

async function refreshLlmState() {
  try {
    const status = await chrome.runtime.sendMessage({ type: JH.MESSAGES.GET_LLM_STATUS });
    llmStatus = status && status.ok ? status.data : null;
  } catch (error) {
    llmStatus = null;
  }

  if (!llmStatus || !llmStatus.configured || !llmStatus.origin) {
    llmPermissionGranted = false;
    return;
  }

  try {
    llmPermissionGranted = await chrome.permissions.contains({
      origins: [`${llmStatus.origin}/*`]
    });
  } catch (error) {
    llmPermissionGranted = false;
  }
}

function renderGreeting(greeting) {
  resultText.textContent = greeting;
  resultText.classList.remove("is-placeholder");
  resultText.setAttribute("contenteditable", "plaintext-only");
  resultText.setAttribute("spellcheck", "false");
  resultText.setAttribute("role", "textbox");
  resultText.setAttribute("aria-label", "打招呼语，可直接点击编辑");
  editTip.hidden = false;
  copyBtn.disabled = false;
  hasGreeting = true;
}

resultText.addEventListener("input", () => {
  if (!hasGreeting) return;
  copyBtn.disabled = resultText.textContent.trim() === "";
});

async function queryActiveCompany() {
  if (queryCompanyBtn.disabled) return;

  queryCompanyBtn.disabled = true;
  queryCompanyBtn.textContent = "查询中...";
  setStatus(companyStatus, "正在读取公司名称...");

  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];

    if (!activeTab || !activeTab.id) {
      setStatus(companyStatus, JH.ERROR_MESSAGES[JH.ERROR_CODES.UNSUPPORTED_PAGE], "error");
      return;
    }

    let response;
    try {
      response = await chrome.tabs.sendMessage(activeTab.id, {
        type: JH.MESSAGES.GET_COMPANY
      });
    } catch (error) {
      setStatus(
        companyStatus,
        isMissingReceiverError(error)
          ? JH.ERROR_MESSAGES[JH.ERROR_CODES.UNSUPPORTED_PAGE]
          : "读取公司名称失败，请刷新页面后重试",
        "error"
      );
      return;
    }

    if (!response || !response.ok) {
      const message = response && response.error && response.error.message;
      setStatus(
        companyStatus,
        message || JH.ERROR_MESSAGES[JH.ERROR_CODES.COMPANY_NOT_FOUND],
        "error"
      );
      return;
    }

    const companyName = response.data.companyName;
    setStatus(companyStatus, `已识别：${companyName}，正在打开企查查...`, "success");

    const openResult = await chrome.runtime.sendMessage({
      type: JH.MESSAGES.OPEN_QCC,
      payload: { companyName }
    });

    if (!openResult || !openResult.ok) {
      const message = openResult && openResult.error && openResult.error.message;
      setStatus(
        companyStatus,
        message || JH.ERROR_MESSAGES[JH.ERROR_CODES.QCC_OPEN_FAILED],
        "error"
      );
      return;
    }

    setStatus(companyStatus, `已打开企查查搜索结果：${companyName}`, "success");
  } catch (error) {
    setStatus(companyStatus, "企业查询失败，请稍后重试", "error");
  } finally {
    queryCompanyBtn.disabled = false;
    queryCompanyBtn.textContent = "查企业";
  }
}

queryCompanyBtn.addEventListener("click", queryActiveCompany);

uploadResumeBtn.addEventListener("click", () => {
  if (uploadResumeBtn.disabled) return;
  postToPanel(JH.MESSAGES.PIN_PANEL);
  resumeInput.click();
});

resumeInput.addEventListener("cancel", () => {
  postToPanel(JH.MESSAGES.UNPIN_PANEL);
});

resumeInput.addEventListener("change", async () => {
  const file = resumeInput.files && resumeInput.files[0];
  if (!file) return;

  postToPanel(JH.MESSAGES.PIN_PANEL);

  if (!JH.resumeParser || !JH.storage) {
    resetResumeSelection("简历解析组件加载失败，请重新打开插件", "error");
    return;
  }

  if (!isSupportedResume(file.name)) {
    resetResumeSelection(JH.ERROR_MESSAGES[JH.ERROR_CODES.UNSUPPORTED_FILE], "error");
    return;
  }

  if (file.size > JH.resumeParser.MAX_FILE_SIZE) {
    resetResumeSelection(JH.ERROR_MESSAGES[JH.ERROR_CODES.RESUME_FILE_TOO_LARGE], "error");
    return;
  }

  const hadResume = hasStoredResume;
  uploadResumeBtn.disabled = true;
  uploadResumeBtn.textContent = "解析中...";
  setStatus(resumeStatus, "正在解析简历...");

  try {
    const profile = await JH.resumeParser.parseResumeFile(file);
    await JH.storage.saveResumeProfile(profile);
    updateResumeStatus(profile);
    renderResumeSummary(profile);
  } catch (error) {
    const message = getResumeErrorMessage(error);
    setStatus(resumeStatus, hadResume ? `${message}；原简历仍保留` : message, "error");
  } finally {
    uploadResumeBtn.disabled = false;
    uploadResumeBtn.textContent = hasStoredResume ? "重新上传" : "上传简历";
    resumeInput.value = "";
  }
});

generateBtn.addEventListener("click", async () => {
  if (generateBtn.disabled) return;

  if (resumeLoading) {
    setStatus(greetStatus, "正在读取本地简历，请稍候...");
    return;
  }

  if (!hasStoredResume || !storedProfile || !storedProfile.structured) {
    setStatus(greetStatus, JH.ERROR_MESSAGES[JH.ERROR_CODES.RESUME_MISSING], "error");
    return;
  }

  if (!llmStatus) {
    setStatus(greetStatus, "正在检查模型配置，请稍后重试", "error");
    refreshLlmState();
    return;
  }

  if (!llmStatus.configured || !llmStatus.origin) {
    setStatus(greetStatus, JH.ERROR_MESSAGES[JH.ERROR_CODES.LLM_NOT_CONFIGURED], "error");
    return;
  }

  generateBtn.disabled = true;
  generateBtn.textContent = "生成中...";
  copyBtn.disabled = true;
  postToPanel(JH.MESSAGES.PIN_PANEL);
  let generated = false;

  try {
    if (!llmPermissionGranted) {
      setStatus(greetStatus, "正在申请模型接口访问权限...");
      const approved = await chrome.permissions.request({
        origins: [`${llmStatus.origin}/*`]
      });
      if (!approved) {
        throw createUiError(
          JH.ERROR_CODES.LLM_REQUEST_FAILED,
          "未授予模型接口访问权限，无法生成"
        );
      }
      llmPermissionGranted = true;
    }

    setStatus(greetStatus, "正在读取当前岗位信息...");
    const jobContext = await readJobContext();

    setStatus(greetStatus, `已读取「${jobContext.jobTitle}」，正在生成...`);
    const result = await chrome.runtime.sendMessage({
      type: JH.MESSAGES.GENERATE_GREETING,
      payload: {
        jobTitle: jobContext.jobTitle,
        jd: jobContext.jd,
        structured: storedProfile.structured
      }
    });

    if (!result || !result.ok || !result.data || !result.data.greeting) {
      const resultError = result && result.error;
      throw createUiError(
        (resultError && resultError.code) || JH.ERROR_CODES.LLM_REQUEST_FAILED,
        resultError && resultError.message
      );
    }

    renderGreeting(result.data.greeting);
    generated = true;
    setStatus(greetStatus, `已根据「${jobContext.jobTitle}」生成，可复制后发送给 HR。`, "success");
  } catch (error) {
    const code = error && error.code;
    const message =
      (error && error.message) || (code && JH.ERROR_MESSAGES[code]) || "生成失败，请稍后重试";
    setStatus(greetStatus, message, "error");
  } finally {
    generateBtn.disabled = false;
    generateBtn.textContent = "生成打招呼语";
    copyBtn.disabled = !hasGreeting;
    if (generated) postToPanel(JH.MESSAGES.UNPIN_PANEL);
  }
});

copyBtn.addEventListener("click", async () => {
  if (copyBtn.disabled) return;

  try {
    await navigator.clipboard.writeText(resultText.textContent);
    copyBtn.textContent = "已复制";
    setTimeout(() => {
      copyBtn.textContent = "复制";
    }, 1500);
  } catch (error) {
    copyBtn.textContent = "复制失败";
    setTimeout(() => {
      copyBtn.textContent = "复制";
    }, 1500);
  }
});

loadStoredResume();
refreshLlmState();
