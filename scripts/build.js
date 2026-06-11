import { access, cp, mkdir, rm } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const dist = join(root, "dist");
const requiredRuntimeFiles = [
  "vendor/three/three.module.js",
  "vendor/three/three.core.js",
  "vendor/mediapipe/vision_bundle.mjs",
  "vendor/mediapipe/wasm/vision_wasm_internal.wasm",
  "assets/mediapipe/gesture_recognizer.task",
];

if (basename(dist) !== "dist" || !dist.startsWith(root)) {
  throw new Error("构建目录检查失败");
}

for (const file of requiredRuntimeFiles) {
  try {
    await access(join(root, file));
  } catch {
    throw new Error(`缺少运行依赖：${file}`);
  }
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(join(root, "index.html"), join(dist, "index.html"));
await cp(join(root, "src"), join(dist, "src"), { recursive: true });
await cp(join(root, "assets"), join(dist, "assets"), { recursive: true });
await cp(join(root, "vendor"), join(dist, "vendor"), { recursive: true });

console.log("构建完成：dist/");
