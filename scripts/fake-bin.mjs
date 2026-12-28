// Makes a program that runs a script with Node, so a stand-in can be started like the real Claude Code. Windows needs a real .exe, made with the C# compiler that is part of Windows.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
export function fakeBin(dir, name, script) {
  if (process.platform !== "win32") {
    const f = path.join(dir, name); fs.writeFileSync(f, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 }); return f;
  }
  const f = path.join(dir, name + ".exe"), cs = path.join(dir, name + ".cs"), q = (s) => s.replace(/"/g, '""');
  fs.writeFileSync(cs, `using System;using System.Diagnostics;using System.Linq;class P{static int Main(string[] a){var i=new ProcessStartInfo(@"${q(process.execPath)}",@"""${q(script)}"" "+string.Join(" ",a.Select(x=>"\\""+x+"\\"")));i.UseShellExecute=false;var p=Process.Start(i);p.WaitForExit();return p.ExitCode;}}`, "utf8");
  execFileSync(path.join(process.env.WINDIR ?? process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"), ["/nologo", "/codepage:65001", "/r:System.Core.dll", `/out:${f}`, cs], { stdio: "inherit" });
  return f;
}
