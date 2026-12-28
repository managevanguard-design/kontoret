import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Decides which permission requests from Claude Code Kontoret answers itself, so one press of
 *  "Start produktion" / "Aktuel status" / "Godkend og fortsæt" carries a whole step through.
 *  Normal local work inside the project and the pf-studio folder is allowed. Anything destructive,
 *  external, or reaching system files or paths outside those folders is still asked of the owner. */

export interface AllowScope {
  /** The desk's working folder */
  cwd: string;
  /** Other folders that count as the project, such as the pf-studio folder */
  roots?: string[];
  /** Which shell reads the command. The same text can mean two things. */
  shell?: "bash" | "powershell";
  /** Set while a command is read, when it looks in a folder outside the project */
  seen?: { outside: boolean };
}

const WIN = process.platform === "win32";
const fold = (p: string) => (WIN ? p.toLowerCase() : p);

/** The working folder, the given roots, and the pf-studio folder the working folder lies in */
export function projectRoots(scope: AllowScope): string[] {
  const roots = [scope.cwd, ...(scope.roots ?? [])].filter(Boolean).map((r) => path.resolve(r));
  let d = path.resolve(scope.cwd);
  for (;;) {
    if (path.basename(d).toLowerCase() === "pf-studio") roots.push(d);
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return [...new Set(roots)];
}

/** Follows links on the part of the path that exists, so a link cannot lead out of the project */
function realOf(p: string): string {
  let cur = p; const rest: string[] = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), ...rest.reverse()); } catch { /* not there yet */ }
    const up = path.dirname(cur);
    if (up === cur) return p;
    rest.push(path.basename(cur)); cur = up;
  }
}

