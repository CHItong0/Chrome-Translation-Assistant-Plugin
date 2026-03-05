# AI 翻译浏览器插件 - 实施计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 创建一个 Chrome 浏览器插件，实现 AI 翻译、取词查词、音标显示、整页翻译功能

**Architecture:** Chrome Extension (Manifest V3)，使用自定义 LLM API 进行翻译

**Tech Stack:** HTML, CSS, JavaScript (ES6+), Chrome Extension API

---

## Task 1: 创建插件基础结构

**Files:**
- Create: `manifest.json`
- Create: `popup.html`
- Create: `popup.js`
- Create: `background.js`
- Create: `content.js`
- Create: `styles.css`

**Step 1: 创建 manifest.json**

```json
{
  "manifest_version": 3,
  "name": "AI 翻译助手",
  "version": "1.0.0",
  "description": "AI 驱动的网页翻译插件，支持取词翻译和整页翻译",
  "permissions": [
    "storage",
    "contextMenus",
    "activeTab",
    "scripting"
  ],
  "host_permissions": [
    "<all_urls>"
  ],
  "action": {
    "default_popup": "popup.html",
    "default_icon": {
      "16": "icons/icon16.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png"
    }
  },
  "background": {
    "service_worker": "background.js"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["content.js"],
      "css": ["styles.css"]
    }
  ],
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

**Step 2: 创建基础文件结构**

创建空文件用于后续填充内容。

**Step 3: Commit**

```bash
git add .
git commit -m "feat: 创建 Chrome 插件基础结构"
```

---

## Task 2: 实现弹出式设置面板

**Files:**
- Modify: `popup.html`
- Modify: `popup.js`

**Step 1: 创建 popup.html**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AI 翻译助手设置</title>
  <style>
    body {
      width: 400px;
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #f5f5f5;
    }
    h2 {
      margin: 0 0 20px 0;
      color: #333;
      font-size: 18px;
    }
    .section {
      background: white;
      padding: 15px;
      border-radius: 8px;
      margin-bottom: 15px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    }
    .section h3 {
      margin: 0 0 10px 0;
      font-size: 14px;
      color: #666;
    }
    label {
      display: block;
      margin-bottom: 5px;
      font-size: 13px;
      color: #333;
    }
    input[type="text"],
    input[type="password"],
    select {
      width: 100%;
      padding: 8px;
      border: 1px solid #ddd;
      border-radius: 4px;
      box-sizing: border-box;
      font-size: 13px;
    }
    button {
      padding: 10px 20px;
      background: #4CAF50;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
    }
    button:hover {
      background: #45a049;
    }
    .excluded-sites {
      margin-top: 10px;
    }
    .site-tag {
      display: inline-block;
      padding: 4px 8px;
      background: #e0e0e0;
      border-radius: 4px;
      margin: 2px;
      font-size: 12px;
    }
    .site-tag span {
      cursor: pointer;
      margin-left: 5px;
      color: #666;
    }
    .site-tag span:hover {
      color: red;
    }
    #saveStatus {
      margin-left: 10px;
      font-size: 13px;
      color: #4CAF50;
    }
  </style>
</head>
<body>
  <h2>AI 翻译助手设置</h2>

  <div class="section">
    <h3>API 配置</h3>
    <label>API 端点 URL</label>
    <input type="text" id="apiUrl" placeholder="https://api.example.com/v1/chat/completions">

    <label>API Key</label>
    <input type="password" id="apiKey" placeholder="输入您的 API Key">

    <label>模型名称</label>
    <input type="text" id="modelName" placeholder="gpt-3.5-turbo">
  </div>

  <div class="section">
    <h3>翻译设置</h3>
    <label>默认翻译模式</label>
    <select id="defaultMode">
      <option value="translated_only">仅显示译文</option>
      <option value="parallel">分段对照</option>
    </select>
  </div>

  <div class="section">
    <h3>排除的网站</h3>
    <div class="add-site">
      <input type="text" id="newSite" placeholder="输入域名，如: example.com">
      <button id="addSiteBtn" style="margin-top: 8px;">添加</button>
    </div>
    <div class="excluded-sites" id="excludedSites"></div>
  </div>

  <button id="saveBtn">保存设置</button>
  <span id="saveStatus"></span>

  <script src="popup.js"></script>
</body>
</html>
```

**Step 2: 创建 popup.js**

