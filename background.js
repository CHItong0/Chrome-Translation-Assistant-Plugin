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

// 获取当前启用的模型
async function getEnabledModel() {
  const result = await chrome.storage.local.get(['aiModels']);
  const models = result.aiModels || [];
  return models.find(m => m.enabled);
}

// 翻译整页
async function translatePage(tabId, mode) {
  // 获取启用的模型
  const model = await getEnabledModel();

  if (!model) {
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '请先在插件设置中启用一个 AI 模型' });
    return;
  }

  if (!model.apiKey) {
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '请先配置 API Key' });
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
    const translated = await callTranslationAPI(model, text, mode);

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

// 根据模型类型调用不同的 API
async function callTranslationAPI(model, text, mode) {
  const prompt = mode === 'translated_only'
    ? `请将以下英文翻译成中文，只返回翻译结果，不要有任何额外内容:\n\n${text}`
    : `请将以下英文翻译成中文。保持原文和译文交替显示的格式，每段原文后面跟对应译文。用分隔线区分不同段落:\n\n${text}`;

  switch (model.type) {
    case 'openai':
      return await callOpenAI(model, prompt);
    case 'zhipu':
      return await callZhipu(model, prompt);
    case 'anthropic':
      return await callAnthropic(model, prompt);
    case 'custom':
    default:
      return await callCustomAPI(model, prompt);
  }
}

// OpenAI API 调用
async function callOpenAI(model, prompt) {
  const response = await fetch(model.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${model.apiKey}`
    },
    body: JSON.stringify({
      model: model.modelId,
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

// 智谱 API 调用
async function callZhipu(model, prompt) {
  const response = await fetch(model.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `${model.apiKey}`
    },
    body: JSON.stringify({
      model: model.modelId,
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

// Anthropic (Claude) API 调用
async function callAnthropic(model, prompt) {
  const response = await fetch(model.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': model.apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: model.modelId,
      max_tokens: 4000,
      messages: [
        { role: 'user', content: prompt }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`API 请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.content[0].text;
}

// 自定义 API 调用（兼容 OpenAI 格式）
async function callCustomAPI(model, prompt) {
  const response = await fetch(model.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${model.apiKey}`
    },
    body: JSON.stringify({
      model: model.modelId,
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
  const model = await getEnabledModel();

  if (!model) {
    throw new Error('请先启用一个 AI 模型');
  }

  if (!model.apiKey) {
    throw new Error('请先配置 API Key');
  }

  const prompt = `请翻译以下内容为中文，给出翻译和音标（如果有）:\n\n${text}`;

  // 根据不同模型类型调用
  switch (model.type) {
    case 'openai':
      return await callOpenAI(model, prompt);
    case 'zhipu':
      return await callZhipu(model, prompt);
    case 'anthropic':
      return await callAnthropic(model, prompt);
    case 'custom':
    default:
      return await callCustomAPI(model, prompt);
  }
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
