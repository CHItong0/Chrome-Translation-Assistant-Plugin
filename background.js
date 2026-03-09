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
    id: 'translateSelection',
    title: '翻译选中文字',
    contexts: ['selection']
  });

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
  if (info.menuItemId === 'translateSelection') {
    translateSelectionText(tab.id, info.selectionText);
  } else if (info.menuItemId === 'translatePageTranslatedOnly') {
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

  // 获取页面文本节点（按页面顺序）
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const textTags = ['p', 'div', 'li', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'article', 'section', 'main', 'blockquote'];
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
              // 返回索引和文本，用于在 content.js 中匹配对应元素
              nodes.push({
                index: nodes.length,
                text: text
              });
              seen.add(el);
            }
          }
        }
      }
      return nodes;
    }
  });

  const texts = results[0].result;
  if (!texts || texts.length === 0) {
    Logger.error('页面内容为空');
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '页面内容为空或无法提取' });
    return;
  }

  // 调用 API 翻译
  try {
    Logger.info('调用API翻译', { textCount: texts.length });
    // 只提取文本部分进行翻译
    const textOnly = texts.map(t => t.text);
    const translated = await callTranslationAPI(model, textOnly, mode);
    Logger.info('翻译成功', { resultCount: translated.length });

    // 保存日志到 file

    // 创建索引映射
    const nodeIndexMap = texts.map(t => t.index);

    // 发送翻译结果到 content script
    chrome.tabs.sendMessage(tabId, {
      type: 'translated',
      translatedSegments: translated,
      nodeIndexMap: nodeIndexMap,
      mode: mode
    });
  } catch (error) {
    Logger.error('翻译失败', { error: error.message, stack: error.stack });
    // 保存日志到文件
        chrome.tabs.sendMessage(tabId, { type: 'error', message: error.message });
  }
}

// 根据模型类型调用不同的 API
async function callTranslationAPI(model, texts, mode) {
  // texts 是字符串数组，用分隔符连接
  const text = texts.join('\n\n---\n\n');

  const prompt = mode === 'translated_only'
    ? `请将以下英文翻译成中文。只返回翻译结果，每段用换行分隔。保持段落的一一对应关系:\n\n${text}`
    : `请将以下英文翻译成中文。只返回翻译结果，每段用换行分隔。保持段落的一一对应关系:\n\n${text}`;

  Logger.info('准备调用API', {
    type: model.type,
    modelId: model.modelId,
    apiUrl: model.apiUrl,
    hasApiKey: !!model.apiKey,
    apiKeyPrefix: model.apiKey ? model.apiKey.substring(0, 10) : 'none'
  });
  Logger.info('进入switch', { type: model.type });

  let result;
  switch (model.type) {
    case 'openai':
      Logger.info('选择openai, 调用callOpenAI');
      result = await callOpenAI(model, prompt);
      break;
    case 'zhipu':
      Logger.info('选择zhipu, 调用callZhipu');
      result = await callZhipu(model, prompt);
      break;
    case 'anthropic':
      Logger.info('选择anthropic, 调用callAnthropic');
      result = await callAnthropic(model, prompt);
      break;
    case 'minimax':
      Logger.info('选择minimax, 调用callMinimax');
      result = await callMinimax(model, prompt);
      break;
    case 'custom':
    default:
      Logger.info('选择custom, 调用callCustomAPI');
      result = await callCustomAPI(model, prompt);
  }

  // 分割返回结果为数组
  const segments = result.split('\n\n---\n\n').map(s => s.trim()).filter(s => s.length > 0);
  return segments;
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
  Logger.info('智谱API请求', { url: model.apiUrl, model: model.modelId, apiKey: model.apiKey ? model.apiKey.substring(0, 20) + '...' : 'none' });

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

// 翻译选中文字（通过右键菜单）
async function translateSelectionText(tabId, text) {
  if (!text || text.trim().length === 0) {
    return;
  }

  const model = await getEnabledModel();

  if (!model) {
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '请先在插件设置中启用一个 AI 模型' });
    return;
  }

  if (!model.apiKey) {
    chrome.tabs.sendMessage(tabId, { type: 'error', message: '请先配置 API Key' });
    return;
  }

  Logger.info('翻译选中文字', { model: model.name, text });

  const prompt = `翻译以下内容，只返回翻译结果，不要多余内容：\n\n${text}`;

  try {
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
      default:
        result = await callCustomAPI(model, prompt);
    }

    chrome.tabs.sendMessage(tabId, {
      type: 'selectionTranslated',
      text: text,
      translation: result
    });
  } catch (error) {
    Logger.error('翻译选中文字失败', { error: error.message });
    chrome.tabs.sendMessage(tabId, { type: 'error', message: error.message });
  }
}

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

  const prompt = `翻译以下单词，只返回翻译结果和音标（如果有），不要多余内容。格式：翻译 / 音标\n\n${text}`;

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