```javascript
document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  setupEventListeners();
});

function loadSettings() {
  chrome.storage.local.get(['apiUrl', 'apiKey', 'modelName', 'defaultMode', 'excludedSites'], (result) => {
    document.getElementById('apiUrl').value = result.apiUrl || '';
    document.getElementById('apiKey').value = result.apiKey || '';
    document.getElementById('modelName').value = result.modelName || 'gpt-3.5-turbo';
    document.getElementById('defaultMode').value = result.defaultMode || 'translated_only';
    renderExcludedSites(result.excludedSites || []);
  });
}

function setupEventListeners() {
  document.getElementById('saveBtn').addEventListener('click', saveSettings);
  document.getElementById('addSiteBtn').addEventListener('click', addExcludedSite);
  document.getElementById('newSite').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addExcludedSite();
  });
}

function saveSettings() {
  const settings = {
    apiUrl: document.getElementById('apiUrl').value,
    apiKey: document.getElementById('apiKey').value,
    modelName: document.getElementById('modelName').value,
    defaultMode: document.getElementById('defaultMode').value
  };

  chrome.storage.local.get(['excludedSites'], (result) => {
    settings.excludedSites = result.excludedSites || [];
    chrome.storage.local.set(settings, () => {
      showStatus('保存成功！');
      setTimeout(() => showStatus(''), 2000);
    });
  });
}

function addExcludedSite() {
  const input = document.getElementById('newSite');
  const site = input.value.trim().toLowerCase();
  if (!site) return;

  chrome.storage.local.get(['excludedSites'], (result) => {
    const sites = result.excludedSites || [];
    if (!sites.includes(site)) {
      sites.push(site);
      chrome.storage.local.set({ excludedSites: sites }, () => {
        renderExcludedSites(sites);
        input.value = '';
      });
    }
  });
}

function removeExcludedSite(site) {
  chrome.storage.local.get(['excludedSites'], (result) => {
    const sites = (result.excludedSites || []).filter(s => s !== site);
    chrome.storage.local.set({ excludedSites: sites }, () => {
      renderExcludedSites(sites);
    });
  });
}

function renderExcludedSites(sites) {
  const container = document.getElementById('excludedSites');
  container.innerHTML = sites.map(site =>
    `<span class="site-tag">${site}<span onclick="removeExcludedSite('${site}')">×</span></span>`
  ).join('');
}

function showStatus(message) {
  document.getElementById('saveStatus').textContent = message;
}
```

**Step 3: Commit**

```bash
git add popup.html popup.js
git commit -m "feat: 实现弹出式设置面板"
```

---

## Task 3: 实现 Background Script

**Files:**
- Modify: `background.js`

**Step 1: 创建 background.js**

```javascript
// 创建右键菜单
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'translatePageTranslatedOnly',
    title: '翻译整页（仅译文）',
    contexts: ['page']
  });

  chrome.contextMenus.create({
    id: 'translatePageParallel',
    title: '翻译整页（分段对照）',
    contexts: ['page']
  });
});

// 处理右键菜单点击
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'translatePageTranslatedOnly') {
    translatePage(tab.id, 'translated_only');
  } else if (info.menuItemId === 'translatePageParallel') {
    translatePage(tab.id, 'parallel');
  }
});

// 翻译整页
async function translatePage(tabId, mode) {
  // 获取配置
  const config = await chrome.storage.local.get(['apiUrl', 'apiKey', 'modelName']);

  if (!config.apiUrl) {
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '请先在插件设置中配置 API' });
    return;
  }

  // 获取页面内容
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => document.body.innerText
  });

  const text = results[0].result;
  if (!text || text.trim().length < 10) {
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '页面内容为空或无法提取' });
    return;
  }

  // 调用 API 翻译
  try {
    const translated = await callTranslationAPI(config, text, mode);

    // 发送翻译结果到 content script
    chrome.tabs.sendMessage(tabId, {
      type: 'translated',
      translatedText: translated,
      mode: mode
    });
  } catch (error) {
    chrome.tabs.sendMessage(tabId, { type: 'error', message: error.message });
  }
}

// 调用 LLM API
async function callTranslationAPI(config, text, mode) {
  const prompt = mode === 'translated_only'
    ? `请将以下英文翻译成中文，只返回翻译结果，不要有任何额外内容:\n\n${text}`
    : `请将以下英文翻译成中文。保持原文和译文交替显示的格式，每段原文后面跟对应译文。用分隔线区分不同段落:\n\n${text}`;

  const response = await fetch(config.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.modelName || 'gpt-3.5-turbo',
      messages: [
        { role: 'user', content: prompt }
      ],
      max_tokens: 4000
    })
  });

  if (!response.ok) {
    throw new Error(`API 请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

