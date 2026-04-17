const { STORAGE_KEYS } = globalThis.AI_TRANSLATOR_SHARED;

const DEFAULT_MODELS = [
  {
    id: 'default-chatgpt',
    name: 'ChatGPT',
    type: 'openai',
    apiUrl: 'https://api.openai.com/v1/chat/completions',
    apiKey: '',
    modelId: 'gpt-4o',
    enabled: false
  },
  {
    id: 'default-zhipu',
    name: '智谱GLM',
    type: 'zhipu',
    apiUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    apiKey: '',
    modelId: 'glm-4',
    enabled: false
  },
  {
    id: 'default-minimax',
    name: 'MiniMax',
    type: 'minimax',
    apiUrl: 'https://api.minimax.chat/v1/text/chatcompletion_v2',
    apiKey: '',
    modelId: 'abab6.5s-chat',
    enabled: false
  }
];

let currentModels = [];
let editingModelId = null;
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

function isModelFormOpen() {
  return editingModelId !== null || document.getElementById('modelForm').style.display === 'block';
}

async function readExcludedSites() {
  const result = await storageGet([STORAGE_KEYS.EXCLUDED_SITES]);
  return result[STORAGE_KEYS.EXCLUDED_SITES] || [];
}

async function loadSettings() {
  const result = await storageGet([
    STORAGE_KEYS.MODELS,
    STORAGE_KEYS.DEFAULT_MODE,
    STORAGE_KEYS.EXCLUDED_SITES,
    STORAGE_KEYS.DEBUG_LOGGING
  ]);

  currentModels = Array.isArray(result[STORAGE_KEYS.MODELS]) && result[STORAGE_KEYS.MODELS].length > 0
    ? result[STORAGE_KEYS.MODELS]
    : JSON.parse(JSON.stringify(DEFAULT_MODELS));

  document.getElementById('defaultMode').value = result[STORAGE_KEYS.DEFAULT_MODE] || 'translated_only';
  document.getElementById('debugLoggingEnabled').checked = Boolean(result[STORAGE_KEYS.DEBUG_LOGGING]);
  renderModels();
  renderExcludedSites(result[STORAGE_KEYS.EXCLUDED_SITES] || []);
}

function setupEventListeners() {
  document.getElementById('addModelBtn').addEventListener('click', showAddModelForm);
  document.getElementById('saveModelBtn').addEventListener('click', () => void saveModel());
  document.getElementById('cancelModelBtn').addEventListener('click', hideModelForm);
  document.getElementById('addSiteBtn').addEventListener('click', () => void addExcludedSite());
  document.getElementById('viewLogsBtn').addEventListener('click', () => void toggleLogViewer());
  document.getElementById('newSite').addEventListener('keypress', event => {
    if (event.key === 'Enter') {
      void addExcludedSite();
    }
  });
  document.getElementById('defaultMode').addEventListener('change', () => void saveUiSettings('默认翻译模式已更新'));
  document.getElementById('debugLoggingEnabled').addEventListener('change', () => void saveUiSettings('调试日志设置已更新'));
}

async function saveUiSettings(message = '设置已自动保存') {
  await storageSet({
    [STORAGE_KEYS.MODELS]: currentModels,
    [STORAGE_KEYS.DEFAULT_MODE]: document.getElementById('defaultMode').value,
    [STORAGE_KEYS.DEBUG_LOGGING]: document.getElementById('debugLoggingEnabled').checked,
    [STORAGE_KEYS.EXCLUDED_SITES]: await readExcludedSites()
  });
  showStatus(message);
}

function renderModels() {
  const container = document.getElementById('modelList');
  container.innerHTML = '';

  if (currentModels.length === 0) {
    container.innerHTML = '<div class="empty-state">还没有可用模型，先添加一个翻译服务。</div>';
    return;
  }

  currentModels.forEach((model, index) => {
    const item = document.createElement('article');
    item.className = `model-card ${model.enabled ? 'active' : ''} ${isModelFormOpen() ? 'is-locked' : ''}`;
    item.innerHTML = `
      <div class="model-topline">
        <div>
          <div class="model-title">
            <span class="model-name">${escapeHtml(model.name)}</span>
            <span class="model-chip">${escapeHtml(model.type)}</span>
          </div>
          <div class="model-subline">${escapeHtml(model.modelId || '未设置模型')}</div>
        </div>
        ${model.enabled ? '<span class="model-status">当前启用</span>' : ''}
      </div>
      <div class="model-actions">
        <button class="small ${model.enabled ? 'danger' : 'primary'}" data-action="toggle" data-index="${index}" type="button">${model.enabled ? '禁用' : '启用'}</button>
        <button class="small secondary" data-action="edit" data-index="${index}" type="button">编辑</button>
        <button class="small danger" data-action="delete" data-index="${index}" type="button">删除</button>
      </div>
    `;
    container.appendChild(item);
  });

  container.querySelectorAll('button').forEach(button => {
    button.disabled = isModelFormOpen();
    button.addEventListener('click', event => {
      event.stopPropagation();
      const index = Number(button.dataset.index);
      switch (button.dataset.action) {
        case 'toggle':
          toggleModel(index);
          break;
        case 'edit':
          editModel(index);
          break;
        case 'delete':
          void deleteModel(index);
          break;
        default:
          break;
      }
    });
  });
}

