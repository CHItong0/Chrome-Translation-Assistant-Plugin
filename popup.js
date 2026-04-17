const { MESSAGE_TYPES, STORAGE_KEYS } = globalThis.AI_TRANSLATOR_SHARED;

const MODE_LABELS = {
  translated_only: '仅显示译文',
  parallel: '分段对照'
};

let currentModels = [];
let statusTimer = null;

document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  void loadSettings();
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

function storageGet(keys) {
  return new Promise(resolve => chrome.storage.local.get(keys, resolve));
}

function storageSet(value) {
  return new Promise(resolve => chrome.storage.local.set(value, resolve));
}

function queryTabs(queryInfo) {
  return new Promise(resolve => chrome.tabs.query(queryInfo, resolve));
}

function sendRuntimeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, response => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      resolve(response);
    });
  });
}

function getActiveModel() {
  return currentModels.find(model => model.enabled) || null;
}

async function loadSettings() {
  const result = await storageGet([
    STORAGE_KEYS.MODELS,
    STORAGE_KEYS.DEFAULT_MODE
  ]);

  currentModels = Array.isArray(result[STORAGE_KEYS.MODELS]) ? result[STORAGE_KEYS.MODELS] : [];
  document.getElementById('defaultMode').value = result[STORAGE_KEYS.DEFAULT_MODE] || 'translated_only';
  renderModelSelect();
  updateSummary();
}

function setupEventListeners() {
  document.getElementById('activeModelSelect').addEventListener('change', () => void setActiveModel());
  document.getElementById('defaultMode').addEventListener('change', () => void saveDefaultMode());
  document.getElementById('translatePageBtn').addEventListener('click', () => void translateCurrentPage());
  document.getElementById('openSettingsBtn').addEventListener('click', openOptionsPage);
  document.getElementById('viewLogsBtn').addEventListener('click', () => void toggleLogViewer());
}

function renderModelSelect() {
  const select = document.getElementById('activeModelSelect');
  if (currentModels.length === 0) {
    select.innerHTML = '<option value="">暂无可用模型，请先进入页面配置添加</option>';
    select.disabled = true;
    return;
  }

  const activeModel = getActiveModel();
  select.innerHTML = currentModels.map(model => `
    <option value="${escapeHtml(model.id)}" ${activeModel?.id === model.id ? 'selected' : ''}>
      ${escapeHtml(model.name)} · ${escapeHtml(model.modelId || model.type)}
    </option>
  `).join('');
  select.disabled = false;
}

async function setActiveModel() {
  const selectedId = document.getElementById('activeModelSelect').value;
  currentModels = currentModels.map(model => ({
    ...model,
    enabled: model.id === selectedId
  }));
  await storageSet({ [STORAGE_KEYS.MODELS]: currentModels });
  updateSummary();
  showStatus('当前模型已更新');
}

async function saveDefaultMode() {
  const mode = document.getElementById('defaultMode').value;
  await storageSet({ [STORAGE_KEYS.DEFAULT_MODE]: mode });
  updateSummary();
  showStatus('默认整页翻译模式已更新');
}

function updateSummary() {
  const activeModel = getActiveModel();
  const translateButton = document.getElementById('translatePageBtn');
  const activeModelBadge = document.getElementById('activeModelBadge');
  const modeBadge = document.getElementById('modeBadge');
  const quickHint = document.getElementById('quickHint');
  const mode = document.getElementById('defaultMode').value;

  modeBadge.textContent = `模式：${MODE_LABELS[mode] || '未设置'}`;

  if (activeModel) {
    activeModelBadge.textContent = `模型：${activeModel.name}`;
    translateButton.disabled = false;
    quickHint.textContent = '详细模型配置、站点规则和日志开关请到页面配置中完成。';
  } else {
    activeModelBadge.textContent = '未启用模型';
    translateButton.disabled = true;
    quickHint.textContent = '当前没有启用模型，请先进入页面配置启用一个模型。';
  }
}

function showStatus(message) {
  const statusNode = document.getElementById('saveStatus');
  statusNode.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusNode.textContent = '';
  }, 2200);
}

async function translateCurrentPage() {
  const [activeTab] = await queryTabs({ active: true, currentWindow: true });
  if (!activeTab || activeTab.id === undefined) {
    showStatus('未找到当前标签页');
    return;
  }

  try {
    const response = await sendRuntimeMessage({
      type: MESSAGE_TYPES.TRANSLATE_PAGE_REQUESTED,
      tabId: activeTab.id,
      mode: document.getElementById('defaultMode').value
    });

    if (response?.success) {
      const translatedCount = typeof response.translatedCount === 'number' ? `，共 ${response.translatedCount} 段` : '';
      showStatus(`已触发翻译${translatedCount}`);
    } else {
      showStatus(response?.error || '翻译请求失败');
    }
  } catch {
    showStatus('翻译请求发送失败');
  }
}

function openOptionsPage() {
  chrome.runtime.openOptionsPage();
}

async function toggleLogViewer() {
  const result = await storageGet([STORAGE_KEYS.LOGS]);
  const logs = result[STORAGE_KEYS.LOGS] || [];
  const viewer = document.getElementById('logViewer');
  const button = document.getElementById('viewLogsBtn');

  if (logs.length === 0) {
    viewer.innerHTML = '<div style="color:#b7c5bb;">暂无日志</div>';
  } else {
    viewer.innerHTML = logs.map(log => {
      const levelClass = log.level === 'ERROR' ? 'error' : log.level === 'WARN' ? 'warn' : 'info';
      return `
        <div class="log-entry">
          <span class="log-time">${escapeHtml(log.time)}</span>
          <span class="log-level ${levelClass}">[${escapeHtml(log.level)}]</span>
          <span>${escapeHtml(log.message)}</span>
          ${log.data ? `<div class="log-data">${escapeHtml(JSON.stringify(log.data, null, 2))}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  const shouldOpen = viewer.style.display === 'none' || viewer.style.display === '';
  viewer.style.display = shouldOpen ? 'block' : 'none';
  button.textContent = shouldOpen ? '收起日志' : '日志';
}
