# 整页翻译优化 - 实现计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 实现两种整页翻译模式：替换原文（保持页面结构替换文本）和对照翻译（在原文下方插入译文）

**Architecture:** 修改 content.js 中的整页翻译逻辑，遍历页面主要文本标签获取原文，替换为译文或插入译文

**Tech Stack:** Chrome Extension (Manifest V3), JavaScript

---

## Task 1: 修改 content.js - 获取文本节点函数

**Files:**
- Modify: `content.js:126-160`

**Step 1: 添加获取文本节点的函数**

在 `applyPageTranslation` 函数之前添加：

```javascript
// 获取需要翻译的文本节点（保守方案：只获取主要文本标签）
function getTextNodes() {
  // 主要文本标签列表
  const textTags = [
    'p', 'div', 'span', 'li', 'td', 'th',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'article', 'section', 'main', 'blockquote'
  ];

  const nodes = [];
  const selector = textTags.join(',');

  document.querySelectorAll(selector).forEach(el => {
    // 跳过隐藏元素
    if (el.offsetParent === null) return;
    // 跳过空元素
    const text = el.textContent.trim();
    if (text.length > 0) {
      nodes.push({
        element: el,
        originalText: text
      });
    }
  });

  return nodes;
}
```

**Step 2: 运行测试**

由于是前端代码，无法直接运行测试，需要手动在浏览器中验证。

---

## Task 2: 修改 content.js - 替换原文模式

**Files:**
- Modify: `content.js:129-160`

**Step 1: 修改 applyPageTranslation 函数**

替换原有的 `applyPageTranslation` 函数：

```javascript
let originalTexts = []; // 保存原文

function applyPageTranslation(translatedSegments, mode) {
  const textNodes = getTextNodes();
  originalTexts = textNodes.map(node => node.originalText);

  if (mode === 'translated_only') {
    // 替换原文模式 - 保持页面结构，替换文本内容
    textNodes.forEach((node, index) => {
      if (translatedSegments[index]) {
        node.element.textContent = translatedSegments[index];
      }
    });
  } else if (mode === 'parallel') {
    // 对照翻译模式 - 在原文下方插入译文
    textNodes.forEach((node, index) => {
      if (translatedSegments[index]) {
        // 创建译文容器
        const translationDiv = document.createElement('div');
        translationDiv.className = 'ai-translation-parallel';
        translationDiv.style.cssText = `
          margin-top: 8px;
          padding: 10px;
          background: #f5f5f5;
          border-left: 3px solid #4CAF50;
          font-size: 14px;
          color: #333;
          line-height: 1.6;
        `;
        translationDiv.textContent = translatedSegments[index];

        // 插入到原文元素后面
        node.element.parentNode.insertBefore(
          translationDiv,
          node.element.nextSibling
        );
      }
    });
  }

  // 添加恢复按钮
  addRestoreButton();
}
```

**Step 2: 测试验证**

需要在浏览器中测试两种模式是否正常工作。

---

## Task 3: 修改 content.js - 恢复原文功能

**Files:**
- Modify: `content.js:189-196`

**Step 1: 修改 restoreOriginal 函数**

```javascript
function restoreOriginal() {
  const textNodes = getTextNodes();
  textNodes.forEach((node, index) => {
    if (originalTexts[index]) {
      node.element.textContent = originalTexts[index];
    }
  });

  // 移除译文元素（对照模式的译文）
  document.querySelectorAll('.ai-translation-parallel').forEach(el => el.remove());

  // 移除恢复按钮
  const btn = document.getElementById('ai-translator-restore');
  if (btn) btn.remove();

  originalTexts = [];
}
```

---

## Task 4: 修改 background.js - 返回结构化翻译结果

**Files:**
- Modify: `background.js:120-152`

**Step 1: 修改 translatePage 函数**

修改获取页面内容和发送翻译结果的方式：