const SYSTEM = WIN
  ? [process.env.SystemRoot ?? "C:\\Windows", process.env.ProgramFiles ?? "C:\\Program Files", process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", process.env.ProgramData ?? "C:\\ProgramData"]
  : ["/etc", "/usr", "/bin", "/sbin", "/boot", "/dev", "/proc", "/sys", "/System", "/Library", "/private/etc"];

function under(root: string, p: string): boolean {
  const r = fold(root), q = fold(p);
  return q === r || q.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
}

/** Expands ~ and %VAR% / $env:VAR, and resolves relative to the working folder */
function resolveToken(tok: string, cwd: string): string | null {
  let t = tok.trim().replace(/^["']|["']$/g, "");
  if (!t) return null;
  t = t.replace(/^~(?=$|[\\/])/, os.homedir())
    .replace(/%([A-Za-z_][A-Za-z0-9_()]*)%/g, (m, k) => process.env[k] ?? (/^(LOCALAPPDATA|USERPROFILE|APPDATA)$/i.test(k) ? envFolder(k) ?? m : m))
    .replace(/\$env:([A-Za-z_][A-Za-z0-9_]*)/gi, (m, k) => process.env[k] ?? (/^(LOCALAPPDATA|USERPROFILE|APPDATA)$/i.test(k) ? envFolder(k) ?? m : m))
    .replace(/^\$HOME(?=$|[\\/])/, os.homedir())
    .replace(/^\$(LOCALAPPDATA|USERPROFILE|APPDATA)(?=$|[\\/])/i, (m, k) => envFolder(k) ?? m);
  if (/^[\\/]{2}/.test(t)) return t; // network share
  const msys = WIN ? /^\/(?:cygdrive\/)?([A-Za-z])(?:\/(.*))?$/.exec(t) : null;
  if (msys) t = msys[1].toUpperCase() + ":\\" + (msys[2] ?? ""); // Git Bash writes /c/Users/...
  else if (WIN && /^[\\/]/.test(t) && !/^[A-Za-z]:/.test(t)) t = path.join(path.parse(cwd).root, t);
  if (/\$env:|%[A-Za-z_]+%|^\$HOME/i.test(t)) return "/__unresolved_variable__"; // a variable we cannot see may point anywhere
  if (!WIN && /^[A-Za-z]:[\\/]/.test(t)) return t; // a Windows path on another system is never inside
  if (!WIN) t = t.replace(/\\/g, "/"); // PowerShell writes backslashes
  return path.resolve(cwd, t);
}

export function insideProject(tok: string, scope: AllowScope): boolean {
  const p = resolveToken(tok, scope.cwd);
  if (p === null) return true;
  const real = realOf(p);
  if (SYSTEM.some((s) => under(path.resolve(s), p) || under(path.resolve(s), real))) return false;
  const roots = projectRoots(scope);
  return roots.some((r) => under(r, p)) && roots.some((r) => under(realOf(r), real) || under(r, real));
}

/** The user's own folders, from the environment or, when it is not set, from the home folder on Windows */
function envFolder(k: string): string | null {
  const key = k.toUpperCase(), home = os.homedir();
  if (process.env[key]) return process.env[key]!;
  if (!WIN && !/^[A-Za-z]:[\\/]/.test(home)) return null;
  if (key === "LOCALAPPDATA") return path.join(home, "AppData", "Local");
  if (key === "APPDATA") return path.join(home, "AppData", "Roaming");
  return home;
}

/** Paths outside the project that may only be looked at, never changed: the Night Ferry data folder, the folder ~/red, and the installed Python folder */
const SENSITIVE = /(^|[\\/])(\.ssh|\.claude|\.gnupg|\.aws|\.azure|\.kube|\.docker|\.env(\.[^\\/]*)?|credentials?[^\\/]*|secrets?|id_rsa|id_ed25519|\.git-credentials|\.npmrc|\.netrc|noegle\.txt)([\\/]|$)/i;
function readOnlyOutside(tok: string, scope: AllowScope): "tree" | "list" | "downloads" | null {
  const p = resolveToken(tok, scope.cwd);
  if (p === null) return null;
  const real = realOf(p);
  if (SENSITIVE.test(p) || SENSITIVE.test(real)) return null;
  if (SYSTEM.some((x) => under(path.resolve(x), p) || under(path.resolve(x), real))) return null;
  const local = envFolder("LOCALAPPDATA"), home = os.homedir();
  const trees = [...(local ? [path.join(local, "NightFerry"), path.join(local, "Programs", "Python")] : []), path.join(home, "red")];
  if (trees.some((r) => under(r, p) && under(realOf(r), real))) return "tree";
  const dl = path.join(home, "Downloads");
  if (!/(^|[\\/])\.\.([\\/]|$)/.test(tok) && under(dl, p) && under(realOf(dl), real)) return "downloads";
  // Only the names directly in the home folder or in AppData\Local may be listed
  if ([home, local].some((r) => r && (fold(path.resolve(r)) === fold(p) || fold(path.resolve(r)) === fold(real)))) return "list";
  return null;
}
const LOOK_HEADS = new Set(["ls", "dir", "get-childitem", "gci", "test-path", "get-item", "gi", "cat", "type", "get-content", "gc", "head", "tail", "wc", "stat", "file", "tree", "du", "rg", "grep", "egrep", "fgrep", "findstr", "select-string", "sls", "find", "resolve-path", "get-filehash", "md5sum", "sha1sum", "sha256sum", "basename", "dirname", "realpath", "readlink"]);
const LIST_HEADS = new Set(["ls", "dir", "get-childitem", "gci", "test-path", "get-item", "gi"]);

const FILE_TOOLS = new Set(["Read", "Glob", "Grep", "LS", "Edit", "MultiEdit", "Write", "NotebookEdit"]);
const WEB_TOOLS = new Set(["WebSearch", "WebFetch"]);
const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);

/** Always asked: cannot be undone, leaves the computer, changes the system, or runs hidden code */
const NEVER_AUTO: RegExp[] = [
  /(^|[\s;&|(/\\])(rm|rmdir|unlink|shred|del|erase|rd|ri|Remove-Item|Clear-Content|Clear-Item|trash)(\.exe)?(?=$|[\s;&|)])/i,
  /\bgit(\.exe)?\s+(-\S+\s+)*(push|reset\s+--(hard|merge|keep)|clean|checkout\s+(--\s|\.$|-f|--force)|restore|rm|rebase|filter-branch|filter-repo|reflog\s+(expire|delete)|update-ref\s+-d|branch\s+(-D|-d|--delete)|tag\s+-d|stash\s+(drop|clear)|remote\s+(add|set-url|remove))/i,
  /\b(wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|Start-BitsTransfer|scp|sftp|ssh|ftp|telnet|nc|ncat|netcat)(\.exe)?\b/i,
  /\b(gh|hub)(\.exe)?\s/i,
  /\b(npm|pnpm|yarn|bun)\s+(publish|unpublish|login|adduser|owner|token|deprecate|dist-tag)\b/i,
  /(^|[\s;&|(])format(\.com|\.exe)?\s+([a-z]:|\/)/i, // the disk tool, not Format-Table or --format
  /\b(Format-Volume|diskpart|shutdown|reboot|Restart-Computer|Stop-Computer|mkfs\S*|bcdedit)\b/i,
  /\b(setx|reg|regedit|New-ItemProperty|Set-ItemProperty|Remove-ItemProperty|New-Service|Set-Service|schtasks|Register-ScheduledTask|netsh|takeown|icacls|cacls)\b/i,
  /\bsc(\.exe)?\s+(create|delete|config)\b|\bnet\s+(user|localgroup)\b/i,
  /HKLM:|HKCU:|HKEY_|Registry::/i,
  /\b(sudo|doas|runas)\b/i,
  /\b(stripe|paypal|payment|betaling)\b/i,
  /\b(kill|pkill|killall|taskkill|Stop-Process)\b/i,
  /\b(eval|Invoke-Expression|iex)\b/i,
  /\b(powershell|pwsh)(\.exe)?\s+.*-(e|en|enc|encodedcommand)\b/i,
  /\$\(|`|<\(|>\(/,
  /\bbase64\s+(-d|--decode)\b|\bFromBase64String\b/i,
  /\bfind\b.*\s-(delete|exec|execdir|ok|okdir|fprint|fprint0|fprintf|fls)\b/i,
  /\b(robocopy|xcopy)\b.*\/(mir|purge)\b/i,
  /\b(chmod|chown)\b/i,
  /\.(Delete|MoveTo|CopyTo)\s*\(/i, // PowerShell objects can delete too: ForEach-Object { $_.Delete() }
  /\bgit(\.exe)?\b.*\s(switch|checkout)\b.*\s(-f\b|--force|--discard-changes)/i,
  /--(to-command|checkpoint-action|use-compress-program|compress-program|pre|unzip-command|open-files-in-pager|exec-path|upload-pack|receive-pack|ext-diff)\b/i, // switches that start another program
  /\b(awk|sed)\b.*(\bsystem\s*\(|\bgetline\b|\|\s*&?\s*")/i,
];

/** Programs that only look, or that work on files inside the project */
const SAFE_HEADS = new Set([
  "ls", "dir", "pwd", "cd", "chdir", "echo", "cat", "type", "head", "tail", "wc", "stat", "file", "tree", "du", "df", "which", "where", "basename", "dirname", "realpath", "readlink",
  "rg", "grep", "egrep", "fgrep", "find", "findstr", "select-string", "sls", "sort", "uniq", "cut", "tr", "diff", "fc", "cmp", "comm", "md5sum", "sha1sum", "sha256sum", "get-filehash",
  "get-childitem", "gci", "get-content", "gc", "get-item", "gi", "get-location", "gl", "test-path", "resolve-path", "measure-object", "select-object", "where-object", "sort-object", "format-list", "format-table", "out-string", "out-null", "convertfrom-json", "write-output", "write-host", "get-command", "group-object", "foreach-object", "compare-object", "curl",
  "mkdir", "md", "new-item", "ni", "touch", "cp", "copy", "copy-item", "cpi", "mv", "move", "move-item", "mi", "ren", "rename", "rename-item", "tee", "set-content", "add-content", "out-file",
  "sed", "awk", "jq", "true", "false", "sleep", "date", "uname", "whoami", "set-location", "sl", "pushd", "popd", "tar", "zip", "unzip", "gzip", "expand-archive", "compress-archive",
  "python", "python3", "py", "node", "npm", "npx", "pnpm", "yarn", "bun", "deno", "tsc", "vite", "tsx", "git", "ffmpeg", "ffprobe", "magick", "identify", "cwebp", "nvidia-smi",
]);

const GIT_OK = new Set(["status", "diff", "log", "show", "branch", "rev-parse", "ls-files", "ls-tree", "describe", "blame", "shortlog", "remote", "tag", "stash", "grep", "cat-file", "rev-list", "config", "add", "commit", "switch", "checkout", "merge", "init", "mv", "check-ignore", "count-objects"]);

/** Tools that may be fetched with npx without asking; anything else must already lie in the project */
const NPX_OK = new Set(["tsc", "vite", "tsx", "esbuild", "eslint", "prettier", "vitest", "gltf-transform", "@gltf-transform/cli", "svgo"]);
/** True when the command brings in, and may run, code from the internet that the project does not already use */
function fetchesCode(head: string, args: string[], cwd: string): boolean {
  const plain = args.filter((a) => !a.startsWith("-")), here = (n: string) => fs.existsSync(path.join(cwd, "node_modules", ".bin", n)) || fs.existsSync(path.join(cwd, "node_modules", n));
  const tool = (n: string | undefined) => Boolean(n) && !NPX_OK.has(n!) && !here(n!);
  if (head === "npx") return args.some((a) => /^(-p|--package|-c|--call)(=|$)/.test(a)) || tool(plain[0]);
  if (["npm", "pnpm", "yarn", "bun"].includes(head)) {
    if (["exec", "x", "dlx"].includes(plain[0])) return tool(plain[1]);
    if (["create", "init", "link"].includes(plain[0])) return plain.length > 1;
    return ["install", "i", "add", "update", "upgrade", "global"].includes(plain[0]) && (plain.length > 1 || args.some((a) => /^(-g|--global)$/.test(a)));
  }
  if (["python", "python3", "py"].includes(head)) return /(^| )-m (pip|ensurepip|easy_install)( |$)/.test(args.join(" ")) && args.some((a) => /^(install|download|uninstall)$/.test(a));
  return head === "deno" && plain[0] === "install";
}

/** Takes the redirects out of a command, quotes respected, and gives back where they point */
function redirects(s: string): { rest: string; targets: string[] } {
  let rest = "", q: string | null = null; const targets: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { rest += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; rest += c; continue; }
    if (c !== ">" && c !== "<") { rest += c; continue; }
    rest = rest.replace(/(^|\s)\d$|&$/, "$1") + " ";
    const m = /^[<>]{1,3}(&?)\s*("[^"]*"|'[^']*'|[^\s;|<>]*)/.exec(s.slice(i))!;
    if (!(m[1] && /^(\d|-)$/.test(m[2]))) targets.push(m[2].replace(/^["']|["']$/g, ""));
    i += m[0].length - 1;
  }
  return { rest, targets };
}

/** Splits a command line into simple commands, keeping quoted text together. Null when it cannot be read safely. */
function splitCommands(cmd: string, shell: AllowScope["shell"] = "bash"): string[] | null {
  const out: string[] = []; let cur = "", q: string | null = null, depth = 0;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === "&") {
      if (cmd[i + 1] === "&") { out.push(cur); cur = ""; i++; continue; }
      if (cmd[i - 1] === ">" || cmd[i + 1] === ">" || /\d/.test(cmd[i + 1] ?? "") && cmd[i - 1] === ">") { cur += c; continue; } // 2>&1
      if (shell === "powershell" && (!cur.trim() || /[{;]\s*$/.test(cur))) { cur += c; continue; } // PowerShell's call operator at the start of a statement or block; checked later
      return null; // background job, or a call operator somewhere else
    }
    // Only PowerShell has { blocks } and ( sub-pipelines ); keep them whole so safeBlocks / knownVariables inspect them.
    if (shell === "powershell") {
      if (c === "{" || c === "(") depth++;
      if ((c === "}" || c === ")") && --depth < 0) return null;
      if (depth > 0 && (c === "\n" || c === ";" || c === "|")) { cur += c === "\n" ? ";" : c; continue; }
    }
    if (c === "\n" || c === ";" || c === "|") {
      if (c === "|" && cmd[i + 1] === "|") i++;
      out.push(cur); cur = ""; continue;
    }
    cur += c;
  }
  if (q || depth) return null;
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Words of one simple command, with quotes removed */
function words(s: string): string[] | null {
  const out: string[] = []; let cur = "", q: string | null = null, has = false;
  for (const c of s) {
    if (q) { if (c === q) q = null; else cur += c; has = true; continue; }
    if (c === '"' || c === "'") { q = c; has = true; continue; }
    if (/\s/.test(c)) { if (has) out.push(cur); cur = ""; has = false; continue; }
    cur += c; has = true;
  }
  if (q) return null;
  if (has) out.push(cur);
  return out;
}

function looksLikePath(w: string): boolean {
  if (/^[A-Za-z]:[\\/]/.test(w) || /^[\\/]/.test(w) || w.startsWith("~") || w.startsWith("\\\\")) return true;
  if (/(^|[\\/])\.\.([\\/]|$)/.test(w)) return true;
  if (/^%(USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|SystemRoot|windir|ProgramFiles|ProgramData|HOMEPATH)%/i.test(w) || /^\$env:/i.test(w) || /^\$HOME\b/i.test(w)) return true;
  return false;
}


const PS_ALIAS: Record<string, string> = { select: "select-object", "%": "foreach-object", "?": "where-object", foreach: "foreach-object", ft: "format-table", fl: "format-list", measure: "measure-object", group: "group-object", sort: "sort-object", gci: "get-childitem", ls: "get-childitem", dir: "get-childitem", cat: "get-content", type: "get-content", gc: "get-content" };
const CALLS = "trim|trimstart|trimend|tolower|toupper|tostring|substring|split|replace|startswith|endswith|contains|indexof|lastindexof|padleft|padright";
/** A PowerShell expression that only computes: $_ and its properties, texts, numbers, operators and harmless text calls. No bare word may occur, so no command can hide in it. */
const EXPRESSION = new RegExp(`^(?:\\s|\\$(?:_|true|false|null)(?![\\w])|\\.(?:${CALLS})(?=\\()|\\.[A-Za-z_]\\w*(?![\\w(])|\\[(?:int|long|double|string|datetime|math)\\]|::(?:round|floor|ceiling|min|max)(?=\\()|\\d[\\d.]*(?:kb|mb|gb)?(?!\\w)|-[a-z]+(?!\\w)|''|[()\\[\\],+*/%!-])*$`, "i");
const isExpression = (s: string): boolean => EXPRESSION.test(s.replace(/"[^"]*"|'[^']*'/g, "''"));

/** Reads what stands inside { } in PowerShell. Each part must be a plain expression or a command that is safe by itself. */
function safeBlocks(head: string, raw: string, scope: AllowScope): boolean {
  const bare = raw.replace(/"[^"]*"|'[^']*'/g, (m) => "_".repeat(m.length)); // the same length, so positions fit
  if (!/[{}]/.test(bare)) return true;
  if (head === "foreach-object" || head === "where-object") {
    const from = bare.indexOf("{"), to = bare.lastIndexOf("}");
    if (from < 0 || to < from || bare.slice(to + 1).trim()) return false;
    const parts = splitCommands(raw.slice(from + 1, to), "powershell");
    return Boolean(parts) && parts!.every((p) => isExpression(p) || safeSimple(p, scope));
  }
  // Calculated columns: Select-Object @{n='KB';e={$_.Length/1KB}}
  if (!["select-object", "sort-object", "group-object", "format-table", "format-list"].includes(head)) return false;
  let ok = true;
  const left = raw.replace(/@\{((?:"[^"]*"|'[^']*'|[^{}"'])*)\{((?:"[^"]*"|'[^']*'|[^{}"'])*)\}\s*;?\s*((?:"[^"]*"|'[^']*'|[^{}"'])*)\}/g, (_m, a: string, body: string, z: string) => {
    if (!isExpression(body) || !/^\s*(?:(?:n|name|l|label)\s*=\s*(?:"[^"]*"|'[^']*')\s*;\s*)?(?:e|expression)\s*=\s*$/i.test(a) || (z.trim() && !/^(?:n|name|l|label)\s*=\s*(?:"[^"]*"|'[^']*')\s*$/i.test(z))) ok = false;
    return "";
  });
  return ok && !/[{}]/.test(left.replace(/"[^"]*"|'[^']*'/g, ""));
}

/** Makes escaped quotes and comments harmless to read, so quotes pair up here as they do in the shell. Null when they cannot be trusted. */
function normalise(cmd: string, shell: AllowScope["shell"]): string | null {
  const ps = shell === "powershell", esc = ps ? "`" : "\\";
  if (ps && (/[\u2018-\u201F]/.test(cmd) || /@["']\s*(\r?\n|$)/.test(cmd))) return null; // curly quotes count as quotes there, and here-strings have rules of their own
  let out = "", q: string | null = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i], n = cmd[i + 1] ?? "";
    if (q === "'") { out += c; if (c === "'") q = null; continue; }
    if (c === esc && n) {
      if (n === '"' || n === "'") { if (q) out += "'"; i++; continue; }
      if (ps) { out += n === "\n" || n === "\r" ? " " : n; i += n === "\r" && cmd[i + 2] === "\n" ? 2 : 1; continue; }
      out += c + n; i++; continue;
    }
    if (q) { out += c; if (c === q) q = null; continue; }
    if (!ps && c === "$" && n === "'") return null; // $'..' has its own escapes
    if (c === "#" && (!out || /[\s;|&(]$/.test(out))) { while (i + 1 < cmd.length && cmd[i + 1] !== "\n") i++; continue; }
    if (c === '"' || c === "'") q = c;
    out += c;
  }
  return q ? null : out;
}


/** PowerShell: $PWD is the current folder */
function expandPwd(cmd: string): string {
  return cmd.replace(/\$(?:\{PWD\}|PWD\b)/gi, ".").replace(/\(\s*(?:Get-Location|gl)\s*\)\.Path/gi, "'.'");
}

const PY_BAD = /\b(os\.remove|os\.unlink|os\.rmdir|os\.removedirs|shutil\.rmtree|\.unlink\s*\(|\.rmdir\s*\(|rmSync|rmdirSync|unlinkSync|fs\.rm\b|subprocess|child_process|os\.system|os\.popen|os\.exec\w*|os\.spawn\w*|execSync|spawnSync|\bspawn\(|requests\b|urllib\d?\b|httpx\b|aiohttp\b|http\.client|ftplib|smtplib|xmlrpc|webbrowser|paramiko|boto3|websocket|fetch\(|axios|socket\b|urlopen|os\.environ|os\.getenv|dotenv|keyring|getpass|__import__|importlib|ctypes|cffi|pty\b|eval\s*\(|exec\s*\(|compile\s*\(|process\.env|send2trash)/i;

/** Modules a short inline script may use. Everything else is asked about. */
const PY_MODULES = new Set("json re math cmath statistics collections itertools functools operator random csv sys time datetime calendar pathlib os os.path io struct zipfile glob fnmatch textwrap string decimal fractions hashlib zlib gzip base64 binascii wave array typing dataclasses enum copy pprint bisect heapq colorsys unicodedata difflib html html.parser xml.etree xml.etree.ElementTree PIL numpy cv2 scipy soundfile pandas matplotlib matplotlib.pyplot ncnn onnxruntime skimage librosa numba".split(" "));
const JS_MODULES = new Set(["fs", "path", "zlib", "util", "url", "assert", "crypto"]);
/** Ways around a check that reads the text: other names for things, code built from text, and changes to files that are not plain writes */
const TRICKS = /\b(getattr|setattr|delattr|globals|locals|vars|eval|exec|compile|breakpoint|__(?!name__|main__|version__|file__)\w+__|globalThis|Function|constructor|Reflect|sys\.modules|os\.(?!path\b|listdir\b|walk\b|scandir\b|stat\b|getcwd\b|sep\b|linesep\b|makedirs\b|mkdir\b|fspath\b|cpu_count\b)\w+)\b|\.\s*(unlink|rmdir|rename|home|expanduser|chmod|lchmod|symlink_to|hardlink_to|link_to|touch_to|rmtree|move|rm|cp|rmSync|unlinkSync|rmdirSync|renameSync|cpSync|copyFileSync|symlinkSync|linkSync|chmodSync|truncateSync|promises|getBuiltinModule|binding|dlopen|kill|env)\b|\.\s*replace\(\s*[^,()]*(\([^()]*\)[^,()]*)*\)|\bimport\s*\(/;
/** Reads the inline code itself: only plain modules, no deleting or moving, no net, no other programs, and no written path outside the project */
function safeInlineCode(code: string, scope: AllowScope, js = false): boolean {
  if (PY_BAD.test(code) || TRICKS.test(code)) return false;
  if (SENSITIVE.test(code) || GUARDED.test(code)) return false;
  if (/system32|[\\/]windows[\\/]|\/etc\/|program files/i.test(code)) return false;
  if (js) {
    if (/\brequire\b(?!\s*\(\s*["'](?:node:)?[\w./-]+["']\s*\))/.test(code) || /\bprocess\b(?!\.(argv|cwd\(\)|stdout|exit|version))/.test(code)) return false;
    for (const m of code.matchAll(/(?:\brequire\s*\(\s*|\bfrom\s+|\bimport\s+)["'](?:node:)?([^"']+)["']/g)) if (!JS_MODULES.has(m[1]) && !(/^\./.test(m[1]) && insideProject(m[1], scope))) return false;
  } else {
    for (const m of code.matchAll(/\bimport\b/g)) { // every import must be one that is read in full here
      const line = code.slice(Math.max(code.lastIndexOf("\n", m.index), code.lastIndexOf(";", m.index)) + 1).split(/[\n;]/)[0].trim();
      const from = /^from\s+([\w.]+)\s+import\s+[\w\s,]+$/.exec(line), plain = /^import\s+([\w.\s,]+)$/.exec(line);
      if (from) { if (!(PY_MODULES.has(from[1]) || PY_MODULES.has(from[1].split(".")[0]) && !["os", "sys"].includes(from[1].split(".")[0])) || ["os", "sys"].includes(from[1])) return false; }
      else if (plain) { for (const x of plain[1].split(",")) { const w = x.trim().split(/\s+/); if (!PY_MODULES.has(w[0]) && !["PIL", "numpy", "scipy", "matplotlib", "skimage"].includes(w[0].split(".")[0])) return false; if (w.length > 1 && ["os", "sys", "pathlib"].includes(w[0])) return false; } }
      else if (!/["'#]/.test(line)) return false; // a word in a text or a remark is no import
    }
  }
  const writes = /\bopen\s*\([^)]*['"][wax+]|\.save\s*\(|\.write_text\s*\(|\.write_bytes\s*\(|makedirs|mkdir|writeFile|appendFile|extract/i.test(code);
  for (const m of code.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)) if (GUARDED.test(m[2])) return false;
  for (const m of code.matchAll(/["'`]((?:~|[A-Za-z]:)?[\\/][^"'`]*|\.\.[^"'`]*)["'`]/g)) {
    const raw = m[1];
    if (raw.length <= 1) continue;
    if (/^[\\/]+$/.test(raw) || /^\\[nrtbfav0dDsSwWbB]$/.test(raw)) continue; // short pieces such as "\n" or "/"
    if (insideProject(raw, scope)) continue;
    if (!writes && readOnlyOutside(raw, scope) === "tree") continue;
    return false;
  }
  return true;
}

/** curl: only plain reading of Engine's public insights. Every word must be known. */
function safeCurl(args: string[], scope: AllowScope): boolean {
  let urls = 0;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^-[sSf]+$/.test(a) || ["--silent", "--show-error", "--fail", "--compressed"].includes(a)) continue;
    if (["-m", "--max-time", "--connect-timeout", "--retry"].includes(a)) { if (!/^\d+$/.test(args[++i] ?? "")) return false; continue; }
    if (["-w", "--write-out"].includes(a)) { if (/@|output/.test(args[++i] ?? "@")) return false; continue; }
    if (["-o", "--output"].includes(a)) { const t = args[++i] ?? ""; if (!/^(\/dev\/null|nul)$/i.test(t) && (!/\.(json|txt|csv)$/i.test(t) || GUARDED.test(t) || !insideProject(t, scope))) return false; continue; }
    if (!/^https:\/\/studio\.engine\.io\/api\/insights\/[A-Za-z0-9_./?=&%-]+$/.test(a) || /\.\.|%2e/i.test(a)) return false;
    urls++;
  }
  return urls > 0;
}

/** A heredoc is text handed to the command. Dropped when it writes a file inside the project or feeds safe inline Python (- <<'EOF'); otherwise null (ask). */
function stripHeredocs(cmd: string, scope: AllowScope): string | null {
  if (!/<</.test(cmd)) return cmd;
  const lines = cmd.split(/\r?\n/), out: string[] = [];
  let curScope = scope;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = /<<-?\s*(?:'([^']+)'|"([^"]+)"|\\?([A-Za-z_]\w*))/.exec(line);
    if (!m || /<<</.test(line)) { if (/<<-?\s*\S/.test(line) && !/<</.test(line.replace(/<<<.*/g, ""))) return null; out.push(line); continue; }
    // Allow quotes earlier on the line only if they are balanced before <<
    const prefix = line.slice(0, m.index);
    const sq = (prefix.match(/'/g) ?? []).length, dq = (prefix.match(/"/g) ?? []).length;
    if (sq % 2 !== 0 || dq % 2 !== 0) return null;
    const tag = m[1] ?? m[2] ?? m[3];
    const before = line.slice(0, m.index) + " " + line.slice(m.index + m[0].length);
    let j = i + 1;
    while (j < lines.length && lines[j].replace(/^\t+/, "").trim() !== tag) j++;
    if (j >= lines.length) return null;
    const body = lines.slice(i + 1, j).join("\n");
    // Track preceding cd on the same line so relative paths in the heredoc resolve accurately
    const segs = splitCommands(before, "bash");
    if (!segs || !segs.length) return null;
    let at = curScope;
    for (const seg of segs.slice(0, -1)) {
      const w = words(seg) ?? [];
      if (/^(cd|chdir)$/i.test(w[0] ?? "")) {
        const to = w.slice(1).find((x) => !x.startsWith("-"));
        if (to && insideProject(to, at)) at = { ...at, cwd: resolveToken(to, at.cwd) ?? at.cwd };
      }
    }
    const lastSeg = segs[segs.length - 1];
    const lastWords = words(redirects(lastSeg).rest) ?? [];
    const lastProg = (lastWords[0] ?? "").replace(/^.*[\\/]/, "").toLowerCase().replace(/\.exe$/i, "");
    const lastArgs = lastWords.slice(1);
    const isInlinePy = ["python", "python3", "py"].includes(lastProg) && lastArgs.includes("-") && (!/[\\/]/.test(lastWords[0] ?? "") || knownPythonLiteral(lastWords[0] ?? "", at));
    if (isInlinePy) {
      if (!safeInlineCode(body, at)) return null;
      curScope = at;
      out.push(before); i = j; continue;
    }
    // Plain writers: cat/tee into a file inside the project
    if ((prefix.match(/["']/g) ?? []).length) return null;
    const head = ((words(redirects(before).rest) ?? []).filter((x) => x !== ";" && x !== "&&").pop() ?? "").toLowerCase();
    const lead = (words(redirects(before).rest) ?? [])[0]?.toLowerCase() ?? "";
    if (!["cat", "tee", "cd", "mkdir", "echo"].includes(lead)) return null;
    if (!["cat", "tee", "set-content", "add-content", "out-file"].includes(head)) return null;
    const targets = redirects(before).targets;
    if (!targets.length || targets.some((t) => GUARDED.test(t) || !insideProject(t, at))) return null;
    out.push(before); i = j;
  }
  return out.join("\n");
}

/** Simple PowerShell blocks that only look: if (Test-Path x) { ... }, foreach ($f in ...) is not included */
function safePowerShellBlock(s: string, scope: AllowScope): boolean {
  const m = /^(if|elseif)\s*\(((?:[^(){};|&]|\([^(){};|&]*\))*)\)\s*\{([^{}]*)\}\s*$/is.exec(s) ?? /^else\s*\{([^{}]*)\}\s*$/is.exec(s);
  if (!m) return false;
  if (m.length === 4) {
    const cond = m[2].trim().replace(/^(-not\b|!)\s*/i, "").replace(/^\(([^()]*)\)$/, "$1").trim();
    if (!/^(test-path|get-childitem|gci|get-item|gi)\b/i.test(cond) || /[()]/.test(cond) || !safeSimple(cond, scope)) return false;
    const body = m[3];
    const parts = splitCommands(body, "powershell");
    return Boolean(parts) && parts!.every((p) => safeSimple(p, scope) || safePowerShellBlock(p, scope));
  }
  const parts = splitCommands(m[1], "powershell");
  return Boolean(parts) && parts!.every((p) => safeSimple(p, scope));
}

function zipReadPath(s: string, scope: AllowScope): boolean {
  const m = /openread\(\s*(?:("[^"]*"|'[^']*')|\(\s*resolve-path\s+(?:-literalpath\s+|-path\s+)?("[^"]*"|'[^']*'|[^\s()"'$;|&]+)\s*\))\s*\)\s*$/i.exec(s.trim());
  if (!m) return false;
  const t = (m[1] ?? m[2]).replace(/^["']|["']$/g, "");
  return !/[$%*]/.test(t) && (insideProject(t, scope) || readOnlyOutside(t, scope) === "tree" || (readOnlyOutside(t, scope) === "downloads" && /\.zip$/i.test(t)));
}
function zipAssign(s: string, scope: AllowScope): boolean {
  return /^\$\w+\s*=\s*\[(system\.)?io\.compression\.zipfile\]::openread\(/i.test(s.trim()) && zipReadPath(s.trim(), scope);
}
function zipExtract(s: string, scope: AllowScope): boolean {
  const m = /^\[(?:system\.)?io\.compression\.zipfile\]::extracttodirectory\(\s*("[^"]*"|'[^']*')\s*,\s*("[^"]*"|'[^']*'|[^\s()"'$;|&]+)\s*\)\s*$/i.exec(s.trim());
  if (!m) return false;
  const src = m[1].replace(/^["']|["']$/g, ""), dst = m[2].replace(/^["']|["']$/g, "");
  if (/[$%*]/.test(src) || /[$%*]/.test(dst) || GUARDED.test(dst)) return false;
  return (insideProject(src, scope) || readOnlyOutside(src, scope) === "tree" || (readOnlyOutside(src, scope) === "downloads" && /\.zip$/i.test(src))) && insideProject(dst, scope);
}

/** A quoted argument such as "\bdome\b" or "\d+" is a regular expression, not a path from the root of the drive */
function regexEscape(v: string): boolean {
  return /^\\[bBdDsSwWtrn]/.test(v) && !/[\\/]/.test(v.replace(/\\[bBdDsSwWtrn]/g, "")) && !/^[A-Za-z]:/.test(v);
}

const CONTENT_HEADS = new Set(["cat", "type", "get-content", "gc", "head", "tail", "rg", "grep", "egrep", "fgrep", "findstr", "select-string", "sls"]);
/** Names found outside the project must not be handed on to something that opens, moves or copies the files.
 *  Only a pipe or a loop block hands output on. After ";" (or a PowerShell line break) the next command reads nothing from the one before. */
const HANDS_ON = /(\||\{)\s*(get-content|gc|cat|type|select-string|sls|copy-item|copy|cpi|cp|move-item|move|mi|mv|rename-item|ren|rni|set-content|sc|add-content|ac|python3?|py|node)\b/i;
/** Inside a block every command can reach what the block was handed, so there ";" and a new line count as handing on. So does "the last argument" ($_ in Bash, $$ in PowerShell). */
function handsOn(cmd: string, shell: string): boolean {
  if (shell === "powershell" ? /\$[$^]/.test(cmd) : /\$(_(?!\w)|\{_)/.test(cmd)) return true;
  let depth = 0, out = "";
  for (const c of cmd.replace(/"[^"]*"|'[^']*'/g, "''")) {
    if (c === "{" || c === "(") depth++; else if (c === "}" || c === ")") depth = Math.max(0, depth - 1);
    out += (c === ";" || c === "\n") && depth ? "{" : c;
  }
  return HANDS_ON.test(out);
}
const SHOWS = new Set(["echo", "write-output", "write-host"]);

/** A path outside the project is fine only when the command merely looks, and the path is one of the read-only outside folders */
function outsideLook(v: string, head: string, args: string[], scope: AllowScope): boolean {
  const kind = readOnlyOutside(v, scope);
  if (!kind) return false;
  if (scope.seen) scope.seen.outside = true;
  if (kind === "downloads" && !LIST_HEADS.has(head)) return false;
  if (kind === "tree") {
    // The workshop's key lies directly in NightFerry, so contents are read only from a named file or a folder below it
    const p = resolveToken(v, scope.cwd)!, local = envFolder("LOCALAPPDATA");
    if (CONTENT_HEADS.has(head) && (/[*?[\]]/.test(v) || (local && fold(p) === fold(path.join(local, "NightFerry"))))) return false;
    return LOOK_HEADS.has(head) && !(head === "tree" && args.some((a) => /^-o/.test(a)));
  }
  if (!LIST_HEADS.has(head)) return false;
  const rec = args.some((a) => /^-r(e(c(u(r(s(e?)?)?)?)?)?)?$|^-dep?t?h?$|^\/s$|^--recursive$/i.test(a) || /^-[A-Za-z]*R/.test(a));
  if (!rec) return true;
  // Recursive search under home is allowed ONLY when constrained by a specific non-sensitive -Filter or -Include (no * / *.*)
  const fi = args.findIndex((a) => /^-(filter|include)$/i.test(a));
  if (fi < 0 || fi + 1 >= args.length) return false;
  const pat = args[fi + 1];
  if (!pat || /^\*(\.\*)?$/.test(pat.trim()) || SENSITIVE.test(pat)) return false;
  return true;
}

/** Checks one simple command: known harmless program, and every path stays inside the project */
function safeSimple(s: string, scope: AllowScope): boolean {
  const red = redirects(s);
  if (red.targets.some((t) => !/^(\/dev\/null|nul|\$null)$/i.test(t) && (!t || /[$%*]/.test(t) || GUARDED.test(t) || !insideProject(t, scope)))) return false;
  const w = words(red.rest);
  if (!w) return false;
  let i = 0;
  while (i < w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[i])) i++;
  if (i) return false; // a variable set here may change what later words mean
  const prog = w[i];
  if (/[\\/]/.test(prog) && !insideProject(prog, scope)) return false; // a program given by path must lie in the project
  const head = prog.replace(/^.*[\\/]/, "").toLowerCase().replace(/\.(exe|cmd|bat)$/i, "");
  if (["env", "command", "time"].includes(head)) return safeSimple(w.slice(i + 1).map((x) => (/\s/.test(x) ? JSON.stringify(x) : x)).join(" "), scope);
  if (["cd", "chdir", "set-location", "sl", "pushd"].includes(head)) {
    const target = w.slice(i + 1).find((x) => !x.startsWith("-") && !/^\/d$/i.test(x));
    return !target || insideProject(target, scope);
  }
  if (head === "." || head === "source") return false; // runs a script file in the shell itself
  const args = w.slice(i + 1), ps = scope.shell === "powershell";
  if (PS_ALIAS[head] && !ps && !["select", "ft", "fl", "%", "?", "foreach", "measure", "group"].includes(head)) { /* in Bash these are the ordinary programs */ }
  else if (PS_ALIAS[head] && PS_ALIAS[head] !== head) return safeSimple(red.rest.trim().replace(/^\S+/, PS_ALIAS[head]), scope);
  if (ps && /^(['"]).+\1$/.test(red.rest.trim()) && !args.length) return true; // a bare text such as "---" is only printed
  if (/^(if|elseif|else)\b/i.test(s.trim())) return safePowerShellBlock(s.trim(), scope);
  // A parenthesised read followed by a property, such as (Get-FileHash a.html).Hash
  const paren = /^\(\s*([^(){}]+?)\s*\)((?:\.[A-Za-z_]\w*)*)$/s.exec(red.rest.trim());
  if (ps && paren && /^(get-filehash|get-item|gi|get-content|gc|test-path|resolve-path|get-childitem|gci)\b/i.test(paren[1].trim())) return safeSimple(paren[1].trim(), scope);
  if (head === "add-type") return args.length === 2 && /^-a(ssemblyname)?$/i.test(args[0]) && /^system(\.(io\.compression(\.filesystem)?|drawing|web))?$/i.test(args[1]);
  if (/^\$\w+\s*=/.test(s.trim())) return zipAssign(s, scope);
  if (/^\[(?:system\.)?io\.compression\.zipfile\]::extracttodirectory\(/i.test(s.trim())) return zipExtract(s, scope);
  if (/^\$\w+\.(dispose\(\))?$/i.test(prog) && !args.length && /\.dispose\(\)$/i.test(prog)) return true;
  if (/^\$\w+\.entries$/i.test(prog) && !args.length) return true;
  if (!SAFE_HEADS.has(head)) return false;
  if (head === "nvidia-smi" && !args.every((a) => /^(-L|-q|--list-gpus|--query|--query-gpu=.*|--format=.*)$/.test(a))) return false; // it can also change the card
  if ((ps || /-object$/.test(head)) && !safeBlocks(head, red.rest, scope)) return false;
  if (fetchesCode(head, args, scope.cwd)) return false;
  // A variable is not known here, so it could point anywhere. PowerShell's own $_ and constants are fine.
  if (!["awk", "sed"].includes(head) && args.some((a) => /\$(\{|(?!(_|null|true|false)\b)[A-Za-z_])/i.test(a))) return false;
  if (head === "git") {
    const sub = args.find((a) => !a.startsWith("-"));
    if (sub && !GIT_OK.has(sub)) return false;
    if (sub === "config" && !args.some((a) => /^(--get|--get-all|--list|-l|--get-regexp)$/.test(a))) return false;
    if (["checkout", "switch"].includes(sub ?? "") && !args.some((a) => /^(-b|-c|--create)$/.test(a)) && args.filter((a) => !a.startsWith("-")).slice(1).some((a) => /[\\/.]/.test(a) && fs.existsSync(path.resolve(scope.cwd, a)))) return false; // throws away changes in that file
    if (sub === "stash" && args.some((a) => /^(drop|clear|pop)$/.test(a))) return false;
    if (sub === "remote" && args.some((a) => /^(add|remove|rm|set-url|rename)$/.test(a))) return false;
    if (sub === "tag" && args.some((a) => /^(-d|--delete)$/.test(a))) return false;
    if (sub === "branch" && args.some((a) => /^(-d|-D|--delete|-m|-M)$/.test(a))) return false;
  }
  if (head === "tar" && args.some((a) => a === "--absolute-names" || /^-[a-zA-Z]*P/.test(a))) return false;
  if ((head === "new-item" || head === "ni")) {
    const t = args.findIndex((a) => /^-ItemType$/i.test(a));
    if (t >= 0 && !/^(directory|file)$/i.test(args[t + 1] ?? "")) return false;
  }
  if (head === "curl") return safeCurl(args, scope);
  if (["python", "python3", "py", "node", "deno", "bun"].includes(head) && args.some((a) => /^(-c|-e|--eval|-p|--print|eval)$/.test(a))) {
    const idx = args.findIndex((a) => /^(-c|-e|--eval|-p|--print|eval)$/.test(a));
    if (!safeInlineCode(args[idx + 1] ?? "", scope, !head.startsWith("py"))) return false;
    return args.every((a, n) => n === idx + 1 || !(looksLikePath(a) || /[\\/]/.test(a)) || insideProject(a, scope));
  }
  // What a loop hands over is not known here. It may be shown or looked at, but not decide where something is written or run.
  const loose = args.filter((a) => /\$_|PSITEM|PSSUB/.test(a));
  if (loose.length && !SHOWS.has(head) && !/-object$|^format-|^out-string$/.test(head)) {
    if (loose.some((a) => /PSITEM|PSSUB/.test(a))) return false;
    const first = args.find((a) => !a.startsWith("-"));
    if (!LOOK_HEADS.has(head) && !(loose.length === 1 && loose[0] === "$_.FullName" && first === loose[0] && !args.some((a) => /^-(dest|value|newname)/i.test(a) && args[args.indexOf(a) + 1] === loose[0]))) return false;
  }
  // The first word of a search is what to look for, not a path
  const pattern = ["rg", "grep", "egrep", "fgrep", "findstr", "select-string", "sls"].includes(head) && !args.some((a) => /^(--files|--file(=|$)|-[A-Za-z]*f)/.test(a)) ? args.findIndex((a) => !a.startsWith("-")) : -1;
  for (const [n, a] of args.entries()) {
    if (n === pattern) continue;
    if (/^-[A-Za-z][~\\/.]/.test(a) && !insideProject(a.slice(2), scope)) return false; // -C/some/where
    let v = a;
    if (a.startsWith("-") && a.includes("=")) v = a.slice(a.indexOf("=") + 1);
    else if (a.startsWith("-") && !/^-[A-Za-z]/.test(a) && WIN) { /* cmd switch like /s */ }
    if (!a.startsWith("-") && GUARDED.test(a) && !["ls", "dir", "cat", "type", "rg", "grep", "find", "head", "tail", "git"].includes(head)) return false;
    if (["rg", "grep", "egrep", "fgrep", "findstr", "select-string", "sls", "sed", "awk"].includes(head) && regexEscape(v)) continue; // "\bdome\b" is a search pattern, not a folder on the drive root
    const items = (ps && v.includes(",") && ["new-item", "ni", "get-childitem", "gci", "select-string", "sls", "test-path", "get-item", "gi"].includes(head)) ? v.split(",").map((x) => x.trim()).filter(Boolean) : [v];
    for (const item of items) {
      if (looksLikePath(item) && !insideProject(item, scope) && !outsideLook(item, head, args, scope)) return false;
      if (!a.startsWith("-") && /[\\/]/.test(item) && !insideProject(item, scope) && !outsideLook(item, head, args, scope)) return false;
    }
    // A plain name that is a link out of the project, such as "link" pointing to another folder
    if (!a.startsWith("-")) { try { if (fs.lstatSync(path.resolve(scope.cwd, a)).isSymbolicLink() && !insideProject(a, scope)) return false; } catch { /* not a file */ } }
  }
  return true;
}


type PsVar = { kind: "path"; value: string } | { kind: "python" } | { kind: "value" } | { kind: "zip" };

/** A literal that names a Python program: python/py itself, or python.exe in the user's Python folder or in the project */
function knownPythonLiteral(t: string, scope: AllowScope): boolean {
  const v = t.trim().replace(/^["']|["']$/g, "");
  if (/^(python|python3|py)(\.exe)?$/i.test(v)) return true;
  if (!/(^|[\\/])(python|python3|py)\.exe$/i.test(v)) return false;
  if (/[$%*\`]/.test(v)) return false;
  const local = envFolder("LOCALAPPDATA");
  const p = resolveToken(v, scope.cwd);
  if (!p) return false;
  return insideProject(v, scope) || Boolean(local && (under(path.join(local, "Programs", "Python"), p) || under(path.join(local, "NightFerry"), p)));
}

function literalPath(rhs: string): string | null {
  const t = rhs.trim();
  const q = /^"([^"]*)"$/.exec(t) ?? /^'([^']*)'$/.exec(t);
  if (q) return q[1];
  // Without quotes it is a command: $x = calc starts calc
  return null;
}

/** PowerShell variables set earlier in the same command. Assignments are checked and removed; later uses of a known path variable are replaced by the path. Null means ask. */
function knownVariables(part: string, vars: Map<string, PsVar>, scope: AllowScope): string | null {
  let s = part.trim();
  const assign = /^\$([A-Za-z_]\w*)\s*=\s*([\s\S]+)$/.exec(s);
  if (assign) {
    const name = assign[1].toLowerCase(), rhs = assign[2].trim();
    if (/^\[(system\.)?io\.compression\.zipfile\]::/i.test(rhs)) {
      if (!zipAssign(s, scope)) return null;
      vars.set(name, { kind: "zip" }); return "";
    }
    if (/^-?\d+(\.\d+)?$/.test(rhs)) { vars.set(name, { kind: "value" }); return ""; }
    const lit = literalPath(rhs);
    if (lit !== null) {
      const expanded = substituteVars(lit, vars);
      if (expanded === null || /[$%\`]/.test(expanded)) return null;
      if (knownPythonLiteral(expanded, scope)) { vars.set(name, { kind: "python" }); return ""; }
      if (GUARDED.test(expanded)) return null;
      if (!insideProject(expanded, scope) && readOnlyOutside(expanded, scope) !== "tree") return null;
      vars.set(name, { kind: "path", value: expanded });
      return "";
    }
    // $c = Get-Content file [| ConvertFrom-Json] is checked as the read it is
    if (/^(get-content|gc|get-item|gi)\b/i.test(rhs)) {
      const sub = substituteVars(rhs, vars);
      if (sub === null) return null;
      const parts = splitCommands(sub, "powershell");
      if (!parts || !parts.every((x) => safeSimple(x, scope))) return null;
      vars.set(name, { kind: "value" });
      return "";
    }
    // $n = (<safe read-only pipeline>).Sum / .Count
    const parenPipe = /^\(\s*([\s\S]+?)\s*\)\.(?:Sum|Count|Length)$/i.exec(rhs);
    if (parenPipe) {
      const sub = substituteVars(parenPipe[1], vars);
      if (sub === null) return null;
      const parts = splitCommands(sub, "powershell");
      if (!parts || !parts.every((x) => safeSimple(x, scope))) return null;
      vars.set(name, { kind: "value" });
      return "";
    }
    return null;
  }
  // & $p ... runs the program in $p, only when $p was set to a known Python in this command
  if (/^&/.test(s)) {
    const call = /^&\s*(\$([A-Za-z_]\w*)|"[^"]+"|'[^']+'|[^\s]+)\s*([\s\S]*)$/.exec(s);
    if (!call) return null;
    const varName = call[2]?.toLowerCase();
    const ok = varName ? vars.get(varName)?.kind === "python" : knownPythonLiteral(call[1], scope);
    if (!ok) return null;
    s = ("python " + call[3]).trim();
  }

  // Bare reads of a known value: $c.Count, $j.PSObject.Properties.Name
  const bare = /^\$([A-Za-z_]\w*)((?:\.[A-Za-z_]\w*)*)$/i.exec(s);
  if (bare && vars.has(bare[1].toLowerCase()) && vars.get(bare[1].toLowerCase())!.kind !== "python") return "";
  // Parenthesised read-only pipeline on a known value: ($j.assets | ? { ... } | select ... | ft ... | Out-String ...)
  const valPipe = /^\(\s*\$([A-Za-z_]\w*)(?:\.[A-Za-z_]\w*)*\s*\|([\s\S]+)\)\s*$/.exec(s);
  if (valPipe && vars.get(valPipe[1].toLowerCase())?.kind === "value") {
    const restParts = splitCommands(valPipe[2], "powershell");
    if (restParts && restParts.every((x) => safeSimple(x, scope))) return "";
    return null;
  }

  return substituteVars(s, vars);
}

function substituteVars(s: string, vars: Map<string, PsVar>): string | null {
  let bad = false;
  const out = s.replace(/\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))(?![\w:])/g, (m, a: string | undefined, b: string | undefined) => {
    const name = (a ?? b ?? "").toLowerCase();
    const v = vars.get(name);
    if (!v) return m;
    if (v.kind === "path") return /\s/.test(v.value) ? '"' + v.value + '"' : v.value;
    if (v.kind === "python") { bad = true; return m; }
    return m;
  });
  return bad ? null : out;
}

/** foreach ($i in 0..($c.Count-1)) { ... } or foreach ($f in 'a','b') { ... } */
function safeForeach(s: string, scope: AllowScope, vars?: Map<string, PsVar>): boolean {
  const m = /^foreach\s*\(\s*\$([A-Za-z_]\w*)\s+in\s+([^(){}]*(?:\([^(){}]*\)[^(){}]*)*)\)\s*\{([\s\S]*)\}\s*$/i.exec(s.trim());
  if (!m || /[{}]/.test(m[3].replace(/"[^"]*"|'[^']*'/g, "").replace(/\{[^{}]*\}/g, ""))) return false;
  const loopVar = m[1].toLowerCase(), range = m[2].trim();
  const litList = /^(?:'[^'$%\`]*'|"[^"$%\`]*")(?:\s*,\s*(?:'[^'$%\`]*'|"[^"$%\`]*"))*$/.test(range);
  const rangeOk = litList || /^[\d\s.]+$/.test(range) || /^\$[A-Za-z_]\w*(\.(?:Count|Length))?$/.test(range) || /^\d+\.\.\(\s*\$[A-Za-z_]\w*\.(?:Count|Length)\s*-\s*\d+\s*\)$/.test(range) || safeSimple(range, scope);
  if (!rangeOk) return false;
  const lits = litList ? range.match(/'[^']*'|"[^"]*"/g)!.map((x) => x.slice(1, -1)) : [null];
  if (lits.length > 60) return false;
  for (const lit of lits) { // every name in the list is checked, not only the first
  const body = splitCommands(lit === null ? m[3] : m[3].replace(new RegExp("\\$" + loopVar + "(?![\\w])", "gi"), () => lit), "powershell");
  if (!body) return false;
  const localVars = new Map(vars ?? []);
  for (let b of body) {
    if (safeForeachBody(b, scope)) continue;
    if (localVars.size) {
      const k = knownVariables(b, localVars, scope);
      if (k === null) return false;
      b = k;
      if (!b) continue;
    }
    if (!safeForeachBody(b, scope)) return false;
  }
  }
  return true;
}

function safeForeachBody(b: string, scope: AllowScope): boolean {
  const t = b.trim();
  if (!t) return true;
  if (/^(if|elseif|else)\b/i.test(t)) {
    const m = /^(?:if|elseif)\s*\(\s*\$[A-Za-z_]\w*(?:\.(?:Count|Length))?\s*\)\s*\{([^{}]*)\}\s*$/i.exec(t) ?? /^else\s*\{([^{}]*)\}\s*$/i.exec(t);
    if (!m) return false;
    const inner = splitCommands(m[1], "powershell");
    return Boolean(inner) && inner!.every((x) => safeForeachBody(x, scope));
  }
  if (zipAssign(t, scope) || zipExtract(t, scope) || /^\$\w+\.(dispose\(\)|entries)$/i.test(t)) return true;
  const set = /^\$[A-Za-z_]\w*\s*=\s*([\s\S]+)$/.exec(t);
  if (set) {
    const rhs = set[1].trim();
    if (safeCountExpression(rhs)) return true;
    const parenPipe = /^\(\s*([\s\S]+?)\s*\)\.(?:Sum|Count|Length)$/i.exec(rhs);
    if (parenPipe) {
      const parts = splitCommands(parenPipe[1], "powershell");
      return Boolean(parts) && parts!.every((x) => safeSimple(x, scope));
    }
    return false;
  }
  if (/^(?:"[^"]*"|'[^']*')$/.test(t)) return true;
  const head = ((words(redirects(t).rest) ?? [])[0] ?? "").toLowerCase();
  const canon = PS_ALIAS[head] ?? head;
  if (!LOOK_HEADS.has(head) && !LOOK_HEADS.has(canon) && !["echo", "write-output", "write-host", "select-object", "where-object", "foreach-object", "sort-object", "format-table", "format-list", "out-string", "measure-object", "select", "sort", "measure", "%", "?"].includes(head)) return isExpression(t);
  return isExpression(t) || safeSimple(t, scope);
}

/** ([regex]::Matches($c[$i],'gradient\(')).Count and similar counting that does not change anything */
function safeCountExpression(e: string): boolean {
  const t = e.replace(/"[^"]*"|'[^']*'/g, "''");
  if (/[;&|{}<>\`]/.test(t) || /\$\(/.test(t)) return false;
  if (!/^[\s\w$.,()[\]'"+*/%:-]*$/.test(t)) return false;
  const stripped = t
    .replace(/\[regex\]::(?:matches|match)\b/gi, "")
    .replace(/\$[A-Za-z_]\w*(?:\[\$?[A-Za-z_\w]*\])?(?:\.(?:Count|Length))?/gi, "")
    .replace(/\.(?:Count|Length)\b/gi, "");
  return /^[\s()[\],.+*/%0-9'-]*$/.test(stripped);
}

export function safeShellCommand(cmd: string, scope: AllowScope, shell: "bash" | "powershell" = "bash"): boolean {
  // In PowerShell a backtick only escapes the next character. Undo that first, so a hidden "r`m" is still seen as "rm".
  // In Bash a backtick runs a command, and stays blocked below.
  const plain = normalise(cmd, shell);
  if (plain === null) return false;
  if (/\|\s*(\S*[\\/])?(python3?|py|node|deno|bun)(\.exe)?\s+(-\w+\s+)*-(\s|$)/i.test(plain) || /\|\s*(python3?|py|node|deno|bun)(\.exe)?\s*($|[;&|\n])/i.test(plain)) return false;
  cmd = plain;
  if (shell === "powershell") cmd = expandPwd(cmd);
  if (shell === "bash") {
    // Read-only $(pwd) is identical to . (like PowerShell $PWD)
    cmd = cmd.replace(/"\$\(\s*pwd\s*\)"|\$\(\s*pwd\s*\)/g, ".");
    // Read-only process substitution <(cat insideProjectFile)
    cmd = cmd.replace(/<\(\s*cat\s+("[^"$%\`]+"|'[^'$%\`]+'|[^\s)$%\`]+)\s*\)/g, (m, f: string) => {
      const clean = f.replace(/^["']|["']$/g, "");
      return !GUARDED.test(clean) && insideProject(clean, scope) ? f : m;
    });
    // Safe Bash literal for-loop: for s in slug1 slug2 ...; do ...; done (e.g. Step 1 Engine Insights fetches)
    cmd = cmd.replace(/\bfor\s+([A-Za-z_]\w*)\s+in\s+([A-Za-z0-9_./:@\s-]+);\s*do\s+([\s\S]*?);\s*done\b/g, (m, v: string, list: string, body: string) => {
      const items = list.trim().split(/\s+/).filter(Boolean);
      if (!items.length || items.length > 60 || items.some((x) => x.includes("..") || x.startsWith("/") || /[$%\`]/.test(x))) return m;
      return items.map((it) => body.replace(new RegExp("\\b([A-Za-z_]\\w*)=\\$\\(\\s*echo\\s+\\$" + v + "\\s*\\|\\s*tr\\s+/\\s+_\\s*\\)(\\.[A-Za-z0-9_]+)?", "g"), (_m2, fv: string, ext: string | undefined) => `${fv}=${it.replace(/\//g, "_")}${ext ?? ""}`)
        .replace(new RegExp("\\$(?:\\{" + v + "\\}|" + v + "(?![\\w]))", "g"), it)).join("; ");
    });
  }
  // Known user folders written as variables become their real paths, so they can be checked like any other path
  cmd = cmd.replace(/\$env:(LOCALAPPDATA|USERPROFILE|APPDATA)\b/gi, (m, k) => envFolder(k) ?? m)
    .replace(/%(LOCALAPPDATA|USERPROFILE|APPDATA)%/gi, (m, k) => envFolder(k) ?? m);
  if (shell === "bash") cmd = cmd.replace(/\$(LOCALAPPDATA|USERPROFILE|APPDATA)\b/g, (m, k) => envFolder(k) ?? m);
  if (!cmd.trim() || cmd.length > 16000) return false;
  // $(...) in PowerShell is a subexpression. Reading a property of the current pipeline object, $($_.Filename), is harmless.
  if (shell === "powershell") {
    cmd = cmd.replace(new RegExp(`\\$\\(\\s*\\$_(?:\\.(?:${CALLS})\\(\\)|\\.[A-Za-z_]\\w*(?![\\w(]))+\\s*\\)`, "gi"), "PSITEM");
    cmd = cmd.replace(/\$\(\s*\$[A-Za-z_]\w*(?:\[\$[A-Za-z_]\w*\])?(?:\.(?:Count|Length))?(?:\s*[+-]\s*\d+)?\s*\)/gi, "PSSUB");
    if (/\$\(/.test(cmd)) return false;
  }
  if (NEVER_AUTO.some((re) => re.test(cmd))) return false;
  if (/system32|[\\/]windows[\\/]|\/etc\/|program files/i.test(cmd)) return false;
  // What comes from the net may be read, never run
  if (/\bcurl\b/i.test(cmd) && (/\|(?!\s*(jq|head|tail|wc|grep|sort|uniq|cut|tr)\b)/i.test(cmd.replace(/"[^"]*"|'[^']*'/g, "''").replace(/\|\|/g, ";")) || />\s*["']?[^\s"'>&|]+\.(?!json\b|txt\b|csv\b)\w+/i.test(cmd))) return false;
  const cut = stripHeredocs(cmd, scope);
  if (cut === null) return false;
  cmd = cut;
  const parts = splitCommands(cmd, shell);
  if (!parts) return false;
  // "cd" moves where the next part starts from
  let at: AllowScope = { cwd: path.resolve(scope.cwd), roots: projectRoots(scope), shell, seen: { outside: false } };
  const vars = new Map<string, PsVar>();
  const bashVars = new Map<string, string>();
  for (let p of parts) {
    if (shell === "powershell") {
      // Handle if (Test-Path $py) { & $py ... } with known vars before standard knownVariables
      const ifM = /^if\s*\(\s*Test-Path\s+(\$[A-Za-z_]\w*|[^()]+)\s*\)\s*\{([\s\S]*)\}\s*$/i.exec(p.trim());
      if (ifM) {
        const cond = ifM[1].trim();
        const condOk = /^\$([A-Za-z_]\w*)$/.test(cond) ? vars.has(cond.slice(1).toLowerCase()) : safeSimple("Test-Path " + cond, at);
        if (!condOk) return false;
        const inner = splitCommands(ifM[2], "powershell");
        if (!inner) return false;
        for (let ip of inner) {
          const ik = knownVariables(ip, vars, at);
          if (ik === null) return false;
          if (ik && !safeSimple(ik, at) && !safeForeach(ik, at, vars)) return false;
        }
        continue;
      }
      const known = knownVariables(p, vars, at);
      if (known === null) return false;
      p = known;
    } else {
      // Bash local literal path variable assignment: P=/c/Users/.../produktion/...
      const ba = /^([A-Za-z_]\w*)=(?:"([^"$%\`]*)"|'([^'$%\`]*)'|([^\s"$%\`';|&]+))$/.exec(p.trim());
      if (ba) {
        if (/^(PATH|PATHEXT|IFS|ENV|HOME|SHELL|TMP|TEMP|COMSPEC|LD_|DYLD_|PYTHON|NODE_|NPM_|BASH|GIT_|LC_|LOCALAPPDATA|APPDATA|USERPROFILE)/i.test(ba[1])) return false; // these change which program runs, and how
        const vname = ba[1], vval = ba[2] ?? ba[3] ?? ba[4] ?? "";
        if (GUARDED.test(vval) || (!insideProject(vval, at) && readOnlyOutside(vval, at) !== "tree")) return false;
        bashVars.set(vname, vval);
        continue;
      }
      if (bashVars.size) {
        p = p.replace(/\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*)(?![\w]))/g, (m, a1: string | undefined, b1: string | undefined) => {
          const k = a1 ?? b1 ?? "";
          return bashVars.has(k) ? bashVars.get(k)! : m;
        });
      }
      if (!safeSimple(p, at)) return false;
    }
    if (!p) continue;
    if (shell === "powershell" && !safeSimple(p, at) && !safeForeach(p, at, vars)) return false;
    const w = words(p) ?? [];
    if (/^(cd|chdir|set-location|sl|pushd)$/i.test(w[0] ?? "")) { const to = w.slice(1).find((x) => !x.startsWith("-") && !/^\/d$/i.test(x)); if (!to) return parts.length === 1; at = { ...at, cwd: resolveToken(to, at.cwd) ?? at.cwd }; }
    else if (/^popd$/i.test(w[0] ?? "")) return false;
  }
  if (at.seen!.outside && handsOn(cmd, shell)) return false;
  return true;
}

const GUARDED = /(^|[\\/])(\.claude|\.git|\.husky|\.vscode)([\\/]|$)|(^|[\\/])(\.mcp\.json|\.npmrc|\.gitconfig|\.gitmodules)$/i;

/** True when Kontoret may answer this permission request itself */
export function autoAllow(tool: string, input: Record<string, unknown>, scope: AllowScope): boolean {
  if (WEB_TOOLS.has(tool)) return true;
  if (FILE_TOOLS.has(tool)) {
    const paths = [input.file_path, input.notebook_path, input.path].filter((p): p is string => typeof p === "string" && p.length > 0);
    // Files that decide what may run, now or later, are the owner's
    if (!["Read", "Glob", "Grep", "LS"].includes(tool) && paths.some((p) => GUARDED.test(p) || GUARDED.test(realOf(path.resolve(scope.cwd, p))))) return false;
    return paths.every((p) => insideProject(p, scope));
  }
  if (SHELL_TOOLS.has(tool)) return typeof input.command === "string" && safeShellCommand(input.command, scope, tool === "PowerShell" ? "powershell" : "bash");
  return false;
}
