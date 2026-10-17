import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { extname, relative, resolve } from "node:path";

const shouldOpenBrowser = process.argv.includes("--open");
const positionalArguments = process.argv
  .slice(2)
  .filter((argument) => !argument.startsWith("--"));
const requestedRoot = positionalArguments[0] ?? ".";
const root = resolve(process.cwd(), requestedRoot);
const port = Number(process.env.PORT ?? 5173);
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".task": "application/octet-stream",
  ".wasm": "application/wasm",
};

const server = createServer((request, response) => {
  let pathname;
  try {
    const url = new URL(request.url, "http://localhost");
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("400 Bad Request");
    return;
  }
  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = resolve(root, relativePath);
  const pathFromRoot = relative(root, filePath);

  if (
    pathFromRoot.startsWith("..") ||
    pathFromRoot.includes(":") ||
    !existsSync(filePath) ||
    statSync(filePath).isDirectory()
  ) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("404 Not Found");
    return;
  }

  response.writeHead(200, {
    "Content-Type": mimeTypes[extname(filePath)] ?? "application/octet-stream",
    "Cache-Control": "no-cache",
  });
  createReadStream(filePath).pipe(response);
});

server.on("error", (error) => {
  process.exitCode = 1;
  if (error.code === "EADDRINUSE") {
    console.error(`端口 ${port} 已被占用，现有程序未被关闭。请检查占用程序后重试。`);
    return;
  }
  console.error("本地服务启动失败：", error);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`星核感应已启动：http://localhost:${port}`);

  if (shouldOpenBrowser) {
    const browser = spawn(
      "cmd.exe",
      ["/c", "start", "", `http://localhost:${port}`],
      {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      },
    );
    browser.unref();
  }
});

export { server };
