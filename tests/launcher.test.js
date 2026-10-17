import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("启动脚本遇到其他项目占用端口时退出，保留现有服务", {
  skip: process.platform !== "win32",
  timeout: 15000,
}, async () => {
  const existing = createServer((request, response) => response.end("other-project"));
  await new Promise((resolve) => existing.listen(0, "127.0.0.1", resolve));
  const port = existing.address().port;
  let child;
  try {
    child = spawn("cmd.exe", ["/d", "/c", "启动星云.cmd"], {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: { ...process.env, PORT: String(port) },
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (data) => { output += data.toString(); });
    child.stderr.on("data", (data) => { output += data.toString(); });
    child.stdin.end("\n");
    const exitCode = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    assert.equal(exitCode, 1, output);
    assert.match(output, /Exit code: 1/);
    const response = await fetch(`http://127.0.0.1:${port}`);
    assert.equal(await response.text(), "other-project");
  } finally {
    if (child && child.exitCode === null) child.kill();
    await new Promise((resolve) => existing.close(resolve));
  }
});
