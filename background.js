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
