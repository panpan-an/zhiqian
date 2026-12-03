const SUPPORTED_EXTENSIONS = [".pdf", ".docx"];

const queryCompanyBtn = document.getElementById("jh-query-company");
const companyStatus = document.getElementById("jh-company-status");
const uploadResumeBtn = document.getElementById("jh-upload-resume");
const resumeInput = document.getElementById("jh-resume-input");
const resumeStatus = document.getElementById("jh-resume-status");
const generateBtn = document.getElementById("jh-generate");
const greetStatus = document.getElementById("jh-greet-status");
const copyBtn = document.getElementById("jh-copy");
const resultText = document.getElementById("jh-result-text");
const closePanelBtn = document.getElementById("jh-close-panel");

let selectedResumeFile = null;

if (window.self !== window.top) {
  document.body.classList.add("jh-embedded");
  closePanelBtn.hidden = false;
  closePanelBtn.addEventListener("click", () => {
    window.parent.postMessage({ type: "JH_CLOSE_PANEL" }, "*");
  });
}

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
  selectedResumeFile = null;
  resumeInput.value = "";
  setStatus(resumeStatus, message, type);
}

function isMissingReceiverError(error) {
  return /Receiving end does not exist|Could not establish connection/i.test(
    (error && error.message) || ""
  );
}

async function queryActiveCompany() {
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
  resumeInput.click();
});

resumeInput.addEventListener("change", () => {
  const file = resumeInput.files && resumeInput.files[0];
  if (!file) return;

  if (!isSupportedResume(file.name)) {
    resetResumeSelection("仅支持 PDF、DOCX 格式", "error");
    return;
  }

  selectedResumeFile = file;
  setStatus(resumeStatus, `已选择：${file.name}（解析功能将在第三阶段接入）`, "success");
});

generateBtn.addEventListener("click", () => {
  if (!selectedResumeFile) {
    setStatus(greetStatus, "请先上传简历", "error");
    return;
  }

  setStatus(greetStatus, "打招呼语生成将在第四阶段接入。");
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