// 处理来自 content script 的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'translate') {
    translateSelectedText(sender.tab.id, request.text)
      .then(result => sendResponse({ success: true, result }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (request.type === 'getPhonetic') {
    getPhonetic(request.word)
      .then(result => sendResponse({ success: true, result }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
});

// 翻译选中文本
async function translateSelectedText(tabId, text) {
  const config = await chrome.storage.local.get(['apiUrl', 'apiKey', 'modelName']);

  if (!config.apiUrl) {
    throw new Error('请先配置 API');
  }

  const prompt = `请翻译以下内容为中文，给出翻译和音标（如果有）:\n\n${text}`;

  const response = await fetch(config.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.modelName || 'gpt-3.5-turbo',
      messages: [
        { role: 'user', content: prompt }
      ],
      max_tokens: 500
    })
  });

  if (!response.ok) {
    throw new Error(`API 请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

// 获取音标（使用免费字典 API）
async function getPhonetic(word) {
  try {
    const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`);
    if (!response.ok) {
      return null;
    }
    const data = await response.json();
    if (data && data[0]) {
      const phonetic = data[0].phonetic || (data[0].phonetics && data[0].phonetics.find(p => p.text));
      const audio = data[0].phonetics && data[0].phonetics.find(p => p.audio);
      return {
        phonetic: phonetic ? phonetic.text : null,
        audio: audio ? audio.audio : null
      };
    }
    return null;
  } catch {
    return null;
  }
}
```

**Step 2: Commit**

```bash
git add background.js
git commit -m "feat: 实现 Background Script"
```

---

## Task 4: 实现 Content Script（取词翻译 + 悬浮弹窗）

**Files:**
- Modify: `content.js`
- Modify: `styles.css`

**Step 1: 创建 content.js**

```javascript
// 检查当前网站是否在排除列表中
async function isSiteExcluded() {
  const result = await chrome.storage.local.get(['excludedSites']);
  const excludedSites = result.excludedSites || [];
  const currentHost = window.location.hostname.toLowerCase();
  return excludedSites.some(site => currentHost.includes(site));
}

// 创建悬浮弹窗
function createPopup() {
  const popup = document.createElement('div');
  popup.id = 'ai-translator-popup';
  popup.innerHTML = `
    <div class="popup-content">
      <div class="popup-header">
        <span class="original-text"></span>
        <button class="close-btn">&times;</button>
      </div>
      <div class="popup-body">
        <div class="phonetic"></div>
        <div class="translation"></div>
      </div>
    </div>
  `;
  document.body.appendChild(popup);

  popup.querySelector('.close-btn').addEventListener('click', () => {
    popup.classList.remove('visible');
  });

  return popup;
}

// 显示翻译结果
function showTranslation(original, phonetic, translation) {
  let popup = document.getElementById('ai-translator-popup');
  if (!popup) {
    popup = createPopup();
  }

  popup.querySelector('.original-text').textContent = original;
  popup.querySelector('.phonetic').textContent = phonetic || '';
  popup.querySelector('.translation').textContent = translation;

  popup.classList.add('visible');
}

// 隐藏弹窗
function hidePopup() {
  const popup = document.getElementById('ai-translator-popup');
  if (popup) {
    popup.classList.remove('visible');
  }
}

// 获取选中的文本
function getSelectedText() {
  const selection = window.getSelection();
  const text = selection.toString().trim();
  return text.length > 0 && text.length < 200 ? text : null;
}

// 处理文本选择
async function handleTextSelection() {
  if (await isSiteExcluded()) return;

  const text = getSelectedText();
  if (!text) {
    hidePopup();
    return;
  }

  // 发送翻译请求
  chrome.runtime.sendMessage({ type: 'translate', text }, async (response) => {
    if (response && response.success) {
      // 获取音标
      let phonetic = '';
      const word = text.split(/\s+/)[0].replace(/[^a-zA-Z]/g, '');
      if (word && word.length > 1) {
        try {
          const phoneticResult = await chrome.runtime.sendMessage({
            type: 'getPhonetic',
            word: word
          });
          if (phoneticResult && phoneticResult.success && phoneticResult.result) {
            phonetic = phoneticResult.result.phonetic || '';
          }
        } catch (e) {
          console.log('获取音标失败', e);
        }
      }

      showTranslation(text, phonetic, response.result);
    } else if (response && !response.success) {
      showTranslation(text, '', response.error);
    }
  });
}

