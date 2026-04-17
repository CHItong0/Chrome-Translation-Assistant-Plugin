importScripts(
  'shared/constants.js',
  'background/logger.js',
  'background/translation-api.js'
);

const {
  CONTENT_SCRIPT_FILES,
  MESSAGE_TYPES,
  STORAGE_KEYS,
  TRANSLATION_MODES
} = globalThis.AI_TRANSLATOR_SHARED;
const Logger = globalThis.AITranslatorLogger;
const { callTranslationAPI, translateText } = globalThis.AITranslatorApi;

const CONTEXT_MENU_IDS = {
  TRANSLATE_SELECTION: 'translateSelection',
  TRANSLATE_PAGE_DEFAULT: 'translatePageDefault',
  TRANSLATE_PAGE_TRANSLATED_ONLY: 'translatePageTranslatedOnly',
  TRANSLATE_PAGE_PARALLEL: 'translatePageParallel',
  OPEN_PAGE_SETTINGS: 'openPageSettings'
};

function sendMessageToTab(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, response => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        if (runtimeError.message === 'The message port closed before a response was received.') {
          resolve({ delivered: true, response: undefined });
          return;
        }

        reject(new Error(runtimeError.message));
        return;
      }

      resolve({ delivered: true, response });
    });
  });
}

function requestTabResponse(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, response => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      resolve(response);
    });
  });
}

async function ensureLatestPageTranslator(tabId) {
  try {
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ['styles.css']
    });
  } catch {
    // CSS may already exist; the content script refresh still matters more.
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    files: CONTENT_SCRIPT_FILES
  });
}

function createContextMenus() {
  chrome.contextMenus.create({
    id: CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
    title: '翻译选中文字',
    contexts: ['selection']
  }, () => {
    if (chrome.runtime.lastError) {
      Logger.warn('创建右键菜单失败', {
        id: CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
        error: chrome.runtime.lastError.message
      });
    }
  });

  chrome.contextMenus.create({
    id: CONTEXT_MENU_IDS.TRANSLATE_PAGE_DEFAULT,
    title: '翻译整页（使用默认模式）',
    contexts: ['page']
  }, () => {
    if (chrome.runtime.lastError) {
      Logger.warn('创建右键菜单失败', {
        id: CONTEXT_MENU_IDS.TRANSLATE_PAGE_DEFAULT,
        error: chrome.runtime.lastError.message
      });
    }
  });

  chrome.contextMenus.create({
    id: CONTEXT_MENU_IDS.TRANSLATE_PAGE_TRANSLATED_ONLY,
    title: '翻译整页（仅译文）',
    contexts: ['page']
  }, () => {
    if (chrome.runtime.lastError) {
      Logger.warn('创建右键菜单失败', {
        id: CONTEXT_MENU_IDS.TRANSLATE_PAGE_TRANSLATED_ONLY,
        error: chrome.runtime.lastError.message
      });
    }
  });

  chrome.contextMenus.create({
    id: CONTEXT_MENU_IDS.TRANSLATE_PAGE_PARALLEL,
    title: '翻译整页（分段对照）',
    contexts: ['page']
  }, () => {
    if (chrome.runtime.lastError) {
      Logger.warn('创建右键菜单失败', {
        id: CONTEXT_MENU_IDS.TRANSLATE_PAGE_PARALLEL,
        error: chrome.runtime.lastError.message
      });
    }
  });

  chrome.contextMenus.create({
    id: CONTEXT_MENU_IDS.OPEN_PAGE_SETTINGS,
    title: '页面配置',
    contexts: ['page']
  }, () => {
    if (chrome.runtime.lastError) {
      Logger.warn('创建右键菜单失败', {
        id: CONTEXT_MENU_IDS.OPEN_PAGE_SETTINGS,
        error: chrome.runtime.lastError.message
      });
    }
  });
}

function syncContextMenus(reason) {
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) {
      Logger.warn('清理右键菜单失败', {
        reason,
        error: chrome.runtime.lastError.message
      });
      return;
    }

    createContextMenus();
    Logger.info('右键菜单已同步', { reason });
  });
}

chrome.runtime.onInstalled.addListener(details => {
  syncContextMenus(`installed:${details.reason || 'unknown'}`);
});

chrome.runtime.onStartup.addListener(() => {
  syncContextMenus('startup');
});

syncContextMenus('worker_boot');

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab || tab.id === undefined) {
    return;
  }

  switch (info.menuItemId) {
    case CONTEXT_MENU_IDS.TRANSLATE_SELECTION:
      await translateSelectionText(tab.id, info.selectionText);
      break;
    case CONTEXT_MENU_IDS.TRANSLATE_PAGE_DEFAULT: {
      const result = await chrome.storage.local.get([STORAGE_KEYS.DEFAULT_MODE]);
      await translatePage(tab.id, result[STORAGE_KEYS.DEFAULT_MODE] || TRANSLATION_MODES.TRANSLATED_ONLY);
      break;
    }
    case CONTEXT_MENU_IDS.TRANSLATE_PAGE_TRANSLATED_ONLY:
      await translatePage(tab.id, TRANSLATION_MODES.TRANSLATED_ONLY);
      break;
    case CONTEXT_MENU_IDS.TRANSLATE_PAGE_PARALLEL:
      await translatePage(tab.id, TRANSLATION_MODES.PARALLEL);
      break;
    case CONTEXT_MENU_IDS.OPEN_PAGE_SETTINGS:
      chrome.runtime.openOptionsPage();
      break;
    default:
      break;
  }
});

