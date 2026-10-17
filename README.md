# 星核感应手势粒子交互系统 V1.0

这是一个可离线运行的浏览器端三维手势粒子交互软件。系统使用 Three.js/WebGL 绘制蓝紫宇宙风格粒子星体，使用本地 MediaPipe 手势识别模型处理电脑摄像头画面，并通过五种手势切换不同的粒子视觉状态。

## 运行方式

双击项目目录中的 `启动星云.cmd`，并保持弹出的终端窗口开启。

也可以在项目目录执行：

```powershell
npm run dev
```

然后打开：

```text
http://localhost:5173
```

构建发布目录：

```powershell
npm run build
```

构建产物位于 `dist/`。

`dist/` 是按需生成的发布副本，日常运行不需要保留。使用 `npm run preview` 前，请先执行 `npm run build`。

## 运行环境

- Windows 10/11
- Node.js
- 支持 WebGL 的现代浏览器
- 摄像头权限

项目正常运行时不依赖外网。Three.js、MediaPipe WASM 运行文件和手势识别模型均保存在本地。

当前启动、测试和构建直接使用本地资源与 Node.js 内置模块，无需先执行 `npm install`。依赖版本仍保留在 `package.json` 和 `package-lock.json` 中，后续需要安装开发依赖时可执行 `npm ci`。

## 目录导航

| 目录或文件 | 用途 |
|---|---|
| `启动星云.cmd` | 双击启动项目 |
| `index.html`、`src/` | 页面和交互源码 |
| `assets/`、`vendor/` | 离线模型、运行库及第三方许可 |
| `server.js`、`scripts/` | 本地服务与构建脚本 |
| `tests/` | 回归测试，运行 `node --test tests/*.test.js` |
| `AGENTS.md`、`PROJECT_MEMORY.md` | 项目协作规则与既定设计说明 |
| `本地资料/` | 本机保存的软著材料、演示文稿和整理记录，不提交到 GitHub |

GitHub 仓库包含源码、离线模型、运行库、测试和第三方许可证。从 GitHub 下载后，可直接按上述运行方式启动。

本机的申请材料入口为 `本地资料/软著申请材料/00_办理入口.md`，演示文件位于 `本地资料/演示文稿/`；这些资料不随仓库发布。`.git/` 保留版本历史，`.claude/` 保留本地工具配置，构建副本 `dist/` 也不提交。

## 主要功能

- 手掌移动：控制三维粒子星球旋转。
- 握拳：触发引力坍缩，形成宏观粒子漩涡。
- 食指向上：主星坍缩后产生粒子冲击壳，并爆发为七颗不同颜色和大小的运动小球。
- 点赞：触发金白色日冕觉醒效果。
- 剪刀手：触发青色与洋红色双星共振效果。
- 鼠标预览：未启用摄像头时，可点击右侧状态按钮预览全部视觉状态。
- 摄像头控制：启用摄像头后由手势识别接管；关闭摄像头会停止媒体轨道并恢复鼠标控制。

## 技术结构

- `index.html`：页面结构。
- `src/style.css`：界面、背景和响应式样式。
- `src/main.js`：页面状态、按钮、鼠标交互和摄像头开关。
- `src/gestureTracking.js`：MediaPipe 初始化、手势识别、稳定帧判断和坐标平滑。
- `src/gestureDefinitions.js`：手势名称与视觉状态映射。
- `src/particles.js`：Three.js 场景、粒子系统、Shader 和五种视觉状态动画。
- `server.js`：本地静态资源服务器。
- `scripts/build.js`：构建 `dist/` 发布目录。
- `assets/mediapipe/gesture_recognizer.task`：本地手势识别模型。
- `vendor/`：本地 Three.js 与 MediaPipe 运行资源。

## 隐私说明

摄像头画面只在当前浏览器中用于本地手势识别，不上传到服务器。项目本地服务只负责提供静态资源。

## 软著申请备注

拟申请软件名称建议为：

```text
星核感应手势粒子交互系统 V1.0
```

软著源程序材料建议以自研代码为主，包括 `index.html`、`src/`、`server.js`、`scripts/build.js`。`vendor/`、`node_modules/`、`.npm-cache/`、`dist/` 和第三方模型/运行库不应作为原创源代码提交。
