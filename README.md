# AI 翻译助手

一款 Chrome 浏览器扩展程序，使用 AI 技术提供智能网页翻译功能。

## 功能特性

- **取词翻译**：选中文本后右键菜单快速翻译
- **整页翻译**：一键翻译整个网页内容
- **多 API 支持**：支持 OpenAI、智谱、MiniMax 等多种翻译 API
- **自定义 API Key**：用户可配置自己的 API 密钥
- **双语对照**：保留原文与译文对照显示

## 安装方法

### 方法一：从源码安装

1. 克隆本仓库：
   ```bash
   git clone https://github.com/CHItong0/Chrome-Translation-Assistant-Plugin.git
   ```

2. 打开 Chrome 浏览器，访问 `chrome://extensions/`

3. 开启右上角的「开发者模式」

4. 点击「加载已解压的扩展程序」

5. 选择克隆下来的项目目录

## 使用说明

### 配置 API Key

1. 点击浏览器工具栏中的扩展图标
2. 切换到「设置」标签页
3. 选择翻译服务提供商（OpenAI / 智谱 / MiniMax）
4. 输入对应的 API Key 并保存

### 取词翻译

1. 在网页上选中文本
2. 右键点击选择「翻译选中内容」
3. 翻译结果将显示在弹出框中
4. ![取词翻译](images/1773023919480.png)
5. ![翻译结果](images/1773023903310.png)

### 整页翻译

1. 点击浏览器工具栏中的扩展图标
2. 选择默认整页翻译模式
3. 点击「翻译当前页面」按钮，或使用右键菜单中的整页翻译项
4. 页面内容将被翻译并以双语对照形式显示

## 项目结构

```
├── manifest.json              # 扩展程序配置文件
├── background.js              # 后台服务 worker 入口
├── background/                # 后台日志与翻译 API 模块
├── content.js                 # 内容脚本入口
├── content/                   # 页面提取与弹窗显示模块
├── shared/                    # 共享常量
├── popup.html                 # 扩展弹出窗口
├── popup.css                  # 弹出窗口样式
├── popup.js                   # 弹出窗口逻辑
├── styles.css                 # 页面注入样式
├── scripts/extension-smoke-test.mjs  # Edge smoke test
└── icons/                     # 扩展图标
```

## 验证

- 静态检查：
  ```bash
  node --check background.js
  node --check content.js
  node --check popup.js
  ```
- 端到端 smoke test（需提供已配置好 API Key 的测试配置 JSON）：
  ```bash
  AI_TRANSLATOR_TEST_CONFIG_JSON='...' node scripts/extension-smoke-test.mjs
  ```

## 技术栈

- JavaScript (ES6+)
- Chrome Extension Manifest V3
- AI 翻译 API (OpenAI / 智谱 / MiniMax)

## 许可证

MIT License
