// 日志功能
const Logger = {
  logs: [],

  add(level, message, data = null) {
    const log = {
      time: new Date().toISOString(),
      level,
      message,
      data
    };
    this.logs.unshift(log);
    // 只保留最近100条日志
    if (this.logs.length > 100) {
      this.logs.pop();
    }
    // 保存到存储
    chrome.storage.local.set({ translationLogs: this.logs });
    console.log(`[${level}] ${message}`, data || '');
  },

  info(message, data) { this.add('INFO', message, data); },
  error(message, data) { this.add('ERROR', message, data); },
  warn(message, data) { this.add('WARN', message, data); },

  async get() {
    const result = await chrome.storage.local.get(['translationLogs']);
    return result.translationLogs || [];
  },

  async clear() {
    this.logs = [];
    await chrome.storage.local.set({ translationLogs: [] });
  },

  // 保存日志到文件（下载）
  async saveToFile() {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `translation_log_${timestamp}.json`;
    const content = JSON.stringify(this.logs, null, 2);

    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    chrome.downloads.download({
      url: url,
      filename: filename,
      saveAs: false,
      conflictAction: 'overwrite'
    }, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.error('保存日志失败:', chrome.runtime.lastError);
      }
    });
  }
};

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

  Logger.info('插件已安装');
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

  // 获取页面内容
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => document.body.innerText
  });

  const text = results[0].result;
  if (!text || text.trim().length < 10) {
    Logger.error('页面内容为空');
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '页面内容为空或无法提取' });
    return;
  }

  // 调用 API 翻译
  try {
    Logger.info('调用API翻译', { textLength: text.length });
    const translated = await callTranslationAPI(model, text, mode);
    Logger.info('翻译成功', { resultLength: translated.length });

    // 保存日志到文件
    
    // 发送翻译结果到 content script
    chrome.tabs.sendMessage(tabId, {
      type: 'translated',
      translatedText: translated,
      mode: mode
    });
  } catch (error) {
    Logger.error('翻译失败', { error: error.message, stack: error.stack });
    // 保存日志到文件
        chrome.tabs.sendMessage(tabId, { type: 'error', message: error.message });
  }
}

// 根据模型类型调用不同的 API
async function callTranslationAPI(model, text, mode) {
  const prompt = mode === 'translated_only'
    ? `请将以下英文翻译成中文，只返回翻译结果，不要有任何额外内容:\n\n${text}`
    : `请将以下英文翻译成中文。保持原文和译文交替显示的格式，每段原文后面跟对应译文。用分隔线区分不同段落:\n\n${text}`;

  Logger.info('准备调用API', { type: model.type, modelId: model.modelId });
  Logger.info('进入switch', { type: model.type });

  switch (model.type) {
    case 'openai':
      Logger.info('选择openai');
      return await callOpenAI(model, prompt);
    case 'zhipu':
      Logger.info('选择zhipu');
      return await callZhipu(model, prompt);
    case 'anthropic':
      Logger.info('选择anthropic');
      return await callAnthropic(model, prompt);
    case 'minimax':
      Logger.info('选择minimax');
      return await callMinimax(model, prompt);
    case 'custom':
    default:
      Logger.info('选择custom');
      return await callCustomAPI(model, prompt);
  }
}

// OpenAI API 调用
async function callOpenAI(model, prompt) {
  const requestBody = {
    model: model.modelId,
    messages: [
      { role: 'user', content: prompt }
    ],
    max_tokens: 4000
  };

  Logger.info('OpenAI请求', { url: model.apiUrl, body: requestBody });

  const response = await fetch(model.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${model.apiKey}`
    },
    body: JSON.stringify(requestBody)
  });

  Logger.info('OpenAI响应状态', { status: response.status, statusText: response.statusText });

  if (!response.ok) {
    const errorText = await response.text();
    Logger.error('OpenAI请求失败', { status: response.status, error: errorText });
    throw new Error(`API 请求失败: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  Logger.info('OpenAI响应数据', { data });
  return data.choices[0].message.content;
}

// 智谱 API 调用
async function callZhipu(model, prompt) {
  Logger.info('智谱API请求', { url: model.apiUrl, model: model.modelId });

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

  Logger.info('智谱API响应状态', { status: response.status, statusText: response.statusText });

  if (!response.ok) {
    const errorText = await response.text();
    Logger.error('智谱API请求失败', { status: response.status, error: errorText });
    throw new Error(`API 请求失败: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  Logger.info('智谱API响应数据', { data });
  return data.choices[0].message.content;
}

// MiniMax API 调用
async function callMinimax(model, prompt) {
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
    const errorText = await response.text();
    Logger.error('MiniMax API请求失败', { status: response.status, error: errorText });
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
    const errorText = await response.text();
    Logger.error('Anthropic API请求失败', { status: response.status, error: errorText });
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
    const errorText = await response.text();
    Logger.error('自定义API请求失败', { status: response.status, error: errorText });
    throw new Error(`API 请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

// 处理来自 content script 的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'translate') {
    Logger.info('收到翻译请求', { text: request.text });
    translateSelectedText(sender.tab.id, request.text)
      .then(async result => {
                sendResponse({ success: true, result });
      })
      .catch(async error => {
        Logger.error('翻译失败', { error: error.message });
                sendResponse({ success: false, error: error.message });
      });
    return true;
  }

  if (request.type === 'getPhonetic') {
    getPhonetic(request.word)
      .then(result => sendResponse({ success: true, result }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (request.type === 'getLogs') {
    Logger.get().then(logs => sendResponse({ success: true, logs }));
    return true;
  }

  if (request.type === 'clearLogs') {
    Logger.clear().then(() => sendResponse({ success: true }));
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

  Logger.info('翻译选中文本', { model: model.name, text });

  const prompt = `请翻译以下内容为中文，给出翻译和音标（如果有）:\n\n${text}`;

  // 根据不同模型类型调用
  switch (model.type) {
    case 'openai':
      return await callOpenAI(model, prompt);
    case 'zhipu':
      return await callZhipu(model, prompt);
    case 'anthropic':
      return await callAnthropic(model, prompt);
    case 'minimax':
      return await callMinimax(model, prompt);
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