```javascript
// 翻译整页
async function translatePage(tabId, mode) {
  Logger.info('开始翻译整页', { mode });

  // 获取启用的模型
  const model = await getEnabledModel();

  if (!model) {
    Logger.error('未启用任何模型');
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '请先在插件设置中启用一个 AI 模型' });
    return;
  }

  if (!model.apiKey) {
    Logger.error('未配置API Key', { modelName: model.name });
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '请先配置 API Key' });
    return;
  }

  Logger.info('使用模型', { name: model.name, type: model.type, apiUrl: model.apiUrl });

  // 获取页面文本节点
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const textTags = ['p', 'div', 'span', 'li', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'article', 'section', 'main', 'blockquote'];
      const nodes = [];
      textTags.forEach(tag => {
        document.querySelectorAll(tag).forEach(el => {
          if (el.offsetParent !== null) {
            const text = el.textContent.trim();
            if (text.length > 0) {
              nodes.push(text);
            }
          }
        });
      });
      return nodes;
    }
  });

  const texts = results[0].result;
  if (!texts || texts.length === 0) {
    Logger.error('页面内容为空');
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '页面内容为空或无法提取' });
    return;
  }

  Logger.info('获取到文本节点', { count: texts.length });

  // 调用 API 翻译
  try {
    const translated = await callTranslationAPI(model, texts, mode);
    Logger.info('翻译成功', { resultLength: translated.length });

    // 发送翻译结果到 content script
    chrome.tabs.sendMessage(tabId, {
      type: 'translated',
      translatedSegments: translated,
      mode: mode
    });
  } catch (error) {
    Logger.error('翻译失败', { error: error.message, stack: error.stack });
    chrome.tabs.sendMessage(tabId, { type: 'error', message: error.message });
  }
}
```

---

## Task 5: 修改 background.js - API 调用返回数组

**Files:**
- Modify: `background.js:155-187`

**Step 1: 修改 callTranslationAPI 函数**

```javascript
// 根据模型类型调用不同的 API
async function callTranslationAPI(model, texts, mode) {
  // texts 是字符串数组
  const text = texts.join('\n\n---\n\n');

  const prompt = mode === 'translated_only'
    ? `请将以下英文翻译成中文。只返回翻译结果，每段用换行分隔。保持段落的一一对应关系:\n\n${text}`
    : `请将以下英文翻译成中文。只返回翻译结果，每段用换行分隔。保持段落的一一对应关系:\n\n${text}`;

  Logger.info('准备调用API', {
    type: model.type,
    modelId: model.modelId,
    apiUrl: model.apiUrl,
    hasApiKey: !!model.apiKey,
    textCount: texts.length
  });

  let result;
  switch (model.type) {
    case 'openai':
      result = await callOpenAI(model, prompt);
      break;
    case 'zhipu':
      result = await callZhipu(model, prompt);
      break;
    case 'anthropic':
      result = await callAnthropic(model, prompt);
      break;
    case 'minimax':
      result = await callMinimax(model, prompt);
      break;
    case 'custom':
    default:
      result = await callCustomAPI(model, prompt);
  }

  // 分割返回结果为数组
  const segments = result.split('\n\n---\n\n').map(s => s.trim()).filter(s => s.length > 0);

  return segments;
}
```

---

## Task 6: 修改 content.js - 处理新的消息格式

**Files:**
- Modify: `content.js:114-125`

**Step 1: 修改消息监听器**

```javascript
// 处理整页翻译结果
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'translated') {
    applyPageTranslation(message.translatedSegments, message.mode);
  } else if (message.type === 'selectionTranslated') {
    // 右键菜单翻译结果显示在弹窗中
    showTranslation(message.text, '', message.translation);
  } else if (message.type === 'error') {
    alert(message.message);
  }
});
```

---

## Task 7: 测试验证

**Files:**
- 在浏览器中加载扩展并测试

**Step 1: 手动测试**

1. 打开一个英文网页
2. 右键点击，选择"翻译整页（仅译文）"
3. 验证页面文本被翻译，但布局保持不变
4. 点击"恢复原文"按钮
5. 再次右键，选择"翻译整页（分段对照）"
6. 验证译文出现在原文下方

