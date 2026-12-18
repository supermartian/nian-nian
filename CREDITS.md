# 素材与上游项目

- [Grab3D Tabby Cat](https://grab3d.com/models/animals/cat/) 提供基础静态猫模型和纹理，上游项目将这两项素材标为 CC0。见 [Another Sixth Floor 的来源记录](https://github.com/supermartian/neon-demo/blob/main/sixth-floor/CREDITS.md)。
- [Tabby.skin](assets/Tabby.skin) 和 [Tabby.jpg](assets/Tabby.jpg) 是从 *Another Sixth Floor* 制作工程沿用的网格、骨架权重和贴图。本仓库在其基础上调整了脸型、耳廓、尾部权重、姿态及毛色。
- [毛色](art/fur-prompt.txt)、[脸部](art/face-prompt.txt)和[眼睑](art/lids-prompt.txt)使用 ImageGen 制作。[预览图](preview/)来自浏览器的实时渲染。
- [客厅](public/room.js)和家具使用程序化网格。内置 ImageGen 生成的[橡木材质](public/oak.webp)和[庭院远景](public/garden.webp)分别用于室内木面和窗外弧形背景，保留了[木纹提示词](art/oak-prompt.txt)与[庭院提示词](art/garden-prompt.txt)。旧版[室内背景](art/room.webp)及其[提示词](art/room-prompt.txt)仅作美术参考。

## Another Sixth Floor

以下为上游项目的软件与文档许可声明，适用于沿用的部分。

MIT License

Copyright (c) 2026 Yuzhong Wen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
