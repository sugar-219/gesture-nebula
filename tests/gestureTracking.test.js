import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { resolveGesture } from "../src/gestureDefinitions.js";

// 仅替换浏览器和 MediaPipe 边界，执行实际识别状态与生命周期代码。
const source = (await readFile(new URL("../src/gestureTracking.js", import.meta.url), "utf8"))
  .replace(/^import[\s\S]*?;\r?\n/gm, "")
  .replace("export class GestureTracker", "class GestureTracker");

async function setup({ pauseAt } = {}) {
  let resume;
  let reached;
  const gate = new Promise((resolve) => { resume = resolve; });
  const paused = new Promise((resolve) => { reached = resolve; });
  async function checkpoint(stage) {
    if (pauseAt !== stage) return;
    reached();
    await gate;
  }
  let now = 1000;
  let frame = 0;
  let result = { landmarks: [], gestures: [] };
  let recognitionError = false;
  let closeError = false;
  let closed = 0;
  let lost = 0;
  const errors = [];
  const gestures = [];
  const scheduled = new Map();
  const track = new EventTarget();
  track.readyState = "live";
  track.stop = () => { track.readyState = "ended"; };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const video = {
    readyState: 2, currentTime: 0, srcObject: null,
    async play() { await checkpoint("play"); }, pause() {},
  };
  const recognizer = {
    recognizeForVideo() {
      if (recognitionError) throw new Error("inference failed");
      return result;
    },
    close() {
      closed += 1;
      if (closeError) throw new Error("close failed");
    },
  };
  const GestureTracker = vm.runInNewContext(`${source}\nGestureTracker`, {
    resolveGesture,
    FilesetResolver: { async forVisionTasks() { await checkpoint("wasm"); return {}; } },
    GestureRecognizer: { async createFromOptions() { await checkpoint("model"); return recognizer; } },
    navigator: { mediaDevices: { async getUserMedia() { await checkpoint("permission"); return stream; } } },
    performance: { now: () => now },
    requestAnimationFrame(callback) { scheduled.set(++frame, callback); return frame; },
    cancelAnimationFrame(id) { scheduled.delete(id); },
    console: { warn() {} },
  });
  const tracker = new GestureTracker(video, {
    onStatus() {}, onReady() {},
    onGesture(gesture) { gestures.push(gesture.mode); },
    onLost() { lost += 1; },
    onError(error) { errors.push(error.message); },
  });
  const starting = tracker.start();
  await (pauseAt ? paused : starting);
  return {
    async resume() { resume(); await starting; },
    tracker, track, video, errors, gestures, scheduled,
    get lost() { return lost; }, get closed() { return closed; },
    failRecognition() { recognitionError = true; },
    failClose() { closeError = true; },
    tick(category, milliseconds = 50, score = 0.99) {
      now += milliseconds;
      video.currentTime += milliseconds / 1000;
      result = category ? {
        landmarks: [Array.from({ length: 21 }, () => ({ x: 0.3, y: 0.4 }))],
        gestures: [[{ categoryName: category, score }]],
      } : { landmarks: [], gestures: [] };
      const [id, callback] = scheduled.entries().next().value;
      scheduled.delete(id);
      callback();
    },
  };
}

test("短暂丢手也中断候选计数，恢复后需要完整的连续确认帧", async () => {
  const f = await setup();
  f.tick("Closed_Fist");
  f.tick("Closed_Fist");
  f.tick(null, 100);
  f.tick("Closed_Fist");
  assert.equal(f.gestures.at(-1), "move");
  f.tick("Closed_Fist");
  assert.equal(f.gestures.at(-1), "move");
  f.tick("Closed_Fist");
  assert.equal(f.gestures.at(-1), "fist");
  f.tracker.stop();
});

for (const stage of ["wasm", "model", "permission", "play"]) {
  test(`在 ${stage} 阶段取消启动后，迟到的资源被释放且识别不再启动`, async () => {
    const f = await setup({ pauseAt: stage });
    f.tracker.stop();
    await f.resume();
    assert.equal(f.tracker.isActive(), false);
    assert.equal(f.video.srcObject, null);
    assert.equal(f.scheduled.size, 0);
    assert.equal(f.closed, stage === "wasm" ? 0 : 1);
    if (stage === "permission" || stage === "play") assert.equal(f.track.readyState, "ended");
    assert.deepEqual(f.errors, []);
  });
}

