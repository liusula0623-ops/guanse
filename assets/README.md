# 素材管理系统

LIGHT AQUARIUM 的每一条珊瑚、每一株水草、每一条鱼、背景和装饰都是独立文件。它们由 `assets/manifest.json` 描述，游戏运行时由 `src/assets.js` 加载，再由 `src/renderer.js` 逐层绘制。

- 支持透明 PNG 与透明 WebP。
- 支持单独替换、缩放、移动、排序、翻转和控制摇摆 / 呼吸动画。
- 所有生物素材均为透明底，背景为不透明整图。
- 背景、生物、前景装饰不会被合并成一张图片；底部的只读 UI 由 DOM / CSS / Canvas 各自负责，不属于素材图。

## 当前素材

| 分类 | 文件 | 原始尺寸 | 用途 |
| --- | --- | --- | --- |
| 背景 | `background/reef_bg.webp` | 1080 × 1920 | 整幅水下背景，运行时按 cover 裁切 |
| 珊瑚 | `coral/coral_branch.webp`（PNG 备用） | 600 × 780 | 主珊瑚，受健康、生长、荧光影响 |
| 珊瑚 | `coral/coral_fan.webp` | 560 × 720 | 扇形珊瑚，受同一珊瑚生态状态影响 |
| 水草 | `plants/kelp_tall.webp` | 360 × 1180 | 长叶藻，左右各放置一次 |
| 水草 | `plants/ribbon_green.webp` / `plants/ribbon_red.webp` | 420 × 640 | 绸带草的两个颜色状态 |
| 鱼类 | `fish/ember_fish.webp` | 640 × 360 | 余晖鱼 |
| 鱼类 | `fish/moon_fish.webp` | 640 × 380 | 月雾鱼 |
| 鱼类 | `fish/gold_fish.webp` | 640 × 340 | 金线鱼 |
| 装饰 | `decor/rock_left.webp` / `decor/rock_right.webp` | 520 × 330 / 480 × 300 | 前景礁石 |
| 装饰 | `decor/shell_spiral.png` / `decor/starfish.webp` | 180 × 180 / 200 × 200 | 贝壳、海星 |
| UI 纹理 | `ui/paper-grain.png` | 256 × 256 | 全局纸张颗粒叠加 |

> `assets/source/svg` 是可编辑的占位美术源文件。最终运行只读取上面的 PNG / WebP。`assets/source/rendered` 是生成过程中的中间文件，已被 `.gitignore` 忽略。

## 用 Midjourney 素材替换

1. 生成素材并去掉背景，导出为透明 PNG 或透明 WebP。
2. 最简单的方式：用相同的文件名覆盖 `assets/` 下对应的文件，刷新页面即可。
3. 如果想保留原占位图：把新文件放进对应分类目录，再修改 `assets/manifest.json` 里的 `src`。例如：

```json
"coral.branch": {
  "kind": "coral",
  "src": "coral/my_branch_coral.png",
  "width": 600,
  "height": 780
}
```

推荐规格：

- 珊瑚、水草、贝壳和礁石：主体水平居中，底部贴近画布下边缘，四周保留透明留白。游戏以底部中心作为锚点。
- 鱼类：侧面朝右，主体横向居中，保留完整尾鳍。游戏会根据游动方向自动水平翻转。
- 背景：完整的竖幅水下场景，建议 1080 × 1920 或更高；不要放入珊瑚、鱼等会被单独动画的主体。画面中上部保持相对安静，右上角会被摄像头小窗覆盖。
- 尺寸不必与占位图完全一致。实际宽高比会按图片本身计算；`manifest.json` 中的 `width` / `height` 只作为替换参考与加载失败时的后备信息。

### 双色水草

绸带草通过两张同构图的图片做垂直叠化：绿色图始终绘制，红色图按 `redness` 透明度覆盖。`plant.ribbon` 条目中的 `altSrc` 指向红色版本。替换时请保证两张图的主体位置与尺寸一致，否则颜色转变会出现重影。

### 移动、缩放、层级与动画

`manifest.json` 的 `scene` 描述每个实例：

```json
{
  "entity": "coral",
  "sprite": "coral.branch",
  "x": 0.31,
  "y": 0.855,
  "width": 0.45,
  "layer": 3,
  "sway": 0.012,
  "breathe": 0.012,
  "phase": 0.5
}
```

- `x` / `y`：相对舞台宽高的归一化位置，珊瑚、水草、装饰以底部中心为锚点。
- `width`：显示宽度占舞台宽度的比例。
- `layer`：同类元素的绘制顺序；数值越小越靠后。
- `sway`：整株左右摇摆幅度。
- `breathe`：珊瑚呼吸脉冲幅度。
- `phase`：动画相位，使每株生物的节奏不同。

鱼类的位置、速度和聚集行为由 `src/ecosystem.js` 控制；小窗宽度由 `scene.fish[].width` 控制，游动行为与光照偏好在 `src/config.js` 的 `FISH_SPECIES` 中调整。

### 缺失素材时

加载器会先尝试 `fallback`，再尝试 `altSrc`，最后记录警告。背景、珊瑚和鱼有简化的程序化后备形状；如果希望任何情况下都不缺画面，请确保清单中的文件实际存在。

## 占位美术重建工具

`assets/source/svg` 的源文件与最终栅格图一并保留，方便继续修改。若要重新生成内置占位素材：

```powershell
# 先安装仅用于美术构建的 SVG 栅格化库
pnpm add -D @resvg/resvg-js

# 生成透明 PNG 中间文件
node tools/art/render-assets.mjs

# 叠加纸张颗粒，导出最终 PNG / WebP
python tools/art/build_assets.py
```

`build_assets.py` 需要 Python 3 与 Pillow、NumPy。它们不是游戏运行时依赖，普通游玩和部署不需要执行这些命令。
