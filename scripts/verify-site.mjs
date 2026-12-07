// Standalone stdlib publication boundary verifier for the public static site.
// Zero external dependencies so GitHub Actions in the public *-site repo can run:
//   node scripts/verify-site.mjs --site site
//
// Also exports buildManifest(siteDir) and verifySite(siteDir) for scripts/publish-site.mjs.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SCHEMA = 'transformer-animations-publication-v1';
export const MAX_BYTES = 64 * 1024 * 1024; // 64 MiB cap (site + narrated MP3 tracks)
export const ALLOWED_TOP_DIRS = new Set(['site', 'core', 'scenes', 'data', 'vendor']);
export const REQUIRED_ROOT_FILES = new Set(['.nojekyll', 'index.html']);
const TEXT_EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt']);
const ALLOWED_EXTS = new Set([
  '.html', '.css', '.js', '.mjs', '.json',
  '.woff2', '.png', '.jpg', '.jpeg', '.svg', '.webp', '.txt', '.mp3',
]);

// Local paths and credential patterns that must never appear in a public bundle.
const SECRET_OR_LOCAL_PATH = /(?:(?<![A-Za-z0-9])[A-Za-z]:\\|\/(?:home|Users)\/|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;

function need(ok, message) {
  if (!ok) throw new Error(message);
}

export function assertNoSymlink(targetPath) {
  const abs = path.resolve(targetPath);
  let cur = abs;
  while (true) {
    if (fs.existsSync(cur)) {
      const st = fs.lstatSync(cur);
      need(!st.isSymbolicLink(), `Symlink prohibited: ${cur}`);
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return abs;
}

function isAllowedPayloadPath(relPosix) {
  if (REQUIRED_ROOT_FILES.has(relPosix)) return true;
  const parts = relPosix.split('/');
  if (parts.length < 2) return false;
  const [top, second] = parts;
  if (!ALLOWED_TOP_DIRS.has(top)) return false;

  // Explicitly exclude unpublished prototypes and internal templates.
  if (top === 'site' && second === 'lab') return false;
  if (top === 'scenes' && second === '_template') return false;

  // Allow vendored LICENSE files with no extension.
  const base = parts[parts.length - 1];
  if (top === 'vendor' && /^LICENSE(?:\.txt|-.*\.txt)?$/.test(base)) return true;

  const ext = path.extname(base).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) return false;
  return true;
}

function walkFiles(rootDir) {
  const results = [];
  function walk(dir, relPrefix) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const st = fs.lstatSync(full);
      need(!st.isSymbolicLink(), `Symlink prohibited inside site: ${full}`);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (st.isDirectory()) {
        if (!relPrefix) {
          need(ALLOWED_TOP_DIRS.has(entry.name), `Unexpected top-level directory: ${entry.name}`);
        }
        walk(full, rel);
      } else if (st.isFile()) {
        results.push({ rel, full, size: st.size });
      } else {
        throw new Error(`Unsupported filesystem entry: ${full}`);
      }
    }
  }
  walk(rootDir, '');
  return results;
}

