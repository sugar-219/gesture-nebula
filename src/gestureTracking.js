import {
  FilesetResolver,
  GestureRecognizer,
} from "/vendor/mediapipe/vision_bundle.mjs";
import { resolveGesture } from "./gestureDefinitions.js";

const WASM_ROOT = "/vendor/mediapipe/wasm";
const MODEL_PATH = "/assets/mediapipe/gesture_recognizer.task";
const DETECTION_INTERVAL_MS = 1000 / 24;
const UNCERTAIN_HOLD_MS = 450;
const REQUIRED_STABLE_FRAMES = {
  move: 4,
  fist: 3,
  point: 4,
  thumb: 4,
  victory: 4,
};
const SCORE_THRESHOLDS = {
  Closed_Fist: 0.7,
  Open_Palm: 0.62,
  Pointing_Up: 0.72,
  Thumb_Up: 0.7,
  Victory: 0.7,
};

function amplifyAxis(value, gain, limit) {
  const deadZone = 0.018;
  const magnitude = Math.abs(value);
  if (magnitude <= deadZone) return 0;
  return (
    Math.sign(value) *
    Math.min(limit, (magnitude - deadZone) * gain)
  );
}

export class GestureTracker {
  constructor(video, callbacks) {
    this.video = video;
    this.callbacks = callbacks;
    this.recognizer = null;
    this.stream = null;
    this.running = false;
    this.startId = 0;
    this.animationFrame = 0;
    this.handleTrackEnded = () => {
      this.fail(new Error("摄像头连接已中断"));
    };
    this.lastVideoTime = -1;
    this.lastDetectionAt = 0;
    this.lastSeenAt = 0;
    this.resetGesture();
  }

  resetGesture() {
    this.handVisible = false;
    this.uncertainSince = null;
    this.pendingMode = "move";
    this.pendingFrames = 0;
    this.stableGesture = {
      mode: "move",
      name: "手掌移动 · 旋转星球",
    };
    this.smoothedX = 0;
    this.smoothedY = 0;
  }

  async start() {
    const startId = ++this.startId;
    this.callbacks.onStatus("正在加载本地手势模型…");
    const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
    if (startId !== this.startId) return;
    const options = {
      runningMode: "VIDEO",
      numHands: 1,
      minHandDetectionConfidence: 0.65,
      minHandPresenceConfidence: 0.65,
      minTrackingConfidence: 0.65,
      cannedGesturesClassifierOptions: {
        scoreThreshold: 0.62,
        categoryAllowlist: [
          "Closed_Fist",
          "Open_Palm",
          "Pointing_Up",
          "Thumb_Up",
          "Victory",
        ],
      },
    };

    let recognizer;
    try {
      recognizer = await GestureRecognizer.createFromOptions(vision, {
        ...options,
        baseOptions: {
          modelAssetPath: MODEL_PATH,
          delegate: "GPU",
        },
      });
    } catch (gpuError) {
      if (startId !== this.startId) return;
      console.warn("GPU 手势识别初始化失败，切换 CPU。", gpuError);
      this.callbacks.onStatus("正在切换 CPU 手势识别…");
      recognizer = await GestureRecognizer.createFromOptions(vision, {
        ...options,
        baseOptions: {
          modelAssetPath: MODEL_PATH,
          delegate: "CPU",
        },
      });
    }

    if (startId !== this.startId) {
      recognizer.close();
      return;
    }
    this.recognizer = recognizer;

    this.callbacks.onStatus("正在请求摄像头权限…");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 960 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    if (startId !== this.startId) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    this.stream = stream;

    this.video.srcObject = this.stream;
    await this.video.play();
    if (startId !== this.startId) return;
    for (const track of this.stream.getVideoTracks()) {
      if (track.readyState === "ended") {
        throw new Error("摄像头连接已中断");
      }
      track.addEventListener("ended", this.handleTrackEnded);
    }
    this.running = true;
    this.callbacks.onReady();
    this.detect();
  }

