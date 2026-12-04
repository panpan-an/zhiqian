const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { ROOT, readProjectFile } = require("./helpers/harness");

const manifest = JSON.parse(readProjectFile("manifest.json"));

function exists(relativePath) {
  return fs.existsSync(path.join(ROOT, relativePath));
}

function walkJavaScript(directory) {
  const results = [];
  const entries = fs.readdirSync(path.join(ROOT, directory), { withFileTypes: true });

  for (const entry of entries) {
    const relativePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "vendor") continue;
      results.push(...walkJavaScript(relativePath));
    } else if (entry.name.endsWith(".js")) {
      results.push(relativePath);
    }
  }

  return results;
}

test("Manifest：MV3、Popup 与 Service Worker 配置完整", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.action.default_popup, "src/popup/popup.html");
  assert.equal(manifest.background.service_worker, "src/background/service-worker.js");
  assert.deepEqual(
    [...manifest.permissions].sort(),
    ["activeTab", "storage"]
  );
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts.length, 1);
  assert.deepEqual(
    [...manifest.content_scripts[0].matches].sort(),
    ["https://*.liepin.com/*", "https://*.zhipin.com/*"]
  );
  assert.match(manifest.description, /求职|企业|打招呼/);
});

test("Manifest：可选权限仅包含模型接口所需范围", () => {
  assert.deepEqual(manifest.optional_host_permissions, [
    "https://*/*",
    "http://localhost/*",
    "http://127.0.0.1/*"
  ]);
});

test("Manifest：所有引用文件均存在", () => {
  const referenced = [
    manifest.action.default_popup,
    manifest.background.service_worker,
    ...manifest.content_scripts[0].js,
    ...manifest.content_scripts[0].css,
    ...manifest.web_accessible_resources[0].resources
  ];

  for (const relativePath of referenced) {
    assert.equal(exists(relativePath), true, `缺少文件：${relativePath}`);
  }
});

test("安全：业务代码不含 eval、new Function 与硬编码密钥", () => {
  const files = walkJavaScript("src");

  for (const relativePath of files) {
    if (relativePath.endsWith("local.generated.js")) continue;
    const source = readProjectFile(relativePath);
    assert.doesNotMatch(source, /\beval\s*\(/, `${relativePath} 使用了 eval`);
    assert.doesNotMatch(source, /new\s+Function\s*\(/, `${relativePath} 使用了 new Function`);
    assert.doesNotMatch(source, /sk-[A-Za-z0-9]{16,}/, `${relativePath} 疑似包含 API Key`);
    assert.doesNotMatch(source, /api[_-]?key\s*[:=]\s*["'][^"']{16,}["']/i, `${relativePath} 疑似硬编码密钥`);
  }
});

test("隐私：本地配置文件与依赖目录均被忽略", () => {
  const gitignore = readProjectFile(".gitignore");
  assert.match(gitignore, /^\.env$/m);
  assert.match(gitignore, /local\.generated\.js/);
  assert.match(gitignore, /node_modules/);

  const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" });
  assert.doesNotMatch(tracked, /(^|\n)\.env(\n|$)/);
  assert.doesNotMatch(tracked, /local\.generated\.js/);
});

test("隐私：弹窗说明本地存储与外发范围", () => {
  const popupHtml = readProjectFile("src/popup/popup.html");
  assert.match(popupHtml, /简历仅保存在本地/);
  assert.match(popupHtml, /仅发送岗位信息与个人经历/);
});

test("内容脚本加载顺序满足依赖关系", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.deepEqual(scripts, [
    "src/config/messages.js",
    "src/config/sites.js",
    "src/core/company-extractor.js",
    "src/core/job-extractor.js",
    "src/content/content.js",
    "src/content/floating-panel.js"
  ]);
});
