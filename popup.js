document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  setupEventListeners();
});

// 默认模型配置
const DEFAULT_MODELS = [
  {
    id: 'default-chatgpt',
    name: 'ChatGPT',
    type: 'openai',
    apiUrl: 'https://api.openai.com/v1/chat/completions',
    apiKey: '',
    modelId: 'gpt-3.5-turbo',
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
  }
];

// 默认预置模型模板
const MODEL_TEMPLATES = {
  openai: {
    name: 'ChatGPT',
    type: 'openai',
    apiUrl: 'https://api.openai.com/v1/chat/completions',
    modelId: 'gpt-3.5-turbo'
  },
  zhipu: {
    name: '智谱GLM',
    type: 'zhipu',
    apiUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    modelId: 'glm-4'
  },
  anthropic: {
    name: 'Claude',
    type: 'anthropic',
    apiUrl: 'https://api.anthropic.com/v1/messages',
    modelId: 'claude-3-sonnet-20240229'
  },
  custom: {
    name: '自定义',
    type: 'custom',
    apiUrl: '',
    modelId: ''
  }
};

let currentModels = [];

function loadSettings() {
  chrome.storage.local.get(['aiModels', 'defaultMode', 'excludedSites'], (result) => {
    // 加载模型配置，如果没有则使用默认模板
    if (result.aiModels && result.aiModels.length > 0) {
      currentModels = result.aiModels;
    } else {
      currentModels = JSON.parse(JSON.stringify(DEFAULT_MODELS));
    }

    document.getElementById('defaultMode').value = result.defaultMode || 'translated_only';
    renderAiModels();
    renderExcludedSites(result.excludedSites || []);
  });
}

function setupEventListeners() {
  document.getElementById('saveBtn').addEventListener('click', saveSettings);
  document.getElementById('addSiteBtn').addEventListener('click', addExcludedSite);
  document.getElementById('addModelBtn').addEventListener('click', addNewModel);
  document.getElementById('cancelAddBtn').addEventListener('click', () => {
    clearAddForm();
  });
  document.getElementById('newSite').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addExcludedSite();
  });
}

// 渲染 AI 模型列表
function renderAiModels() {
  const container = document.getElementById('aiModelList');
  container.innerHTML = '';

  currentModels.forEach((model, index) => {
    const item = document.createElement('div');
    item.className = `ai-model-item ${model.enabled ? 'active' : ''}`;
    item.innerHTML = `
      <div class="model-header">
        <span class="model-name">
          ${model.name}
          ${model.enabled ? '<span class="active-badge">已启用</span>' : ''}
        </span>
        <div class="model-actions">
          <button class="small ${model.enabled ? 'danger' : ''}" onclick="toggleModel(${index})">
            ${model.enabled ? '禁用' : '启用'}
          </button>
          <button class="small secondary" onclick="editModel(${index})">编辑</button>
          <button class="small danger" onclick="deleteModel(${index})">删除</button>
        </div>
      </div>
      <div class="model-fields">
        <div class="field"><span class="field-label">类型:</span><span class="field-value">${model.type}</span></div>
        <div class="field"><span class="field-label">API:</span><span class="field-value">${model.apiUrl}</span></div>
        <div class="field"><span class="field-label">Key:</span><span class="field-value secret">${model.apiKey ? '••••••••' : '未设置'}</span></div>
        <div class="field"><span class="field-label">模型:</span><span class="field-value">${model.modelId}</span></div>
      </div>
      <div class="edit-form">
        <input type="text" class="edit-name" value="${model.name}" placeholder="模型名称">
        <input type="text" class="edit-type" value="${model.type}" placeholder="类型">
        <input type="text" class="edit-url" value="${model.apiUrl}" placeholder="API 端点">
        <input type="password" class="edit-key" value="${model.apiKey}" placeholder="API Key（留空不修改）">
        <input type="text" class="edit-model" value="${model.modelId}" placeholder="模型ID">
        <div class="form-actions">
          <button class="small" onclick="saveEditModel(${index})">保存</button>
          <button class="small secondary" onclick="cancelEditModel(${index})">取消</button>
        </div>
      </div>
    `;
    container.appendChild(item);
  });

  // 绑定编辑表单事件
  document.querySelectorAll('.ai-model-item').forEach((item, index) => {
    item.addEventListener('dblclick', (e) => {
      if (!e.target.classList.contains('small')) {
        editModel(index);
      }
    });
  });
}

