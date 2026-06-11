export const GESTURES = {
  Closed_Fist: {
    mode: "fist",
    name: "握拳 · 引力坍缩",
  },
  Pointing_Up: {
    mode: "point",
    name: "食指向上 · 星群裂变",
  },
  Thumb_Up: {
    mode: "thumb",
    name: "点赞 · 日冕觉醒",
  },
  Victory: {
    mode: "victory",
    name: "剪刀手 · 双星共振",
  },
};

export function resolveGesture(categoryName) {
  return (
    GESTURES[categoryName] ?? {
      mode: "move",
      name: "手掌移动 · 旋转星球",
    }
  );
}
