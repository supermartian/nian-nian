# 黏黏 · Niannian

[**在线摸摸黏黏**](https://niannian-cat.pages.dev/?lang=zh)　·　[**Pet Niannian in English**](https://niannian-cat.pages.dev/?lang=en)　·　[**PS1 画面**](https://niannian-cat.pages.dev/?style=ps1)　·　[360° 环绕](preview/tour.webp)　·　[面部近景](preview/face.webp)　·　[抚摸时闭眼](preview/closed.webp)　·　[竖屏背面](preview/rear.webp)

黏黏是一只左耳剪过一角的三花猫。按住她的额头往后摸，毛发会顺着手指弯下去，眼睛慢慢合上。持续约 **2.3 秒**，她就会侧躺、收起前爪，翻过来露出肚皮。

[![坐在窗边的黏黏，点击进入 WebGL 试玩](preview/sit.webp)](https://niannian-cat.pages.dev/)

| 揣手 | 站立 | 走路 |
|:---:|:---:|:---:|
| ![黏黏把前爪收进胸下](preview/loaf.webp) | ![黏黏竖着尾巴站立](preview/stand.webp) | ![黏黏向前迈步](preview/walk.webp) |

## 操作

点击右上角的 **EN / 中文** 即时切换语言，保留当前镜头和姿势。首页默认中文，浏览器会记住手动选择。分享链接时，`?lang=en` 或 `?lang=zh` 优先于浏览器保存的偏好。

| 动作 | 鼠标或触屏 | 键盘 |
|---|---|---|
| 抚摸 | 在猫身上按住滑动 | 空格 |
| 翻肚皮 | 持续抚摸或按住猫身 | 按住空格 |
| 缩爪 | 翻身后放大，轻点脚底的主垫或趾垫 | — |
| 旋转与俯仰 | 拖动空白处，或用右键、按住 Shift 从猫身上拖动 | 方向键 |
| 缩放 | 滚轮、双指捏合或右侧加减按钮 | `+` / `-` |
| 重置视角 | 右侧回转箭头 | `R` / `0` |
| 切换姿势 | 点底部的猫 | `1` 坐下、`2` 揣手、`3` 站立、`4` 走路 |
| 跳舞或结束 | 点底部的 **跳舞** | `5` |
| 切换原版与 PS1 画面 | 点右上角的 **PS1** | `P` |

右上角的相机可保存不带界面的 PNG。走路使用原地四足循环。

### 跳舞

[![黏黏眯眼、微微张嘴，歪头点地后在客厅里转一圈](preview/dance.webp)](https://niannian-cat.pages.dev/?dance=1)

点 **跳舞** 或按 `5`，黏黏在原客厅里坐稳、抬头，前爪先后就位。镜头用约 1.05 秒移到正前方俯拍，跳舞期间锁定。再点一次恢复之前的姿势、角度和缩放，也可以直接选另一个姿势。转圈途中切换时，黏黏会顺势转完再接下个动作。

音乐用 0.24 秒淡入、0.32 秒淡出，点喇叭可随时静音或恢复。直接打开[原版舞蹈](https://niannian-cat.pages.dev/?dance=1)或 [PS1 版舞蹈](https://niannian-cat.pages.dev/?dance=1&style=ps1)时默认静音。

黏黏在前爪点地和歪头时眯眼，短暂合眼后慢慢睁开，转身前合嘴。眯眼参考了 [Sailia 的舞蹈视频](https://x.com/sailiacts/status/2134819415875334388)，张嘴动作参考了[小猫抬头叫](https://tenor.com/view/kittens-meow-kitty-adorable-cute-gif-15622537)和[歪头轻叫](https://tenor.com/view/cat-kitten-meow-meowing-small-gif-204026436300598289)的实拍。

[口腔网格](public/jaw.js)沿唇缝分开，嘴角由连续的二次贝塞尔曲线连接。下颌先向下、向后转，舌尖约晚 70 毫秒抬起，合嘴前回落。原版和 PS1 版共用下颌、舌头和眼睑的动画曲线。

[动作时间表](public/dance.js)按参考视频的 30 帧/秒、212 帧编排歪头、眯眼、交替点地和甩尾。[Wasm SIMD](src/groom.cpp)在蒙皮后旋转身体和毛流，客厅与窗光保持原位。开场和九次点地的[蓝白星闪](public/spark.js)按参考画面坐标适配屏幕，拍照时一起保存。开启音乐后，[播放时钟](public/music.js)与参考视频的 7.07 秒音轨同步。

### PS1 画面

[![低多边形的黏黏走过窗前，镜头从正面转到侧面](preview/ps1.webp)](https://niannian-cat.pages.dev/?style=ps1)

点 **PS1** 或按 **P** 可随时切回原画面。两种画面共用镜头、动作和触摸状态，翻身或缩爪时也能切换。分享时可直接打开[中文版](https://niannian-cat.pages.dev/?style=ps1&lang=zh)或[英文版](https://niannian-cat.pages.dev/?style=ps1&lang=en)。低模和贴图在首次启用时加载。

[低模生成器](tools/retro.py)按坐下、揣手、行走和左右翻身五种姿态计算简化误差，把身体从 92,397 个三角面降到 2,048 个。1,026 个顶点直接跟随原模型的蒙皮，脸、剪耳和趾垫中心优先保留。三花斑纹重新烘焙到 512 × 512 贴图。肉垫和胡须单独绘制。客厅实体从 93,472 个三角面降到 14,569 个。

[WebGL 渲染器](public/retro.js)在 4∶3 下使用 320 × 240 画面，宽屏与竖屏按比例调整。参照 [PS1 GTE 的屏幕坐标计算](https://psx-spx.consoledev.net/geometrytransformationenginegte/#gte-coordinate-calculation-commands)，投影后的顶点落到整数像素。缓慢转动镜头时，相邻顶点先后跨过像素边界，耳尖和胡须的轮廓会逐格跳动。固定姿态和镜头时，轮廓保持稳定。

贴图采用[仿射插值](https://www.copetti.org/writings/consoles/playstation/#textures)和最近邻采样，倾斜的木地板分段铺设，控制纹理变形幅度。顶点光照按 Gouraud 方式插值，再按 [PS1 GPU 的 4 × 4 抖色矩阵](https://psx-spx.consoledev.net/graphicsprocessingunitgpu/)量化到每通道 5 位，最后以最近邻放大。为避免翻身时前后爪遮挡错乱，保留 WebGL 深度缓冲和动态阴影。操作界面按屏幕原分辨率显示。

### 窗边的 3D 客厅

[![绕黏黏一圈，依次看到窗边、沙发、猫窝和庭院](preview/tour.webp)](https://niannian-cat.pages.dev/)

拖动空白处可以绕黏黏一周。从窗边转向[沙发](public/sofa.js)，能看到靠垫和针织毯的流苏。绕到背面是[藤编猫窝和毛线球](public/basket.js)，再转回窗边能看到[矮柜和绿萝](public/sideboard.js)。

[客厅](public/room.js)由 60,598 个顶点、93,472 个实体三角面和 50 个接触阴影三角面组成。室内与猫共用相机和固定的[窗光方向](public/daylight.js)。窗外庭院使用弧形远景贴图。镜头拉远时，朝向相机的一侧墙体和家具自动隐藏，俯视时移开天花板。

### 翻肚皮

![黏黏从坐下到翻身，再撑起前爪坐回去的 WebGL 动画](preview/roll.webp)

四种姿势都能触发。黏黏向镜头这侧露出肚皮，一只前爪收向胸口，另一只轻轻伸开。继续摸就会保持躺姿，放大时镜头会靠近伸出的前爪。松手后她会躺约 4.5 秒，再起身回到原来的姿势。点任一姿势或按数字键可以提前结束。

动作参考了[侧卧翻身](https://tenor.com/view/cat-rolling-flopped-what-gif-13779738)、[舒展身体](https://tenor.com/view/stretch-rolling-cat-roll-roll-over-gif-17078138)和[迎面行走](https://commons.wikimedia.org/wiki/File:Black_Cat_walking.webm)的实拍。[抚摸计时](public/roll.js)与[骨骼动作](public/pose.js)分开计算。头和肩先着地，腰胯随后转动，起身时前爪先找支撑。[肩颈修正](tools/fold.py)分别按左右侧卧烘焙，运行时只更新受挤压的顶点。

### 爪垫

![WebGL 局部特写，左为前爪，右为后爪](preview/paws.webp)

四只脚各有四枚趾垫和一块分叶的主垫。前爪内侧和腕后各多一枚小垫。形状参考[前后爪结构图](https://www.elleair.jp/kimiomoi/article/useful/203334/)和[白爪近照](https://www.livescience.com/animals/cats/why-do-cats-have-toe-beans)。照片里看不清黏黏的脚底，肉垫取低饱和的暖肉色，保留细小的斑驳和哑光质感。趾缝里的短绒贴着垫缘，抚摸时会随手指倒伏。

![点一下肉垫，黏黏缩爪后慢慢松开脚趾。白圈标出触点](preview/reflex.webp)

轻碰肉垫，黏黏会把那只爪子往回收。脚趾先微微张开，离触点近的先蜷起来，随后慢慢放松。按住时保留一点弯曲。动作参考了[碰肉垫时张趾](https://tenor.com/view/black-cat-claws-murder-mittens-toe-beans-extend-gif-10976224627082108335)、[触碰后收爪](https://tenor.com/view/dont-touch-no-no-evil-look-im-not-playing-gif-18028644)和[伸展后放松](https://tenor.com/view/cat-kitten-sleep-stretching-stretch-gif-3534484)的实拍。

[触摸检测](src/pick.h)将最近交点映射回原始网格，按脚底贴图识别 4 个主垫、16 个趾垫及边缘 2 毫米的短绒。[动作时序](public/reflex.js)按触点分配每根脚趾的延迟和弯曲幅度。[局部变形](src/reflex.h)沿当前姿势的腿部方向收爪，同时转动皮肤法线和毛流。系统设置为减少动态效果时，动作幅度降至 35%。

## 本地运行

仓库已包含可直接部署的静态文件。浏览器需要支持 WebGL 2 和 WebAssembly SIMD。运行时无需安装 npm 包。

```sh
git clone https://github.com/supermartian/nian-nian.git
cd nian-nian
python3 -m http.server 8797 --bind 127.0.0.1 --directory public
```

打开 [127.0.0.1:8797](http://127.0.0.1:8797/)。部署到 Cloudflare Pages 时，发布目录选 [`public/`](public/)，构建命令留空。服务器需以 `application/wasm` 提供 `.wasm` 文件。

## 黏黏的花纹和动作

五张参考照片决定了白鼻梁的宽度、口鼻处不对称的橘斑、颈后的黑斑和细纹、腰背长斑与环纹尾巴。正面看，画面左侧眼周偏深褐，右侧偏橘。黏黏自己的左耳在画面右边，[耳廓网格](tools/face.py)保留了斜切的轮廓。照片没有拍到的腹部和部分侧面按相邻花纹补全。

| 环节 | 实现 |
|---|---|
| 模型与姿态 | 基础网格有 60,327 个顶点、92,397 个三角面、30 根骨骼。[四肢和尾椎](public/pose.js)随姿态混合，[离线修正](tools/fold.py)让揣手时肩胛下降、腰腹展开。 |
| 爪垫 | [曲面生成器](tools/paws.py)将 24 块肉垫的 10,104 个顶点按重心坐标绑定到脚掌。渲染时按距垫缘的距离控制毛根分布和接触阴影，触摸时垫面随脚掌下压。 |
| 毛色 | ImageGen 生成[毛色样本](art/fur.png)、[脸部投影](art/face.png)和[闭眼毛纹](art/lids.png)。[烘焙程序](tools/coat.cpp)沿曲面毛流采样，在绑定空间定位斑纹，输出 4096 × 4096 的 WebP。 |
| 毛发与触摸 | [C++ / Wasm SIMD](src/groom.cpp)混合骨矩阵、更新网格并检测触摸。[WebGL 2](public/renderer.js)按三角形面积分布毛根，绘制渐细的毛发。全身被毛在桌面和触屏设备的实时上限分别为 38 万和 24 万根，拍照时绘制 45 万根。另有 16,800 根[脚底短绒](public/light.js)沿垫缘分布，独立于全身毛发的动态采样。 |
| 眼睛与胡须 | [眼睑](public/face.js)与[眼周短毛](public/light.js)共用开合曲线，眼角毛色与泪沟独立于眼睑移动。[自然眨眼](public/blink.js)合拢 105 毫秒、闭合 64 毫秒、睁开 188 毫秒。34 根胡须和眉须由贝塞尔曲线生成。 |

## 渲染性能

Apple M4、Chrome 159、WebGL 2 / Metal，800 × 500，24 万根毛，开启多重采样。与 [55495c8](https://github.com/supermartian/nian-nian/commit/55495c883aa605f72df3936325912cf04b75eea7) 交替运行。各场景预热 12 帧，采集 31 组，每组连续渲染 4 帧后同步读回 GPU。下表为各组平均每帧耗时的中位数，不含页面加载和屏幕刷新等待。

| 场景 | 原版 | 优化后 | 耗时降低 |
|---|---:|---:|---:|
| 坐姿 | 4.47 ms | 3.70 ms | 17% |
| 行走并环绕 | 4.50 ms | 3.70 ms | 18% |
| 翻肚皮近景 | 4.38 ms | 3.70 ms | 16% |
| 放大抚摸脚底 | 5.28 ms | 3.63 ms | 31% |

Wasm SIMD 每次并行筛选四个顶点，只对可能穿过触摸射线的三角面求交。1,515 条射线与原版命中结果一致。相同的 45 万个毛根按面积分桶查找，启用多重采样时每 2,000 根按蒙皮纹理行分组。WebGL 2 通过 Transform Feedback 一次性缓存每根毛的颜色、长度系数和毛束方向，额外使用约 13.7 MiB 显存。每帧蒙皮数据只上传有效的 236 行。

## 从源码重建

仅修改页面或交互时，直接编辑 `public/` 并刷新。重建模型、毛色和 Wasm 需要 Zig 0.14.1、支持 C++17 的本机编译器、Node.js 22.7+、Python 3 和 libwebp 的 `cwebp`。以下命令在仓库根目录运行。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
./build.sh
```

`./build.sh --geometry` 重建 Wasm、网格和姿态修正，沿用已有的毛色和眼睑贴图。两种构建都会在最后生成 PS1 模型和贴图，也可以单独运行 `python3 tools/retro.py`。可用环境变量 `ZIG`、`PYTHON` 和 `CXX` 指定编译器或解释器。基础网格和原始 UV 贴图在 [assets/](assets/)，生成素材与提示词在 [art/](art/)。重建不需要调用图像生成服务。原始私人照片未入库。

## 验证

```sh
node tests/mesh.mjs
node tests/blink.mjs
node tests/roll.mjs
node tests/paws.mjs
node tests/reflex.mjs
node tests/pick.mjs
node tests/groom.mjs
node tests/room.mjs
node tests/dance.mjs
```

网格测试用 1,200 帧覆盖四个姿势和六组过渡，逐样本比对 SIMD 与标量蒙皮。另有 1,314 帧检查左右翻身、落地、触摸命中与起身。眨眼和翻身计时测试覆盖不同帧率、短暂停顿和中途打断。

浏览器测试需要本机安装 Google Chrome，保持上述本地服务运行，在另一个终端执行以下命令。

```sh
npm install --no-save --package-lock=false playwright
node tests/eyelids.cjs
node tests/mobile.cjs
node tests/browser.cjs
node tests/language.cjs
node tests/roll.cjs
node tests/reflex.cjs
node tests/room.cjs
node tests/retro.cjs
node tests/dance.cjs
```

浏览器测试覆盖眼睑与贴图版本、触屏手势、桌面交互、拍照和持续抚摸后的翻身。客厅测试在两种画面下各检查 48 个视角的边缘覆盖、地板、窗景与 WebGL 状态。PS1 测试读回实际像素，检查整数倍放大、RGB555 色阶、静帧稳定性、缩爪与切回原画面的逐像素一致性。截图写入 `build/`。在脚本名后传入带结尾斜线的站点地址可验证线上版本。

复测性能时，浏览器从本地文件加载两个版本，无需启动服务器。

```sh
mkdir -p build/baseline
git archive 55495c8 public | tar -x -C build/baseline
node tests/perf.cjs build/baseline/public
node tests/pick.mjs public/groom.wasm build/baseline/public/groom.wasm
node tests/groom.mjs build/baseline/public/groom.wasm
```

## 素材来源

基础猫模型及纹理来自 [Grab3D Tabby Cat](https://grab3d.com/models/animals/cat/)。骨架和绑定沿用 *Another Sixth Floor* 项目的版本。详见[来源和许可记录](CREDITS.md)。
