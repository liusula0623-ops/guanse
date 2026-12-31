# 占位美术工具

这组脚本只用于生成仓库内置的占位美术，不参与游戏运行，也不是使用 Midjourney 素材的必要步骤。

## 生成流程

1. 安装开发期依赖：`pnpm add -D @resvg/resvg-js`
2. 渲染 `assets/source/svg` 下的透明 SVG 到 `assets/source/rendered`：

   ```powershell
   node tools/art/render-assets.mjs
   ```

3. 叠加纸张颗粒并导出最终文件到 `assets/background`、`assets/coral` 等目录：

   ```powershell
   python tools/art/build_assets.py
   ```

`build_assets.py` 使用 Python 3、Pillow 和 NumPy。运行前请确保 `assets/source/rendered` 中已有第一步生成的中间 PNG。最终项目运行不需要这些工具，也不需要执行这两条命令。

如果更换了最终素材，只需要按 [assets/README.md](../../assets/README.md) 的说明替换文件或修改清单。
