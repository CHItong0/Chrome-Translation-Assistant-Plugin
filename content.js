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
function showTranslation(original, phonetic, translation, showOriginal = false) {
  let popup = document.getElementById('ai-translator-popup');
  if (!popup) {
    popup = createPopup();
  }

  // 根据参数决定是否显示原文
  if (showOriginal) {
    popup.querySelector('.original-text').textContent = original;
    popup.querySelector('.original-text').style.display = 'block';
  } else {
    popup.querySelector('.original-text').style.display = 'none';
  }
  popup.querySelector('.phonetic').textContent = phonetic || '';
  popup.querySelector('.translation').textContent = translation;

  // 设置弹窗位置在页面顶部居中
  popup.style.position = 'fixed';
  popup.style.left = '50%';
  popup.style.transform = 'translateX(-50%)';
  popup.style.top = '20px';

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
  console.log('[AI翻译] handleTextSelection 被调用');

  if (await isSiteExcluded()) {
    console.log('[AI翻译] 网站被排除');
    return;
  }

  const text = getSelectedText();
  console.log('[AI翻译] 选中文本:', text);
  if (!text) {
    hidePopup();
    return;
  }

  // 发送翻译请求
  console.log('[AI翻译] 发送翻译请求');
  chrome.runtime.sendMessage({ type: 'translate', text }, async (response) => {
    console.log('[AI翻译] 收到响应:', response);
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
    // 使用传入的节点索引映射来匹配元素
    applyPageTranslation(message.translatedSegments, message.nodeIndexMap, message.mode);
  } else if (message.type === 'selectionTranslated') {
    // 右键菜单翻译结果显示在弹窗中
    showTranslation(message.text, '', message.translation);
  } else if (message.type === 'error') {
    alert(message.message);
  }
});

// 获取需要翻译的文本节点（保守方案：只获取主要文本标签，按页面顺序）
function getTextNodes() {
  // 主要文本标签列表（移除span避免重复）
  const textTags = [
    'p', 'div', 'li', 'td', 'th',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'article', 'section', 'main', 'blockquote'
  ];

  const selector = textTags.join(',');
  // querySelectorAll 已按文档顺序返回
  const elements = Array.from(document.querySelectorAll(selector));

  const nodes = [];
  const seen = new Set();

  for (const el of elements) {
    if (el.offsetParent !== null && !seen.has(el)) {
      const text = el.textContent.trim();
      if (text.length > 0) {
        // 检查是否已被父元素处理过
        let parentProcessed = false;
        let parent = el.parentElement;
        while (parent) {
          if (seen.has(parent)) {
            parentProcessed = true;
            break;
          }
          parent = parent.parentElement;
        }
        if (!parentProcessed) {
          nodes.push({
            element: el,
            originalText: text
          });
          seen.add(el);
        }
      }
    }
  }

  return nodes;
}

// 应用整页翻译
let originalTexts = []; // 保存原文
let savedNodeIndexMap = []; // 保存节点索引映射

function applyPageTranslation(translatedSegments, nodeIndexMap, mode) {
  // 使用传入的节点索引映射来获取元素
  const textNodes = getTextNodesWithIndices(nodeIndexMap);
  // 保存 innerHTML 以便恢复（包括对照模式）
  originalTexts = textNodes.map(node => node.element.innerHTML);
  savedNodeIndexMap = nodeIndexMap;

  if (mode === 'translated_only') {
    // 替换原文模式 - 保持页面结构，替换文本内容
    textNodes.forEach((node, index) => {
      if (translatedSegments[index]) {
        node.element.textContent = translatedSegments[index];
      }
    });
  } else if (mode === 'parallel') {
    // 对照翻译模式 - 在原文标签内显示译文
    textNodes.forEach((node, index) => {
      if (translatedSegments[index]) {
        // 保存原文，设置为双语显示
        const original = node.element.innerHTML;
        const translation = translatedSegments[index];
        // 用换行+特殊样式显示译文
        node.element.innerHTML = `<span class="ai-original-text">${original}</span><br><span class="ai-translated-text" style="display:block; margin-top:4px; padding:4px 8px; background:rgba(76,175,80,0.1); border-left:3px solid #4CAF50; color:#2E7D32; font-size:0.9em;">${translation}</span>`;
      }
    });
  }

  // 添加恢复按钮
  addRestoreButton();
}

// 根据索引映射获取文本节点
function getTextNodesWithIndices(nodeIndexMap) {
  const textTags = [
    'p', 'div', 'li', 'td', 'th',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'article', 'section', 'main', 'blockquote'
  ];

  const selector = textTags.join(',');
  const elements = Array.from(document.querySelectorAll(selector));

  // 使用 Set 提高查找效率
  const indexSet = nodeIndexMap ? new Set(nodeIndexMap) : null;

  const nodes = [];
  const seen = new Set();
  let currentIndex = 0;

  for (const el of elements) {
    if (el.offsetParent !== null && !seen.has(el)) {
      const text = el.textContent.trim();
      if (text.length > 0) {
        // 检查是否已被父元素处理过
        let parentProcessed = false;
        let parent = el.parentElement;
        while (parent) {
          if (seen.has(parent)) {
            parentProcessed = true;
            break;
          }
          parent = parent.parentElement;
        }
        if (!parentProcessed) {
          // 检查这个元素是否在索引映射中
          if (indexSet && indexSet.has(currentIndex)) {
            nodes.push({
              element: el,
              originalText: text
            });
          }
          seen.add(el);
          currentIndex++;
        }
      }
    }
  }

  return nodes;
}

// 添加恢复按钮
function addRestoreButton() {
  // 移除已存在的按钮
  const existingBtn = document.getElementById('ai-translator-restore');
  if (existingBtn) existingBtn.remove();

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
    box-shadow: 0 2px 10px rgba(0,0,0,0.2);
  `;
  btn.addEventListener('click', restoreOriginal);
  document.body.appendChild(btn);
}

// 恢复原文
function restoreOriginal() {
  const textNodes = getTextNodesWithIndices(savedNodeIndexMap);
  textNodes.forEach((node, index) => {
    if (originalTexts[index]) {
      // 检查是否是双语模式（包含 ai-original-text span）
      const originalSpan = node.element.querySelector('.ai-original-text');
      if (originalSpan) {
        // 双语模式，恢复原文
        node.element.innerHTML = originalTexts[index];
      } else {
        // 替换模式，直接恢复文本
        node.element.textContent = originalTexts[index];
      }
    }
  });

  // 移除恢复按钮
  const btn = document.getElementById('ai-translator-restore');
  if (btn) btn.remove();

  originalTexts = [];
  savedNodeIndexMap = [];
}

// 点击其他地方关闭弹窗
document.addEventListener('mousedown', (e) => {
  const popup = document.getElementById('ai-translator-popup');
  if (popup && !popup.contains(e.target)) {
    popup.classList.remove('visible');
  }
});
