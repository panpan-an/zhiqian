(() => {
  const RESUME_STORAGE_KEY = "jh_resumeProfile";

  function assertStorage() {
    if (!globalThis.chrome || !chrome.storage || !chrome.storage.local) {
      throw new Error("chrome.storage.local is unavailable");
    }
  }

  async function getResumeProfile() {
    assertStorage();
    try {
      const result = await chrome.storage.local.get(RESUME_STORAGE_KEY);
      return result[RESUME_STORAGE_KEY] || null;
    } catch (error) {
      throw createStorageError(JH.ERROR_CODES.RESUME_LOAD_FAILED);
    }
  }

  async function saveResumeProfile(profile) {
    assertStorage();
    if (!profile || typeof profile !== "object") {
      throw createStorageError(JH.ERROR_CODES.RESUME_SAVE_FAILED);
    }

    try {
      await chrome.storage.local.set({ [RESUME_STORAGE_KEY]: profile });
      return profile;
    } catch (error) {
      throw createStorageError(JH.ERROR_CODES.RESUME_SAVE_FAILED);
    }
  }

  async function clearResumeProfile() {
    assertStorage();
    try {
      await chrome.storage.local.remove(RESUME_STORAGE_KEY);
    } catch (error) {
      throw createStorageError(JH.ERROR_CODES.RESUME_SAVE_FAILED);
    }
  }

  function createStorageError(code) {
    const error = new Error(JH.ERROR_MESSAGES[code]);
    error.code = code;
    return error;
  }

  globalThis.JH = globalThis.JH || {};
  globalThis.JH.storage = {
    RESUME_STORAGE_KEY,
    getResumeProfile,
    saveResumeProfile,
    clearResumeProfile
  };
})();
