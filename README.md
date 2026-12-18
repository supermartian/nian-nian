# 黏黏 · Niannian

[**在线摸摸黏黏**](https://niannian-cat.pages.dev/)　·　[面部近景](preview/face.webp)　·　[抚摸时闭眼](preview/closed.webp)　·　[手机端背面](preview/rear.webp)

黏黏是一只左耳剪过一角的三花猫。按住她的额头往后摸，毛发会顺着手指弯下去，眼睛慢慢合上。打开右上角的声音，还能听见呼噜声。

[![坐在窗边的黏黏，点击进入 WebGL 试玩](preview/sit.webp)](https://niannian-cat.pages.dev/)

| 揣手 | 站立 | 走路 |
|:---:|:---:|:---:|
| ![黏黏把前爪收进胸下](preview/loaf.webp) | ![黏黏竖着尾巴站立](preview/stand.webp) | ![黏黏向前迈步](preview/walk.webp) |

## 操作

| 动作 | 鼠标或触屏 | 键盘 |
|---|---|---|
| 抚摸 | 在猫身上按住滑动 | 空格 |
| 旋转与俯仰 | 拖动空白处，或用右键、按住 Shift 从猫身上拖动 | 方向键 |
| 缩放 | 滚轮、双指捏合或右侧加减按钮 | `+` / `-` |
| 重置视角 | 右侧回转箭头 | `R` / `0` |
| 切换姿势 | 点底部的猫 | `1` 坐下、`2` 揣手、`3` 站立、`4` 走路 |

右上角的相机可保存不带界面的 PNG。呼噜声由 Web Audio 合成，默认静音。走路使用原地四足循环，室内背景随镜头俯仰和缩放重新取景。

## 本地运行

仓库已包含可直接部署的静态文件。浏览器需要支持 WebGL 2 和 WebAssembly SIMD。运行时无需安装 npm 包。

```sh
git clone https://github.com/supermartian/niannian-cat.git
cd niannian-cat
python3 -m http.server 8797 --bind 127.0.0.1 --directory public
```

打开 [127.0.0.1:8797](http://127.0.0.1:8797/)。部署到 Cloudflare Pages 时，发布目录选 [`public/`](public/)，构建命令留空。服务器需以 `application/wasm` 提供 `.wasm` 文件。

## 黏黏的花纹和动作

五张参考照片决定了白鼻梁的宽度、口鼻处不对称的橘斑、颈后的黑斑和细纹、腰背长斑与环纹尾巴。正面看，画面左侧眼周偏深褐，右侧偏橘。黏黏自己的左耳在画面右边，[耳廓网格](tools/face.py)保留了斜切的轮廓。照片没有拍到的腹部和部分侧面按相邻花纹补全。

| 环节 | 实现 |
|---|---|
| 模型与姿态 | 60,327 个顶点、92,397 个三角面、30 根骨骼。[四肢和尾椎](public/pose.js)随姿态混合，[离线修正](tools/fold.py)让揣手时肩胛下降、腰腹展开。 |
| 毛色 | ImageGen 生成[毛色样本](art/fur.png)、[脸部投影](art/face.png)和[闭眼毛纹](art/lids.png)。[烘焙程序](tools/coat.cpp)沿曲面毛流采样，在绑定空间定位斑纹，输出 4096 × 4096 的 WebP。 |
| 毛发与触摸 | [C++ / Wasm SIMD](src/groom.cpp)混合骨矩阵、更新网格并检测触摸。[WebGL 2](public/renderer.js)按三角形面积分布毛根，绘制渐细的毛发，按触摸方向弯曲。桌面和触屏设备实时上限分别为 38 万和 24 万根，拍照时绘制 45 万根。 |
| 眼睛与胡须 | [眼睑](public/face.js)按两眼各自的轮廓遮挡角膜和高光。[自然眨眼](public/blink.js)合拢 105 毫秒、闭合 64 毫秒、睁开 188 毫秒。34 根胡须和眉须由贝塞尔曲线生成。 |

## 从源码重建

仅修改页面或交互时，直接编辑 `public/` 并刷新。重建模型、毛色和 Wasm 需要 Zig 0.14.1、支持 C++17 的本机编译器、Node.js 22.7+、Python 3 和 libwebp 的 `cwebp`。以下命令在仓库根目录运行。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
./build.sh
```

`./build.sh --geometry` 只重建 Wasm、网格和姿态修正，跳过毛色和眼睑贴图。可用环境变量 `ZIG`、`PYTHON` 和 `CXX` 指定编译器或解释器。基础网格和原始 UV 贴图在 [assets/](assets/)，生成素材与提示词在 [art/](art/)。重建不需要调用图像生成服务。原始私人照片未入库。

## 验证

```sh
node tests/mesh.mjs
node tests/blink.mjs
```

网格测试用 1,200 帧覆盖四个姿势和六组过渡，逐样本比对 SIMD 与标量蒙皮。眨眼测试在 20、30、60、120 Hz 下检查闭合、持续抚摸和松手睁眼。

浏览器测试需要本机安装 Google Chrome，保持上述本地服务运行，在另一个终端执行以下命令。

```sh
npm install --no-save --package-lock=false playwright
node tests/eyelids.cjs
node tests/mobile.cjs
node tests/browser.cjs
```

三组测试分别覆盖眼睑与贴图版本、触屏手势、桌面交互与拍照。截图写入 `build/`。在脚本名后传入带结尾斜线的站点地址可验证线上版本。

## 素材来源

基础猫模型及纹理来自 [Grab3D Tabby Cat](https://grab3d.com/models/animals/cat/)。骨架和绑定沿用 *Another Sixth Floor* 项目的版本。详见[来源和许可记录](CREDITS.md)。
