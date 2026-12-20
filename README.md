<div align="center">

# 港铁 Railway Vision 乘客资讯显示系统（PIDS）模拟器

<img src="./assets/img/thumb.png" width="640" alt="MTR PIDS Simulator 预览">

**简体中文（zh-CN）版本 · 基于 [HKTSS/mtr-pids](https://github.com/HKTSS/mtr-pids)**

</div>

---

## 项目简介

这是一个在浏览器中运行的网页模拟器，复刻香港港铁车站内 **Railway Vision 乘客资讯显示系统（PIDS）** 屏幕的视觉外观与显示逻辑，包括列车到站信息、月台提示、天气资讯等界面元素。

实时到站数据来自港铁公司发布的[港铁列车实时到站资讯开放数据](https://data.gov.hk/en-data/dataset/mtr-data2-nexttrain-data)（data.gov.hk）。

> 本仓库为原项目的简体中文整理版本，代码版权归原作者 [HKTSS](https://github.com/HKTSS) 所有。英文原版说明见 [README.en.md](./README.en.md)。

## 快速开始

本项目是纯静态网页，无需构建。任选一种方式运行：

**方式一：本地服务器（推荐）**

```bash
git clone https://github.com/OliviaR13/mtr-pids-zh-cn.git
cd mtr-pids-zh-cn
python3 -m http.server 8000
```

然后在浏览器打开 <http://localhost:8000>。

**方式二：直接打开**

双击 `index.html` 即可在浏览器中打开；但部分浏览器对本地文件的模块脚本（ES Module）有限制，出现白屏时请改用方式一。

## 字体说明

为贴近真实车站屏幕的效果，模拟器优先使用港铁实际采用的字体：

| 用途 | 首选字体 | 说明 |
| --- | --- | --- |
| 中文 | DFLiSongHK | 非免费字体，不随本项目分发 |
| 英文 | Myriad Pro | 非免费字体，不随本项目分发 |

如你的电脑未安装上述字体，将自动使用以下开源字体替代，显示效果略有差异：

- 中文：[Noto Serif TC](https://fonts.google.com/noto/specimen/Noto+Serif+TC)
- 英文：[Noto Sans](https://fonts.google.com/noto/specimen/Noto+Sans?query=Noto+Sans)

如希望获得最接近实物的效果，请通过合法途径获取并安装首选字体。

## 目录结构

```text
mtr-pids-zh-cn/
├── index.html          # 入口页面
├── assets/
│   ├── css/            # 样式（主界面、顶栏、遮罩层等）
│   ├── font/           # 备用字体与字体样式
│   ├── img/            # 图片与天气图标
│   ├── js/             # 逻辑（到站数据、天气、界面、语言配置）
│   └── lib/            # 第三方库（Vue、Vue I18n、jQuery）
└── promo/              # 宣传/提示画面素材
```

## 问题反馈

- 功能问题与建议：请到原项目的 [GitHub Issues](https://github.com/hktss/mtr-pids/issues) 提交
- 或发送邮件至 **hksimulationstudio(at)gmail.com**

## 致谢与许可证

- 原项目：[HKTSS/mtr-pids](https://github.com/HKTSS/mtr-pids)，由 HKTSS 开发与维护
- 实时数据：港铁公司 / data.gov.hk 开放数据
- 本项目采用 [Apache License 2.0](./LICENSE) 授权，与原项目保持一致；使用、复制与再分发时请保留原版权声明与许可证文件
