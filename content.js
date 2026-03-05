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
