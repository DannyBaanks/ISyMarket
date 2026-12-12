// S04/S05: scan for secrets WITHOUT printing them. Reports kind + location + a short hash only.
//   bun run scripts/secret_scan.ts [--image isymarket:dev] > report.json
// Sources: tracked files (HEAD), every blob in git history, untracked-but-not-ignored files,
// the served web dir, and optionally the files and env of a Docker image.
import { $ } from "bun";
import { sha256Hex } from "../src/core/util";

const PATTERNS: Array<[string, RegExp]> = [
  ["isymarket_token", /ism_[A-Za-z0-9_-]{40,}/g],
  ["webhook_secret", /whsec_[A-Za-z0-9+/=]{16,}/g],
  ["private_key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ["aws_key", /AKIA[0-9A-Z]{16}/g],
  ["github_token", /gh[pousr]_[A-Za-z0-9]{30,}/g],
  ["openai_like", /sk-[A-Za-z0-9_-]{20,}/g],
  ["slack_token", /xox[abpr]-[A-Za-z0-9-]{10,}/g],
  ["jwt", /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g],
  ["env_assignment", /(PEY_API_KEY|PEY_WEBHOOK_SECRET|ISYMARKET_TOKEN)\s*[=:]\s*["']?[A-Za-z0-9_+/=-]{12,}/g],
  // 18 digits standing alone. Not the fraction of a decimal (three.js shader constants such as -0.016493938717834573)
  // nor part of a longer number or an identifier (del_demo000…01).
  ["clabe_like", /(?<![\w.])\d{18}(?![\w.])/g],
];

// Known synthetic test fixtures: the value is derived in-file from a readable test string.
// Example CLABEs shown to people: a placeholder ("Ej. ...") or a demo value with a run of 123456789.
const SYNTHETIC_VALUE: Record<string, RegExp> = { clabe_like: /123456789|^0121800012345678/ };
const SYNTHETIC = [/\bEj\. \d{18}\b/, /isymarket-(test|lab)-secret/, /Buffer\.from\("isymarket-/, /"ism_" \+ "[xy]"\.repeat/, /standardwebhooks reference vector|MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw/];

interface Hit { source: string; where: string; kind: string; value_sha256_12: string; synthetic: boolean }
const hits: Hit[] = [];
function scan(source: string, where: string, text: string) {
  for (const [kind, re] of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const lineStart = text.lastIndexOf("\n", m.index!) + 1;
      const lineEnd = text.indexOf("\n", m.index!);
      const line = text.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
      const lineNo = text.slice(0, m.index!).split("\n").length;
      hits.push({ source, where: `${where}:${lineNo}`, kind, value_sha256_12: sha256Hex(m[0]).slice(0, 12), synthetic: SYNTHETIC.some((s) => s.test(line)) || !!SYNTHETIC_VALUE[kind]?.test(m[0]) || /\.test\.ts$|tests\//.test(where) });
    }
  }
}

const counts: Record<string, number> = {};
// 1) tracked files at HEAD
const tracked = (await $`git ls-files`.text()).split("\n").filter(Boolean).filter((f) => !f.endsWith(".png") && f !== "docs/pey-openapi.snapshot.json");
for (const f of tracked) scan("HEAD", f, await Bun.file(f).text());
counts.tracked_files = tracked.length;
// 2) every blob ever committed (history), skipping binaries
const blobs = (await $`git rev-list --all --objects`.text()).split("\n").filter((l) => l.includes(" ")).map((l) => l.split(" ") as [string, string]);
let histScanned = 0;
for (const [sha, path] of blobs) {
  if (/\.(png|jpg|sqlite|lockb)$/.test(path) || path === "docs/pey-openapi.snapshot.json") continue;
  const type = (await $`git cat-file -t ${sha}`.text()).trim();
  if (type !== "blob") continue;
  const text = await $`git cat-file -p ${sha}`.text();
  histScanned++;
  scan("history", `${path}@${sha.slice(0, 8)}`, text);
}
counts.history_blobs = histScanned;
// 3) untracked and not ignored
const untracked = (await $`git ls-files --others --exclude-standard`.text()).split("\n").filter(Boolean);
for (const f of untracked) scan("untracked", f, await Bun.file(f).text());
counts.untracked_files = untracked.length;
// 4) .env files tracked or ever committed
const envEver = (await $`git log --all --name-only --format=`.text()).split("\n").filter((f) => /(^|\/)\.env/.test(f));
// 5) docker image
const imgIdx = process.argv.indexOf("--image");
let image: Record<string, unknown> | null = null;
if (imgIdx > 0) {
  const tag = process.argv[imgIdx + 1]!;
  const env = await $`docker image inspect ${tag} --format ${"{{json .Config.Env}}"}`.text();
  scan("image-env", tag, env);
  // Everything outside the OS trees (/usr, /lib, /bin, /sbin, /proc, /sys) and outside node_modules.
  const files = await $`docker run --rm --entrypoint sh ${tag} -c ${"find /app /data /home /root /tmp /etc /opt /srv /var -type f 2>/dev/null | grep -v /node_modules/"}`.text();
  const list = files.split("\n").filter(Boolean);
  const interesting = list.filter((f) => /\.env|secret|\.pem|\.key$|\.sqlite|id_rsa|credentials/i.test(f) && !f.includes("node_modules"));
  const appSrc = await $`docker run --rm --entrypoint sh ${tag} -c ${"cat $(find /app/src -type f)"}`.text();
  scan("image-app", `${tag}:/app/src`, appSrc);
  image = { tag, files_listed: list.length, suspicious_paths: interesting, has_tests_dir: list.some((f) => f.startsWith("/app/tests/")), has_evidence_dir: list.some((f) => f.startsWith("/app/evidence/")), has_git: list.some((f) => f.startsWith("/app/.git/")) };
}
const real = hits.filter((h) => !h.synthetic);
const report = { generated_at: new Date().toISOString(), counts, env_files_ever_committed: envEver, image, hits_total: hits.length, hits_non_synthetic: real.length, hits };
console.log(JSON.stringify(report, null, 2));
process.exit(real.length ? 1 : 0);
