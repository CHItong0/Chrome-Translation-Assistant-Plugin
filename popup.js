document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  setupEventListeners();
});

// 默认模型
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

let currentModels = [];

function loadSettings() {
  chrome.storage.local.get(['aiModels', 'defaultMode', 'excludedSites'], (result) => {
    if (result.aiModels && result.aiModels.length > 0) {
      currentModels = result.aiModels;
    } else {
      currentModels = JSON.parse(JSON.stringify(DEFAULT_MODELS));
    }

    document.getElementById('defaultMode').value = result.defaultMode || 'translated_only';
    renderModels();
    renderExcludedSites(result.excludedSites || []);
  });
}

function setupEventListeners() {
  // Tab 切换
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('tab-' + tab.dataset.tab).classList.add('active');
    });
  });

  document.getElementById('saveBtn').addEventListener('click', saveSettings);
  document.getElementById('addSiteBtn').addEventListener('click', addExcludedSite);
  document.getElementById('addModelBtn').addEventListener('click', showAddModelForm);
  document.getElementById('saveModelBtn').addEventListener('click', saveModel);
  document.getElementById('cancelModelBtn').addEventListener('click', hideModelForm);
  document.getElementById('newSite').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addExcludedSite();
  });
}

// 渲染模型列表
function renderModels() {
  const container = document.getElementById('modelList');
  container.innerHTML = '';

  currentModels.forEach((model, index) => {
    const item = document.createElement('div');
    item.className = `model-item ${model.enabled ? 'active' : ''}`;

    item.innerHTML = `
      <div class="model-header">
        <span class="model-name">${model.name}</span>
        ${model.enabled ? '<span class="model-badge">已启用</span>' : ''}
      </div>
      <div class="model-info">${model.type} · ${model.modelId || '未设置模型'}</div>
      <div class="model-actions">
        <button class="small ${model.enabled ? 'danger' : ''}" onclick="toggleModel(${index})">
          ${model.enabled ? '禁用' : '启用'}
        </button>
        <button class="small secondary" onclick="editModel(${index})">编辑</button>
        <button class="small danger" onclick="deleteModel(${index})">删除</button>
      </div>
    `;
    container.appendChild(item);
  });
}

// 切换模型启用状态
window.toggleModel = function(index) {
  const model = currentModels[index];
  if (model.enabled) {
    // 如果已经启用，则禁用
    model.enabled = false;
  } else {
    // 如果未启用，先禁用其他所有模型，再启用当前模型
    currentModels.forEach(m => m.enabled = false);
    model.enabled = true;
  }
  renderModels();
  saveSettingsSilent();
};

// 启用模型（点击整个卡片时）
window.enableModel = function(index) {
  currentModels.forEach(m => m.enabled = false);
  currentModels[index].enabled = true;
  renderModels();
  saveSettingsSilent();
};

// 显示添加表单
function showAddModelForm() {
  document.getElementById('formTitle').textContent = '添加新模型';
  document.getElementById('editModelIndex').value = '';
  document.getElementById('modelName').value = '';
  document.getElementById('modelType').value = '';
  document.getElementById('apiUrl').value = '';
  document.getElementById('apiKey').value = '';
  document.getElementById('modelId').value = '';
  document.getElementById('modelForm').style.display = 'block';
  document.getElementById('addModelBtn').style.display = 'none';
}

// 编辑模型
window.editModel = function(index) {
  const model = currentModels[index];
  document.getElementById('formTitle').textContent = '编辑模型';
  document.getElementById('editModelIndex').value = index;
  document.getElementById('modelName').value = model.name;
  document.getElementById('modelType').value = model.type;
  document.getElementById('apiUrl').value = model.apiUrl;
  document.getElementById('apiKey').value = '';
  document.getElementById('modelId').value = model.modelId;
  document.getElementById('modelForm').style.display = 'block';
  document.getElementById('addModelBtn').style.display = 'none';
};

// 保存模型
function saveModel() {
  const index = document.getElementById('editModelIndex').value;
  const name = document.getElementById('modelName').value.trim();
  const type = document.getElementById('modelType').value.trim() || 'custom';
  const apiUrl = document.getElementById('apiUrl').value.trim();
  const apiKey = document.getElementById('apiKey').value.trim();
  const modelId = document.getElementById('modelId').value.trim();

  if (!name || !apiUrl) {
    alert('请填写模型名称和 API 端点');
    return;
  }

  if (index !== '') {
    // 编辑
    currentModels[index].name = name;
    currentModels[index].type = type;
    currentModels[index].apiUrl = apiUrl;
    if (apiKey) currentModels[index].apiKey = apiKey;
    currentModels[index].modelId = modelId;
  } else {
    // 添加
    currentModels.push({
      id: 'model-' + Date.now(),
      name: name,
      type: type,
      apiUrl: apiUrl,
      apiKey: apiKey,
      modelId: modelId,
      enabled: false
    });
  }

  hideModelForm();
  renderModels();
  saveSettingsSilent();
}

// 隐藏表单
function hideModelForm() {
  document.getElementById('modelForm').style.display = 'none';
  document.getElementById('addModelBtn').style.display = 'block';
}

// 删除模型
window.deleteModel = function(index) {
  if (confirm('确定要删除这个模型吗？')) {
    currentModels.splice(index, 1);
    renderModels();
    saveSettingsSilent();
  }
};

// 保存设置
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

// 静默保存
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

// 排除网站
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

window.removeExcludedSite = function(site) {
  chrome.storage.local.get(['excludedSites'], (result) => {
    const sites = (result.excludedSites || []).filter(s => s !== site);
    chrome.storage.local.set({ excludedSites: sites }, () => {
      renderExcludedSites(sites);
    });
  });
};

function renderExcludedSites(sites) {
  const container = document.getElementById('excludedSites');
  container.innerHTML = sites.map(site =>
    `<span class="site-tag">${site}<span onclick="removeExcludedSite('${site}')">×</span></span>`
  ).join('');
}

function showStatus(message) {
  document.getElementById('saveStatus').textContent = message;
}