// 处理整页翻译结果
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'translated') {
    applyPageTranslation(message.translatedText, message.mode);
  } else if (message.type === 'error') {
    alert(message.message);
  }
});

// 应用整页翻译
function applyPageTranslation(translatedText, mode) {
  if (mode === 'translated_only') {
    // 仅显示译文
    document.body.innerHTML = `<div style="padding: 20px; font-size: 16px; line-height: 1.8;">${translatedText}</div>`;
  } else {
    // 分段对照
    const paragraphs = translatedText.split('\n---\n');
    let html = '<div style="padding: 20px; font-size: 16px; line-height: 1.8;">';

    paragraphs.forEach(p => {
      const lines = p.split('\n');
      lines.forEach(line => {
        if (line.trim()) {
          html += `<p>${line}</p>`;
        }
      });
    });

    html += '</div>';
    document.body.innerHTML = html;
  }

  // 添加恢复按钮
  addRestoreButton();
}

// 添加恢复按钮
function addRestoreButton() {
  const btn = document.createElement('button');
  btn.id = 'ai-translator-restore';
  btn.textContent = '恢复原文';
  btn.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    z-index: 999999;
    padding: 10px 20px;
    background: #4CAF50;
    color: white;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 14px;
  `;
  btn.addEventListener('click', () => {
    window.location.reload();
  });
  document.body.appendChild(btn);
}

// 初始化
document.addEventListener('mouseup', (e) => {
  // 延迟执行，确保选中文本已经确定
  setTimeout(handleTextSelection, 100);
});

// 点击其他地方关闭弹窗
document.addEventListener('mousedown', (e) => {
  const popup = document.getElementById('ai-translator-popup');
  if (popup && !popup.contains(e.target)) {
    popup.classList.remove('visible');
  }
});
```

**Step 2: 创建 styles.css**

```css
#ai-translator-popup {
  display: none;
  position: absolute;
  z-index: 2147483647;
  background: white;
  border-radius: 8px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  min-width: 200px;
  max-width: 400px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

#ai-translator-popup.visible {
  display: block;
}

.popup-content {
  padding: 0;
}

.popup-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 15px;
  background: #f5f5f5;
  border-bottom: 1px solid #eee;
  border-radius: 8px 8px 0 0;
}

.original-text {
  font-weight: 600;
  color: #333;
  font-size: 14px;
}

.close-btn {
  background: none;
  border: none;
  font-size: 20px;
  color: #999;
  cursor: pointer;
  padding: 0;
  line-height: 1;
}

.close-btn:hover {
  color: #333;
}

.popup-body {
  padding: 15px;
}

.phonetic {
  color: #666;
  font-size: 13px;
  margin-bottom: 8px;
  font-style: italic;
}

.translation {
  color: #333;
  font-size: 14px;
  line-height: 1.5;
}
```

**Step 3: Commit**

```bash
git add content.js styles.css
git commit -m "feat: 实现取词翻译和悬浮弹窗"
```

---

## Task 5: 创建插件图标

**Files:**
- Create: `icons/icon16.png`
- Create: `icons/icon48.png`
- Create: `icons/icon128.png`

**Step 1: 创建图标目录**

```bash
mkdir -p icons
```

**Step 2: 创建简单的 SVG 图标（可转换为 PNG）**

创建图标文件或使用占位符。

**Step 3: Commit**

```bash
git add icons/
git commit -m "feat: 添加插件图标"
```

---

## Task 6: 测试和加载插件

**Step 1: 在 Chrome 中加载插件**

1. 打开 Chrome，访问 `chrome://extensions/`
2. 开启"开发者模式"
3. 点击"加载已解压的扩展程序"
4. 选择插件目录

**Step 2: 测试各功能**

- 测试设置面板保存配置
- 测试取词翻译功能
- 测试右键菜单翻译整页
- 测试排除网站功能

**Step 3: Commit**

```bash
git add .
git commit -m "test: 完成功能测试"
```

---

## 实施计划完成

计划已保存到 `docs/plans/2026-03-05-ai-translator-implementation.md`