test("短暂丢手保留状态，超时后只通知一次并重新积累稳定帧", async () => {
  const f = await setup();
  for (let i = 0; i < 4; i += 1) f.tick("Pointing_Up");
  assert.equal(f.gestures.at(-1), "point");
  f.tick(null, 300);
  assert.equal(f.lost, 0);
  f.tick(null, 300);
  assert.equal(f.lost, 1);
  assert.equal(f.tracker.stableGesture.mode, "move");
  assert.equal(f.tracker.smoothedX, 0);
  assert.equal(f.tracker.smoothedY, 0);
  f.tick(null, 600);
  assert.equal(f.lost, 1);
  f.tick("Closed_Fist");
  f.tick("Closed_Fist");
  assert.equal(f.gestures.at(-1), "move");
  f.tick("Closed_Fist");
  assert.equal(f.gestures.at(-1), "fist");
  f.tracker.stop();
});

test("丢手会清除尚未确认的候选手势", async () => {
  const f = await setup();
  f.tick("Pointing_Up");
  f.tick("Pointing_Up");
  f.tick(null, 600);
  for (let i = 0; i < 3; i += 1) f.tick("Pointing_Up");
  assert.equal(f.gestures.at(-1), "move");
  f.tick("Pointing_Up");
  assert.equal(f.gestures.at(-1), "point");
  f.tracker.stop();
});

test("识别异常停止轨道、释放模型并取消后续检测", async () => {
  const f = await setup();
  f.failRecognition();
  assert.doesNotThrow(() => f.tick(null));
  assert.equal(f.track.readyState, "ended");
  assert.equal(f.video.srcObject, null);
  assert.equal(f.tracker.isActive(), false);
  assert.equal(f.scheduled.size, 0);
  assert.equal(f.closed, 1);
  assert.deepEqual(f.errors, ["inference failed"]);
});

test("媒体轨道意外结束时通知错误，重复关闭保持安全", async () => {
  const f = await setup();
  f.track.readyState = "ended";
  f.track.dispatchEvent(new Event("ended"));
  assert.equal(f.tracker.isActive(), false);
  assert.equal(f.scheduled.size, 0);
  assert.equal(f.errors.length, 1);
  f.track.dispatchEvent(new Event("ended"));
  f.tracker.stop();
  assert.equal(f.errors.length, 1);
  assert.equal(f.closed, 1);
});

test("模型释放异常也不阻止摄像头清理与错误通知", async () => {
  const f = await setup();
  f.failRecognition();
  f.failClose();
  assert.doesNotThrow(() => f.tick(null));
  assert.equal(f.track.readyState, "ended");
  assert.equal(f.video.srcObject, null);
  assert.deepEqual(f.errors, ["inference failed"]);
});

test("用户主动关闭摄像头不报告故障", async () => {
  const f = await setup();
  f.tracker.stop();
  assert.equal(f.track.readyState, "ended");
  assert.equal(f.video.srcObject, null);
  assert.equal(f.scheduled.size, 0);
  assert.equal(f.errors.length, 0);
});

test("低置信度短暂波动保持旧手势，可靠识别恢复后重新计时", async () => {
  const f = await setup();
  for (let i = 0; i < 3; i += 1) f.tick("Closed_Fist");
  for (let i = 0; i < 8; i += 1) f.tick("Closed_Fist", 50, 0.65);
  assert.equal(f.gestures.at(-1), "fist");
  f.tick("Closed_Fist");
  for (let i = 0; i < 8; i += 1) f.tick("None");
  assert.equal(f.gestures.at(-1), "fist");
  f.tracker.stop();
});

test("持续不确定 450 毫秒后回到移动，避免长期卡在旧状态", async () => {
  const f = await setup();
  for (let i = 0; i < 4; i += 1) f.tick("Pointing_Up");
  f.tick("Pointing_Up", 50, 0.6);
  f.tick("None", 449);
  assert.equal(f.gestures.at(-1), "point");
  f.tick("None", 50);
  assert.equal(f.gestures.at(-1), "move");
  assert.equal(f.lost, 0);
  f.tracker.stop();
});

test("模糊帧中断候选计数，可靠张开手掌仍按四帧正常切换", async () => {
  const f = await setup();
  for (let i = 0; i < 3; i += 1) f.tick("Closed_Fist");
  f.tick("Open_Palm");
  f.tick("Open_Palm");
  f.tick("Open_Palm", 50, 0.5);
  for (let i = 0; i < 3; i += 1) f.tick("Open_Palm");
  assert.equal(f.gestures.at(-1), "fist");
  f.tick("Open_Palm");
  assert.equal(f.gestures.at(-1), "move");
  f.tracker.stop();
});
