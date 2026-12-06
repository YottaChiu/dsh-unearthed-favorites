# 收藏出土 · 介绍页

这是 GitHub Pages 站点的源文件。纯静态，没有构建步骤，也没有外部字体和运行时依赖。

## 本地预览

```sh
cd docs
python3 -m http.server 8765
```

打开 <http://127.0.0.1:8765/>。站点只保留亮色版本，不跟随系统深色。

## 发布

1. 打开 GitHub 仓库的 **Settings → Pages → Build and deployment**。
2. Source 选 **Deploy from a branch**，分支选 **main**，目录选 **/docs**，然后保存。
3. 部署完成后打开 <https://yottachiu.github.io/dsh-unearthed-favorites/>。之后推送到 `main` 的页面改动会自动发布。

## 文件

| 文件 | 作用 |
|---|---|
| `index.html` | 页面结构、中文文案、内联 SVG 图标 |
| `style.css` | 介绍页的点阵画布、首屏品牌图标、导航和自适应排版 |
| `app.js` | 吸顶导航、入场动画、复制命令 |
| `assets/douyin-collections.png` | 收藏队列，包含待选和已整理视频 |
| `assets/workbench-light.png` | 笔记库，打开一篇抖音视频笔记 |
| `assets/workbench-dark.png` | 妙记工作台的历史设计记录 |
| `og.png` | 1200×630 社交分享图 |

## 维护提示

- 介绍页展示当前可用的安装方式。公开包发布后，在确认 registry 可解析包名时再更新安装说明。
- 安装命令、默认配置和「已知限制」来自仓库 README。改动时一起核对。
- 界面示例从当前 `client.js` 渲染，使用示例数据。换图时同步图片描述和像素尺寸。
- 页面是白底 + 全页 22px 点阵；顶部导航条用实心 `--bg` 盖住点阵，下滑后切成 82% 透明 + 毛玻璃。调点阵改 `body` 的 `background-image` 即可。
- 不需要 Jekyll，`.nojekyll` 已就位。
