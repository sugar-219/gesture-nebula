const scene = document.querySelector("#scene");
const cameraButton = document.querySelector("#cameraButton");
const cameraLabel = document.querySelector("#cameraLabel");
const previewButton = document.querySelector("#previewButton");
const qualityButton = document.querySelector("#qualityButton");
const cameraPanel = document.querySelector("#cameraPanel");
const cameraVideo = document.querySelector("#cameraVideo");
const status = document.querySelector("#status");
const statusText = document.querySelector("#statusText");
const gestureName = document.querySelector("#gestureName");
const gestureItems = document.querySelectorAll("[data-gesture]");
const mouseGestureNames = {
  move: "移动鼠标 · 旋转星球",
  fist: "握拳演示 · 引力坍缩",
  point: "食指演示 · 星群裂变",
  thumb: "点赞演示 · 日冕觉醒",
  victory: "剪刀手演示 · 双星共振",
};

let nebula = null;
let tracker = null;
let handTrackingActive = false;
let cameraStarting = false;
let cameraRequestId = 0;
let pointerDown = false;
let mouseMode = "move";
let pointerPosition = { x: 0, y: 0 };

function showError(message, detail) {
  if (detail) console.error(detail);
  status.classList.add("is-error");
  statusText.textContent = message;
}

function setActiveGesture(mode) {
  document.body.dataset.mode = mode;
  for (const item of gestureItems) {
    item.classList.toggle("is-active", item.dataset.gesture === mode);
    item.setAttribute("aria-pressed", String(item.dataset.gesture === mode));
  }
}

function setGestureGuideDisabled(disabled) {
  for (const item of gestureItems) {
    item.disabled = disabled;
  }
}

function applyMouseInteraction(mode = mouseMode) {
  if (!nebula || handTrackingActive) return;

  nebula.setInteraction({
    ...pointerPosition,
    mode,
  });
  setActiveGesture(mode);
  gestureName.textContent = mouseGestureNames[mode];
}

function updateFromPointer(event) {
  if (!nebula || handTrackingActive) return;

  pointerPosition = {
    x: event.clientX / window.innerWidth - 0.5,
    y: 0.5 - event.clientY / window.innerHeight,
  };
  applyMouseInteraction(pointerDown ? "fist" : mouseMode);
}

function stopCamera() {
  cameraRequestId += 1;
  cameraStarting = false;
  tracker?.stop();
  tracker = null;
  handTrackingActive = false;
  pointerDown = false;
  cameraLabel.textContent = "启用手势";
  cameraButton.disabled = false;
  previewButton.disabled = true;
  previewButton.textContent = "显示摄像头";
  cameraPanel.hidden = true;
  nebula?.resize();
  status.classList.remove("is-error");
  statusText.textContent = "鼠标感应中";
  setGestureGuideDisabled(false);
  applyMouseInteraction();
}

window.addEventListener("pointermove", updateFromPointer);
window.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.isPrimary || event.target.closest("button")) return;
  pointerDown = true;
  updateFromPointer(event);
});
window.addEventListener("pointerup", (event) => {
  if (!pointerDown) return;
  pointerDown = false;
  updateFromPointer(event);
});

function cancelPointerInteraction() {
  if (!pointerDown) return;
  pointerDown = false;
  applyMouseInteraction();
}

window.addEventListener("pointercancel", cancelPointerInteraction);
window.addEventListener("blur", cancelPointerInteraction);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) cancelPointerInteraction();
});

for (const item of gestureItems) {
  item.addEventListener("click", () => {
    if (handTrackingActive || !nebula) return;
    mouseMode = item.dataset.gesture;
    applyMouseInteraction();
  });
}

cameraButton.addEventListener("click", async () => {
  if (cameraStarting || handTrackingActive || tracker?.isActive()) {
    stopCamera();
    return;
  }

  if (!nebula) {
    showError("粒子尚未加载完成");
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    showError("当前浏览器不支持摄像头");
    return;
  }

  const requestId = ++cameraRequestId;
  cameraStarting = true;
  cameraLabel.textContent = "取消启动";

  try {
    const callbacks = {
      onStatus(message) {
        if (requestId !== cameraRequestId) return;
        statusText.textContent = message;
      },
      onReady() {
        if (requestId !== cameraRequestId) return;
        cameraStarting = false;
        handTrackingActive = true;
        cameraLabel.textContent = "关闭摄像头";
        cameraButton.disabled = false;
        previewButton.disabled = false;
        status.classList.remove("is-error");
        statusText.textContent = "MediaPipe 五手势感应中";
        gestureName.textContent = "请将一只手放入镜头";
        setGestureGuideDisabled(true);
        cameraPanel.hidden = false;
        nebula.resize();
        previewButton.textContent = "隐藏摄像头";
      },
      onGesture(gesture) {
        nebula.setInteraction(gesture);
        gestureName.textContent = gesture.name;
        setActiveGesture(gesture.mode);
      },
      onLost() {
        nebula.setInteraction({
          x: 0,
          y: 0,
          mode: "move",
        });
        gestureName.textContent = "移动手掌以开始识别";
        setActiveGesture("move");
      },
      onError(error) {
        stopCamera();
        showError("手势识别已中断，可重新启用", error);
      },
    };

    statusText.textContent = "正在启动精确手势识别…";
    const { GestureTracker } = await import("./gestureTracking.js");
    if (requestId !== cameraRequestId) return;
    tracker = new GestureTracker(cameraVideo, callbacks);
    await tracker.start();
  } catch (error) {
    if (requestId !== cameraRequestId) return;
    stopCamera();
    let message = "手势识别启动失败";
    if (error.name === "NotAllowedError") {
      message = "摄像头权限未开启";
    } else if (error.name === "NotFoundError") {
      message = "未找到可用摄像头";
    } else if (error.name === "NotReadableError") {
      message = "摄像头正被其他程序占用";
    }
    showError(message, error);
    gestureName.textContent = "仍可使用鼠标体验";
  }
});

previewButton.addEventListener("click", () => {
  const willShow = cameraPanel.hidden;
  cameraPanel.hidden = !willShow;
  nebula?.resize();
  previewButton.textContent = willShow ? "隐藏摄像头" : "显示摄像头";
});

qualityButton.addEventListener("click", () => {
  if (!nebula) return;
  const low = nebula.quality !== "low";
  nebula.setQuality(low ? "low" : "auto");
  qualityButton.textContent = low ? "画质：流畅" : "画质：自动";
  qualityButton.setAttribute("aria-pressed", String(low));
});

async function startExperience() {
  cameraButton.disabled = true;
  statusText.textContent = "正在唤醒星球…";

  try {
    const { Nebula } = await import("./particles.js");
    nebula = new Nebula(scene);
    nebula.setInteraction({
      x: 0,
      y: 0,
      mode: "move",
    });
    nebula.animate();
    qualityButton.disabled = false;
    setActiveGesture("move");
    setGestureGuideDisabled(false);
    cameraButton.disabled = false;
    status.classList.remove("is-error");
    statusText.textContent = "鼠标感应中";
  } catch (error) {
    showError("粒子场启动失败，请刷新页面重试", error);
    gestureName.textContent = "所有运行资源均已保存在本地";
  }
}

startExperience();