export function inspectSite(siteDir) {
  const root = assertNoSymlink(siteDir);
  need(fs.existsSync(root) && fs.statSync(root).isDirectory(), `Missing site directory: ${root}`);

  const allFiles = walkFiles(root);
  const payloadFiles = allFiles.filter((f) => f.rel !== 'publication.json');
  const seen = new Set();
  const records = [];
  let totalBytes = 0;

  for (const file of payloadFiles) {
    need(isAllowedPayloadPath(file.rel), `Disallowed public file: ${file.rel}`);
    seen.add(file.rel);
    totalBytes += file.size;
    need(totalBytes <= MAX_BYTES, `Public site exceeds ${MAX_BYTES} byte cap`);

    const raw = fs.readFileSync(file.full);
    need(raw.length === file.size, `File size changed while inspecting: ${file.rel}`);

    const ext = path.extname(file.rel).toLowerCase();
    if (TEXT_EXTS.has(ext) && !file.rel.startsWith('vendor/')) {
      const text = raw.toString('utf8');
      const match = text.match(SECRET_OR_LOCAL_PATH);
      need(!match, `Disallowed secret or local path in ${file.rel}: ${match ? match[0] : ''}`);
    }

    const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
    records.push({ path: file.rel, bytes: raw.length, sha256 });
  }

  for (const req of REQUIRED_ROOT_FILES) {
    need(seen.has(req), `Missing required root file: ${req}`);
  }
  for (const requiredFile of [
    'site/index.html',
    'site/design.html',
    'site/field-guide.html',
    'site/scene.html',
    'site/player.html',
    'site/interactive.html',
    'scenes/manifest.json',
    'data/series2.json',
    'vendor/three/three.module.js',
    'vendor/fonts/fonts.css',
  ]) {
    need(seen.has(requiredFile), `Missing required site file: ${requiredFile}`);
  }

  // Validate scenes/manifest.json and confirm every referenced scene module exists.
  const manifestRaw = fs.readFileSync(path.join(root, 'scenes', 'manifest.json'), 'utf8');
  const sceneManifest = JSON.parse(manifestRaw);
  need(Array.isArray(sceneManifest.scenes) && sceneManifest.scenes.length > 0, 'scenes/manifest.json has no scenes');
  for (const sc of sceneManifest.scenes) {
    need(typeof sc.id === 'string' && sc.id.length > 0, 'Scene entry missing id');
    need(typeof sc.path === 'string' && /^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(sc.path), `Scene ${sc.id} has invalid path: ${sc.path}`);
    need(seen.has(`scenes/${sc.path}/scene.js`), `Scene ${sc.id} missing scenes/${sc.path}/scene.js`);
    need(seen.has(`scenes/${sc.path}/meta.js`), `Scene ${sc.id} missing scenes/${sc.path}/meta.js`);
  }

  records.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { records, totalBytes, sceneCount: sceneManifest.scenes.length };
}

export function buildManifest(siteDir) {
  const { records, totalBytes, sceneCount } = inspectSite(siteDir);
  return {
    schema: SCHEMA,
    at_utc: new Date().toISOString(),
    scene_count: sceneCount,
    payload_file_count: records.length,
    payload_bytes: totalBytes,
    files: records,
  };
}

export function verifySite(siteDir) {
  const root = assertNoSymlink(siteDir);
  const pubPath = path.join(root, 'publication.json');
  need(fs.existsSync(pubPath) && fs.statSync(pubPath).isFile(), 'Missing publication.json');
  const manifest = JSON.parse(fs.readFileSync(pubPath, 'utf8'));
  need(manifest.schema === SCHEMA, `Unexpected publication schema: ${manifest.schema}`);

  const { records, totalBytes, sceneCount } = inspectSite(root);
  need(manifest.scene_count === sceneCount, `Scene count mismatch: manifest=${manifest.scene_count} actual=${sceneCount}`);
  need(manifest.payload_file_count === records.length, `File count mismatch: manifest=${manifest.payload_file_count} actual=${records.length}`);
  need(manifest.payload_bytes === totalBytes, `Byte total mismatch: manifest=${manifest.payload_bytes} actual=${totalBytes}`);
  need(JSON.stringify(manifest.files) === JSON.stringify(records), 'Publication manifest file/hash mismatch');
  return manifest;
}

function parseArgs(argv) {
  let site = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--site' && argv[i + 1]) {
      site = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  if (!site) throw new Error('Usage: node scripts/verify-site.mjs --site <dir>');
  return { site };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { site } = parseArgs(process.argv.slice(2));
  const manifest = verifySite(site);
  console.log(JSON.stringify({
    verified: true,
    scenes: manifest.scene_count,
    files: manifest.payload_file_count,
    bytes: manifest.payload_bytes,
  }));
}
