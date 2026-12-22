const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");
const REQUIRED_FILES = ["manifest.json", "README.md", "LICENSE", "src/config/local.generated.example.js"];
const SKIP_FILES = new Set(["src/config/local.generated.js"]);
const FORBIDDEN_PATTERNS = [
  /(^|\/)\.env($|\.)/i,
  /(^|\/)local\.generated\.js$/i,
  /\.local\.js$/i,
  /(^|\/)node_modules\//i
];

function toPosix(value) {
  return value.split(path.sep).join("/");
}

function walk(directory, results) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    const relativePath = toPosix(path.relative(ROOT, fullPath));
    if (entry.isDirectory()) {
      walk(fullPath, results);
    } else if (entry.isFile()) {
      results.push(relativePath);
    }
  }
}

function collectFiles() {
  for (const relativePath of REQUIRED_FILES) {
    if (!fs.existsSync(path.join(ROOT, relativePath))) {
      throw new Error(`缺少发布所需文件：${relativePath}`);
    }
  }

  const files = ["manifest.json", "README.md", "LICENSE"];
  const srcFiles = [];
  walk(path.join(ROOT, "src"), srcFiles);

  for (const relativePath of srcFiles) {
    if (SKIP_FILES.has(relativePath)) {
      console.log(`跳过本地配置文件：${relativePath}`);
      continue;
    }
    if (FORBIDDEN_PATTERNS.some((pattern) => pattern.test(relativePath))) {
      throw new Error(`发现不应打包的文件：${relativePath}`);
    }
    files.push(relativePath);
  }

  return files.sort();
}

function readEnvValue(name) {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return "";
  const source = fs.readFileSync(envPath, "utf8");
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    if (line.slice(0, separator).trim() !== name) continue;
    return line.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosTimestamp(date) {
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getSeconds() / 2) & 0x1f) << 0);
  const day =
    (((date.getFullYear() - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    ((date.getDate() & 0x1f) << 0);
  return { time, day };
}

function buildZip(entries) {
  const { time, day } = getDosTimestamp(new Date());
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuffer = Buffer.from(entry.name, "utf8");
    const data = entry.data;
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(time, 10);
    localHeader.writeUInt16LE(day, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuffer.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(time, 12);
    centralHeader.writeUInt16LE(day, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuffer.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuffer, compressed);
    centralParts.push(centralHeader, nameBuffer);
    offset += localHeader.length + nameBuffer.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const endOfCentralDirectory = Buffer.alloc(22);
  endOfCentralDirectory.writeUInt32LE(0x06054b50, 0);
  endOfCentralDirectory.writeUInt16LE(0, 4);
  endOfCentralDirectory.writeUInt16LE(0, 6);
  endOfCentralDirectory.writeUInt16LE(entries.length, 8);
  endOfCentralDirectory.writeUInt16LE(entries.length, 10);
  endOfCentralDirectory.writeUInt32LE(centralDirectory.length, 12);
  endOfCentralDirectory.writeUInt32LE(offset, 16);
  endOfCentralDirectory.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, endOfCentralDirectory]);
}

function readZip(buffer) {
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error("生成的压缩包不是有效的 ZIP 文件");

  const count = buffer.readUInt16LE(eocdOffset + 10);
  const centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  const entries = [];
  let cursor = centralOffset;

  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error("压缩包中央目录损坏");
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    const data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    if (data.length !== uncompressedSize) {
      throw new Error(`压缩包条目大小不一致：${name}`);
    }
    entries.push({ name, data });
    cursor += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

function validateArchive(zipBuffer, prefix) {
  const entries = readZip(zipBuffer);
  const realKey = readEnvValue("JH_LLM_API_KEY") || readEnvValue("DEEPSEEK_API_KEY");

  for (const entry of entries) {
    const relativeName = entry.name.startsWith(prefix) ? entry.name.slice(prefix.length) : entry.name;

    if (FORBIDDEN_PATTERNS.some((pattern) => pattern.test(relativeName))) {
      throw new Error(`校验失败：压缩包内发现禁止包含的文件 ${entry.name}`);
    }
    if (["tests/", "docs/", "node_modules/", "scripts/"].some((dir) => relativeName.startsWith(dir))) {
      throw new Error(`校验失败：压缩包内发现不应对用户发布的目录 ${entry.name}`);
    }

    const isText = /\.(js|json|md|txt|html|css|svg)$/i.test(entry.name) || relativeName === "LICENSE";
    if (!isText) continue;

    const text = entry.data.toString("utf8");
    if (realKey && realKey.length >= 8 && text.includes(realKey)) {
      throw new Error(`校验失败：压缩包内 ${entry.name} 包含本地 .env 中的真实 API Key`);
    }
    if (/sk-[A-Za-z0-9]{16,}/.test(text)) {
      throw new Error(`校验失败：压缩包内 ${entry.name} 疑似包含 API Key`);
    }
    if (/api[_-]?key\s*[:=]\s*["'][^"']{16,}["']/i.test(text)) {
      throw new Error(`校验失败：压缩包内 ${entry.name} 疑似硬编码密钥`);
    }
  }

  if (!entries.some((entry) => entry.name === `${prefix}manifest.json`)) {
    throw new Error("校验失败：压缩包内缺少 manifest.json");
  }
  if (!entries.some((entry) => entry.name === `${prefix}src/config/local.generated.example.js`)) {
    throw new Error("校验失败：压缩包内缺少配置模板");
  }
  if (entries.some((entry) => entry.name.endsWith("/local.generated.js"))) {
    throw new Error("校验失败：压缩包内不应包含 local.generated.js");
  }

  return entries;
}

function main() {
  const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  if (packageJson.version !== manifest.version) {
    throw new Error(
      `版本号不一致：package.json 为 ${packageJson.version}，manifest.json 为 ${manifest.version}`
    );
  }

  const version = packageJson.version;
  const prefix = `zhiqian-v${version}/`;
  const files = collectFiles();
  const entries = files.map((relativePath) => ({
    name: prefix + relativePath,
    data: fs.readFileSync(path.join(ROOT, relativePath))
  }));

  const zipBuffer = buildZip(entries);
  const checkedEntries = validateArchive(zipBuffer, prefix);

  fs.mkdirSync(DIST_DIR, { recursive: true });
  const outputPath = path.join(DIST_DIR, `zhiqian-v${version}.zip`);
  fs.writeFileSync(outputPath, zipBuffer);

  const totalKb = Math.round(zipBuffer.length / 1024);
  console.log(`已生成 ${path.relative(ROOT, outputPath)}（${checkedEntries.length} 个文件，${totalKb} KB）`);
  console.log("校验通过：仅包含运行所需文件，未发现 .env、local.generated.js 或真实 API Key");
}

try {
  main();
} catch (error) {
  console.error(error && error.message ? error.message : error);
  process.exit(1);
}
