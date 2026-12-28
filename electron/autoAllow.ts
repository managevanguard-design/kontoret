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
    .replace(/%([A-Za-z_][A-Za-z0-9_()]*)%/g, (m, k) => process.env[k] ?? m)
    .replace(/\$env:([A-Za-z_][A-Za-z0-9_]*)/gi, (m, k) => process.env[k] ?? m)
    .replace(/^\$HOME(?=$|[\\/])/, os.homedir());
  if (/^[\\/]{2}/.test(t)) return t; // network share
  if (WIN && /^[\\/]/.test(t) && !/^[A-Za-z]:/.test(t)) t = path.join(path.parse(cwd).root, t);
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

const FILE_TOOLS = new Set(["Read", "Glob", "Grep", "LS", "Edit", "MultiEdit", "Write", "NotebookEdit"]);
const WEB_TOOLS = new Set(["WebSearch", "WebFetch"]);
const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);

/** Always asked: cannot be undone, leaves the computer, changes the system, or runs hidden code */
const NEVER_AUTO: RegExp[] = [
  /(^|[\s;&|(/\\])(rm|rmdir|unlink|shred|del|erase|rd|ri|Remove-Item|Clear-Content|Clear-Item|trash)(\.exe)?(?=$|[\s;&|)])/i,
  /\bgit(\.exe)?\s+(-\S+\s+)*(push|reset\s+--(hard|merge|keep)|clean|checkout\s+(--\s|\.$|-f|--force)|restore|rm|rebase|filter-branch|filter-repo|reflog\s+(expire|delete)|update-ref\s+-d|branch\s+(-D|-d|--delete)|tag\s+-d|stash\s+(drop|clear)|remote\s+(add|set-url|remove))/i,
  /\b(curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|Start-BitsTransfer|scp|sftp|ssh|ftp|telnet|nc|ncat|netcat)(\.exe)?\b/i,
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
  /\bfind\b.*\s-(delete|exec|execdir|ok)\b/i,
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
  "get-childitem", "gci", "get-content", "gc", "get-item", "gi", "get-location", "gl", "test-path", "resolve-path", "measure-object", "select-object", "where-object", "sort-object", "format-list", "format-table", "out-string", "write-output", "write-host", "get-command", "group-object", "foreach-object", "compare-object",
  "mkdir", "md", "new-item", "ni", "touch", "cp", "copy", "copy-item", "cpi", "mv", "move", "move-item", "mi", "ren", "rename", "rename-item", "tee", "set-content", "add-content", "out-file",
  "sed", "awk", "jq", "true", "false", "sleep", "date", "uname", "whoami", "set-location", "sl", "pushd", "popd", "tar", "zip", "unzip", "gzip", "expand-archive", "compress-archive",
  "python", "python3", "py", "node", "npm", "npx", "pnpm", "yarn", "bun", "deno", "tsc", "vite", "tsx", "git", "ffmpeg", "ffprobe", "magick", "identify", "cwebp",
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
function splitCommands(cmd: string): string[] | null {
  const out: string[] = []; let cur = "", q: string | null = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === "&") {
      if (cmd[i + 1] === "&") { out.push(cur); cur = ""; i++; continue; }
      if (cmd[i - 1] === ">" || cmd[i + 1] === ">" || /\d/.test(cmd[i + 1] ?? "") && cmd[i - 1] === ">") { cur += c; continue; } // 2>&1
      return null; // background job, or PowerShell call operator
    }
    if (c === "\n" || c === ";" || c === "|") {
      if (c === "|" && cmd[i + 1] === "|") i++;
      out.push(cur); cur = ""; continue;
    }
    cur += c;
  }
  if (q) return null;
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
  if (!SAFE_HEADS.has(head)) return false;
  const args = w.slice(i + 1);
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
  if (["python", "python3", "py", "node", "deno", "bun"].includes(head) && args.some((a) => /^(-c|-e|--eval|-p|--print|eval)$/.test(a))) {
    const code = args.join(" ");
    if (/\b(os\.remove|os\.unlink|os\.rmdir|shutil\.rmtree|\.unlink\(|rmSync|rmdirSync|unlinkSync|fs\.rm\b|subprocess|child_process|os\.system|execSync|spawnSync|\bspawn\(|requests\.|urllib|http\.client|fetch\(|axios|socket\b|urlopen|os\.popen|os\.exec|os\.environ|__import__|importlib|process\.env|send2trash)/.test(code)) return false;
    for (const m of code.matchAll(/["'`]((?:~|[A-Za-z]:)?[\\/][^"'`]*|\.\.[^"'`]*)["'`]/g)) if (m[1].length > 1 && !insideProject(m[1], scope)) return false; // a path written in the code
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
    if (looksLikePath(v) && !insideProject(v, scope)) return false;
    if (!a.startsWith("-") && /[\\/]/.test(a) && !insideProject(a, scope)) return false;
    // A plain name that is a link out of the project, such as "link" pointing to another folder
    if (!a.startsWith("-")) { try { if (fs.lstatSync(path.resolve(scope.cwd, a)).isSymbolicLink() && !insideProject(a, scope)) return false; } catch { /* not a file */ } }
  }
  return true;
}

export function safeShellCommand(cmd: string, scope: AllowScope): boolean {
  if (!cmd.trim() || cmd.length > 8000) return false;
  if (NEVER_AUTO.some((re) => re.test(cmd))) return false;
  if (/system32|[\\/]windows[\\/]|\/etc\/|program files/i.test(cmd)) return false;
  const parts = splitCommands(cmd);
  if (!parts) return false;
  // "cd" moves where the next part starts from
  let at: AllowScope = { cwd: path.resolve(scope.cwd), roots: projectRoots(scope) };
  for (const p of parts) {
    if (!safeSimple(p, at)) return false;
    const w = words(p) ?? [];
    if (/^(cd|chdir|set-location|sl|pushd)$/i.test(w[0] ?? "")) { const to = w.slice(1).find((x) => !x.startsWith("-") && !/^\/d$/i.test(x)); if (!to) return parts.length === 1; at = { ...at, cwd: resolveToken(to, at.cwd) ?? at.cwd }; }
    else if (/^popd$/i.test(w[0] ?? "")) return false;
  }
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
  if (SHELL_TOOLS.has(tool)) return typeof input.command === "string" && safeShellCommand(input.command, scope);
  return false;
}