// 切换模型启用状态
window.toggleModel = function(index) {
  // 先禁用所有模型
  currentModels.forEach(m => m.enabled = false);
  // 启用选中的模型
  currentModels[index].enabled = true;
  renderAiModels();
  saveSettingsSilent();
};

// 编辑模型
window.editModel = function(index) {
  const item = document.querySelectorAll('.ai-model-item')[index];
  item.classList.add('edit-mode');
};

// 保存编辑
window.saveEditModel = function(index) {
  const item = document.querySelectorAll('.ai-model-item')[index];
  const model = currentModels[index];

  model.name = item.querySelector('.edit-name').value;
  model.type = item.querySelector('.edit-type').value;
  model.apiUrl = item.querySelector('.edit-url').value;
  const newKey = item.querySelector('.edit-key').value;
  if (newKey) {
    model.apiKey = newKey;
  }
  model.modelId = item.querySelector('.edit-model').value;

  item.classList.remove('edit-mode');
  renderAiModels();
  saveSettingsSilent();
};

// 取消编辑
window.cancelEditModel = function(index) {
  const item = document.querySelectorAll('.ai-model-item')[index];
  item.classList.remove('edit-mode');
};

// 删除模型
window.deleteModel = function(index) {
  if (confirm('确定要删除这个模型配置吗？')) {
    currentModels.splice(index, 1);
    renderAiModels();
    saveSettingsSilent();
  }
};

// 添加新模型
function addNewModel() {
  const name = document.getElementById('newModelName').value.trim();
  const type = document.getElementById('newModelType').value.trim();
  const apiUrl = document.getElementById('newApiUrl').value.trim();
  const apiKey = document.getElementById('newApiKey').value.trim();
  const modelId = document.getElementById('newModelId').value.trim();

  if (!name || !apiUrl) {
    alert('请填写模型名称和 API 端点');
    return;
  }

  currentModels.push({
    id: 'model-' + Date.now(),
    name: name,
    type: type || 'custom',
    apiUrl: apiUrl,
    apiKey: apiKey,
    modelId: modelId,
    enabled: false
  });

  clearAddForm();
  renderAiModels();
  saveSettingsSilent();
}

// 清空添加表单
function clearAddForm() {
  document.getElementById('newModelName').value = '';
  document.getElementById('newModelType').value = '';
  document.getElementById('newApiUrl').value = '';
  document.getElementById('newApiKey').value = '';
  document.getElementById('newModelId').value = '';
}

function saveSettings() {
  const settings = {
    aiModels: currentModels,
    defaultMode: document.getElementById('defaultMode').value
  };

  chrome.storage.local.get(['excludedSites'], (result) => {
    settings.excludedSites = result.excludedSites || [];
    chrome.storage.local.set(settings, () => {
      showStatus('保存成功！');
      setTimeout(() => showStatus(''), 2000);
    });
  });
}

// 静默保存（不显示状态）
function saveSettingsSilent() {
  chrome.storage.local.get(['excludedSites'], (result) => {
    const settings = {
      aiModels: currentModels,
      defaultMode: document.getElementById('defaultMode').value,
      excludedSites: result.excludedSites || []
    };
    chrome.storage.local.set(settings);
  });
}

function addExcludedSite() {
  const input = document.getElementById('newSite');
  const site = input.value.trim().toLowerCase();
  if (!site) return;

  chrome.storage.local.get(['excludedSites'], (result) => {
    const sites = result.excludedSites || [];
    if (!sites.includes(site)) {
      sites.push(site);
      chrome.storage.local.set({ excludedSites: sites }, () => {
        renderExcludedSites(sites);
        input.value = '';
      });
    }
  });
}

function removeExcludedSite(site) {
  chrome.storage.local.get(['excludedSites'], (result) => {
    const sites = (result.excludedSites || []).filter(s => s !== site);
    chrome.storage.local.set({ excludedSites: sites }, () => {
      renderExcludedSites(sites);
    });
  });
}

function renderExcludedSites(sites) {
  const container = document.getElementById('excludedSites');
  container.innerHTML = sites.map(site =>
    `<span class="site-tag">${site}<span onclick="removeExcludedSite('${site}')">×</span></span>`
  ).join('');
}

function showStatus(message) {
  document.getElementById('saveStatus').textContent = message;
}

// 将 removeExcludedSite 暴露到全局
window.removeExcludedSite = removeExcludedSite;
