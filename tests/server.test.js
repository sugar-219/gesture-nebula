import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";

test("错误编码的网址返回 400，后续页面、脚本和模型仍然可访问", async () => {
  process.env.PORT = "0";
  const { server } = await import("../server.js");
  try {
    if (!server.listening) await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(`${base}/%E0%A4%A`)).status, 400);
    for (const path of ["/", "/src/particles.js", "/assets/mediapipe/gesture_recognizer.task"]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200, path);
      await response.arrayBuffer();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