  stabilizeGesture(nextGesture) {
    if (nextGesture.mode === this.stableGesture.mode) {
      this.pendingMode = nextGesture.mode;
      this.pendingFrames = 0;
      this.stableGesture = nextGesture;
      return this.stableGesture;
    }

    if (nextGesture.mode !== this.pendingMode) {
      this.pendingMode = nextGesture.mode;
      this.pendingFrames = 1;
      return this.stableGesture;
    }

    this.pendingFrames += 1;
    const requiredFrames =
      REQUIRED_STABLE_FRAMES[nextGesture.mode] ?? REQUIRED_STABLE_FRAMES.move;
    if (this.pendingFrames >= requiredFrames) {
      this.stableGesture = nextGesture;
      this.pendingFrames = 0;
    }

    return this.stableGesture;
  }

  interpret(result) {
    const landmarks = result.landmarks[0];
    if (!landmarks) {
      this.pendingFrames = 0;
      this.pendingMode = this.stableGesture.mode;
      return null;
    }

    const palmIndices = [5, 9, 13, 17];
    const palm = palmIndices.reduce(
      (center, index) => {
        center.x += landmarks[index].x / palmIndices.length;
        center.y += landmarks[index].y / palmIndices.length;
        return center;
      },
      { x: 0, y: 0 },
    );
    const rawX = amplifyAxis(0.5 - palm.x, 1.7, 0.68);
    const rawY = amplifyAxis(0.5 - palm.y, 1.5, 0.58);
    const movement =
      Math.abs(rawX - this.smoothedX) + Math.abs(rawY - this.smoothedY);
    const smoothing = Math.min(0.64, 0.3 + movement * 1.25);
    this.smoothedX += (rawX - this.smoothedX) * smoothing;
    this.smoothedY += (rawY - this.smoothedY) * smoothing;

    const category = result.gestures[0]?.[0];
    const categoryName = category?.categoryName;
    const threshold = SCORE_THRESHOLDS[categoryName];
    if (threshold !== undefined && category.score >= threshold) {
      this.uncertainSince = null;
      this.stabilizeGesture(resolveGesture(categoryName));
    } else {
      // 不把模糊帧当作张开手掌，也不让它计入连续确认帧。
      this.pendingFrames = 0;
      this.pendingMode = this.stableGesture.mode;
      const now = performance.now();
      this.uncertainSince ??= now;
      if (now - this.uncertainSince >= UNCERTAIN_HOLD_MS) {
        this.stableGesture = resolveGesture();
      }
    }

    return {
      x: this.smoothedX,
      y: this.smoothedY,
      score: category?.score ?? 0,
      ...this.stableGesture,
    };
  }

  detect() {
    if (!this.running) return;

    const now = performance.now();
    if (
      this.video.readyState >= 2 &&
      this.video.currentTime !== this.lastVideoTime &&
      now - this.lastDetectionAt >= DETECTION_INTERVAL_MS
    ) {
      this.lastVideoTime = this.video.currentTime;
      this.lastDetectionAt = now;
      let result;
      try {
        result = this.recognizer.recognizeForVideo(this.video, now);
      } catch (error) {
        this.fail(error);
        return;
      }
      const gesture = this.interpret(result);

      if (gesture) {
        this.lastSeenAt = now;
        this.handVisible = true;
        this.callbacks.onGesture(gesture);
      } else if (this.handVisible && now - this.lastSeenAt > 550) {
        this.resetGesture();
        this.callbacks.onLost();
      }
    }

    if (this.running) {
      this.animationFrame = requestAnimationFrame(() => this.detect());
    }
  }

  fail(error) {
    if (!this.running) return;
    this.stop();
    this.callbacks.onError(error);
  }

  stop() {
    this.startId += 1;
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
    this.animationFrame = 0;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.removeEventListener("ended", this.handleTrackEnded);
        track.stop();
      }
    }

    const recognizer = this.recognizer;
    this.recognizer = null;
    this.stream = null;
    this.video.pause();
    this.video.srcObject = null;
    this.lastSeenAt = 0;
    this.lastDetectionAt = 0;
    this.lastVideoTime = -1;
    this.resetGesture();
    try {
      recognizer?.close();
    } catch (error) {
      console.warn("手势模型释放失败，摄像头已关闭。", error);
    }
  }

  isActive() {
    return (
      this.running &&
      Boolean(
        this.stream
          ?.getTracks()
          .some((track) => track.readyState === "live"),
      )
    );
  }
}