function toggleModel(index) {
  const model = currentModels[index];
  if (!model) {
    return;
  }

  const shouldEnable = !model.enabled;
  currentModels.forEach(item => {
    item.enabled = false;
  });
  model.enabled = shouldEnable;
  renderModels();
  void saveUiSettings(shouldEnable ? `已启用 ${model.name}` : `已禁用 ${model.name}`);
}

function editModel(index) {
  const model = currentModels[index];
  if (!model) {
    return;
  }

  editingModelId = model.id;
  document.getElementById('formTitle').textContent = '编辑模型';
  document.getElementById('formMeta').textContent = `正在编辑 ${model.name}，未填写的新 API Key 不会覆盖现有值。`;
  document.getElementById('modelName').value = model.name;
  document.getElementById('modelType').value = model.type;
  document.getElementById('apiUrl').value = model.apiUrl;
  document.getElementById('apiKey').value = '';
  document.getElementById('modelId').value = model.modelId;
  document.getElementById('modelForm').style.display = 'block';
  document.getElementById('addModelBtn').disabled = true;
  renderModels();
}

async function deleteModel(index) {
  const model = currentModels[index];
  if (!model || !confirm(`确定要删除模型“${model.name}”吗？`)) {
    return;
  }

  currentModels.splice(index, 1);
  renderModels();
  await saveUiSettings(`已删除 ${model.name}`);
}

function showAddModelForm() {
  editingModelId = null;
  document.getElementById('formTitle').textContent = '添加新模型';
  document.getElementById('formMeta').textContent = '填写模型连接信息，保存后会立即写入本地配置。';
  document.getElementById('modelName').value = '';
  document.getElementById('modelType').value = '';
  document.getElementById('apiUrl').value = '';
  document.getElementById('apiKey').value = '';
  document.getElementById('modelId').value = '';
  document.getElementById('modelForm').style.display = 'block';
  document.getElementById('addModelBtn').disabled = true;
  renderModels();
}

function hideModelForm() {
  editingModelId = null;
  document.getElementById('modelForm').style.display = 'none';
  document.getElementById('addModelBtn').disabled = false;
  document.getElementById('formMeta').textContent = '填写模型连接信息，保存后会立即写入本地配置。';
  renderModels();
}

async function saveModel() {
  const name = document.getElementById('modelName').value.trim();
  const type = document.getElementById('modelType').value.trim() || 'custom';
  const apiUrl = document.getElementById('apiUrl').value.trim();
  const apiKey = document.getElementById('apiKey').value.trim();
  const modelId = document.getElementById('modelId').value.trim();

  if (!name || !apiUrl) {
    alert('请填写模型名称和 API 端点');
    return;
  }

  if (editingModelId !== null) {
    const model = currentModels.find(item => item.id === editingModelId);
    if (!model) {
      hideModelForm();
      showStatus('编辑目标已变化，请重新选择模型');
      return;
    }

    model.name = name;
    model.type = type;
    model.apiUrl = apiUrl;
    if (apiKey) {
      model.apiKey = apiKey;
    }
    model.modelId = modelId;
    hideModelForm();
    renderModels();
    await saveUiSettings(`已更新 ${name}`);
    return;
  }

  currentModels.push({
    id: `model-${Date.now()}`,
    name,
    type,
    apiUrl,
    apiKey,
    modelId,
    enabled: false
  });
  hideModelForm();
  renderModels();
  await saveUiSettings(`已添加 ${name}`);
}

async function addExcludedSite() {
  const input = document.getElementById('newSite');
  const site = input.value.trim().toLowerCase();
  if (!site) {
    return;
  }

  const sites = await readExcludedSites();
  if (!sites.includes(site)) {
    sites.push(site);
    await storageSet({ [STORAGE_KEYS.EXCLUDED_SITES]: sites });
    renderExcludedSites(sites);
    showStatus(`已添加排除站点 ${site}`);
  }

  input.value = '';
}

async function removeExcludedSite(site) {
  const sites = (await readExcludedSites()).filter(item => item !== site);
  await storageSet({ [STORAGE_KEYS.EXCLUDED_SITES]: sites });
  renderExcludedSites(sites);
  showStatus(`已移除 ${site}`);
}

function renderExcludedSites(sites) {
  const container = document.getElementById('excludedSites');
  if (sites.length === 0) {
    container.innerHTML = '<div class="empty-state">当前没有排除站点。</div>';
    return;
  }

  container.innerHTML = sites.map(site =>
    `<span class="site-tag">${escapeHtml(site)}<span class="remove" data-site="${escapeHtml(site)}">×</span></span>`
  ).join('');

  container.querySelectorAll('.remove').forEach(button => {
    button.addEventListener('click', () => {
      void removeExcludedSite(button.dataset.site);
    });
  });
}

function showStatus(message) {
  const statusNode = document.getElementById('saveStatus');
  statusNode.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusNode.textContent = '';
  }, 2200);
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