async function getEnabledModel() {
  const result = await chrome.storage.local.get([STORAGE_KEYS.MODELS]);
  const models = result[STORAGE_KEYS.MODELS] || [];
  return models.find(model => model.enabled);
}

async function isUrlExcluded(url) {
  if (!url) {
    return false;
  }

  try {
    const host = new URL(url).hostname.toLowerCase();
    const result = await chrome.storage.local.get([STORAGE_KEYS.EXCLUDED_SITES]);
    const excludedSites = result[STORAGE_KEYS.EXCLUDED_SITES] || [];
    return excludedSites.some(site => {
      const normalizedSite = String(site).toLowerCase();
      return host === normalizedSite || host.endsWith(`.${normalizedSite}`);
    });
  } catch {
    return false;
  }
}

async function notifyTabError(tabId, message) {
  try {
    await sendMessageToTab(tabId, {
      type: MESSAGE_TYPES.ERROR,
      message
    });
  } catch {
    // Ignore delivery failures on unsupported pages.
  }
}

async function ensurePageTranslationReady(tabId) {
  try {
    await ensureLatestPageTranslator(tabId);
  } catch (error) {
    Logger.error('注入内容脚本失败', { error: error.message });
    throw new Error('当前页面不支持整页翻译，请刷新页面后重试');
  }
}

async function collectPageContent(tabId) {
  await ensurePageTranslationReady(tabId);
  const response = await requestTabResponse(tabId, {
    type: MESSAGE_TYPES.EXTRACT_PAGE_CONTENT
  });

  const nodes = Array.isArray(response?.nodes) ? response.nodes : [];
  if (nodes.length === 0) {
    throw new Error('页面内容为空或无法提取');
  }

  return nodes;
}

async function translatePage(tabId, mode) {
  Logger.info('开始翻译整页', { mode });

  try {
    const tab = await chrome.tabs.get(tabId);
    if (await isUrlExcluded(tab.url)) {
      throw new Error('当前网站在排除列表中');
    }

    const model = await getEnabledModel();
    if (!model) {
      throw new Error('请先在插件设置中启用一个 AI 模型');
    }

    if (!model.apiKey) {
      throw new Error('请先配置 API Key');
    }

    Logger.info('使用模型', {
      name: model.name,
      type: model.type,
      modelId: model.modelId
    });

    const textNodes = await collectPageContent(tabId);
    const translatedSegments = await callTranslationAPI(
      model,
      textNodes.map(node => node.text),
      mode
    );

    const applyResult = await requestTabResponse(tabId, {
      type: MESSAGE_TYPES.APPLY_PAGE_TRANSLATION,
      translatedSegments,
      nodeIndexMap: textNodes.map(node => node.index),
      mode
    });

    Logger.info('翻译成功', {
      resultCount: translatedSegments.length,
      appliedCount: applyResult?.appliedCount || translatedSegments.length
    });

    return {
      success: true,
      translatedCount: translatedSegments.length
    };
  } catch (error) {
    Logger.error('翻译失败', { error: error.message, stack: error.stack });
    await notifyTabError(tabId, error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

async function translateSelectionText(tabId, text) {
  if (!text || text.trim().length === 0) {
    return { success: false, error: '未选择文本' };
  }

  try {
    const tab = await chrome.tabs.get(tabId);
    if (await isUrlExcluded(tab.url)) {
      throw new Error('当前网站在排除列表中');
    }

    const model = await getEnabledModel();
    if (!model) {
      throw new Error('请先在插件设置中启用一个 AI 模型');
    }

    if (!model.apiKey) {
      throw new Error('请先配置 API Key');
    }

    Logger.info('翻译选中文字', {
      model: model.name,
      textLength: text.length
    });

    const translation = await translateText(
      model,
      `翻译以下内容，只返回翻译结果，不要多余内容：\n\n${text}`
    );

    await sendMessageToTab(tabId, {
      type: MESSAGE_TYPES.SELECTION_TRANSLATED,
      text,
      translation
    });

    return { success: true };
  } catch (error) {
    Logger.error('翻译选中文字失败', { error: error.message });
    await notifyTabError(tabId, error.message);
    return { success: false, error: error.message };
  }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === MESSAGE_TYPES.TRANSLATE_PAGE_REQUESTED) {
    translatePage(request.tabId, request.mode)
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (request.type === MESSAGE_TYPES.GET_LOGS) {
    Logger.get().then(logs => sendResponse({ success: true, logs }));
    return true;
  }

  if (request.type === MESSAGE_TYPES.CLEAR_LOGS) {
    Logger.clear().then(() => sendResponse({ success: true }));
    return true;
  }

  return false;
});
