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
    modelId: 'gpt-4o',
    enabled: false
  },
  {
    id: 'default-zhipu',
    name: '智谱GLM',
    type: 'zhipu',
    apiUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    apiKey: '5e35e11c3e234a1bbc180409b2610873.U8KLXkXpGNJ44WVg',
    modelId: 'glm-4',
    enabled: true
  },
  {
    id: 'default-minimax',
    name: 'MiniMax',
    type: 'minimax',
    apiUrl: 'https://api.minimax.chat/v1/text/chatcompletion_v2',
    apiKey: 'sk-QuFBChLmV5f6LzNuT0w-Dk-QVC4pfC3GI-mHehX74CGfi79F3QtPvjsUuPnHWhIGn4YBPHa3rV2vKDP0vs8D_MRgNRRDVWT7DmCPn_xxiTcnVgVisj0L9Dw',
    modelId: 'abab6.5s-chat',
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
  document.getElementById('viewLogsBtn').addEventListener('click', viewLogs);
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

    const btnText = model.enabled ? '禁用' : '启用';
    const btnClass = model.enabled ? 'danger' : 'primary';

    item.innerHTML = `
      <div class="model-header">
        <span class="model-name">${model.name}</span>
        ${model.enabled ? '<span class="model-badge">已启用</span>' : ''}
      </div>
      <div class="model-info">${model.type} · ${model.modelId || '未设置模型'}</div>
      <div class="model-actions">
        <button class="small ${btnClass}" data-action="toggle" data-index="${index}">${btnText}</button>
        <button class="small secondary" data-action="edit" data-index="${index}">编辑</button>
        <button class="small danger" data-action="delete" data-index="${index}">删除</button>
      </div>
    `;
    container.appendChild(item);
  });

  // 绑定按钮事件
  container.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.dataset.action;
      const index = parseInt(btn.dataset.index);

      if (action === 'toggle') {
        toggleModel(index);
      } else if (action === 'edit') {
        editModel(index);
      } else if (action === 'delete') {
        deleteModel(index);
      }
    });
  });
}

// 切换模型启用状态
function toggleModel(index) {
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
}

// 编辑模型
function editModel(index) {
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
}

// 删除模型
function deleteModel(index) {
  if (confirm('确定要删除这个模型吗？')) {
    currentModels.splice(index, 1);
    renderModels();
    saveSettingsSilent();
  }
}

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

// 隐藏表单
function hideModelForm() {
  document.getElementById('modelForm').style.display = 'none';
  document.getElementById('addModelBtn').style.display = 'block';
}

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
    `<span class="site-tag">${site}<span class="remove" data-site="${site}">×</span></span>`
  ).join('');

  // 绑定删除事件
  container.querySelectorAll('.remove').forEach(btn => {
    btn.addEventListener('click', () => {
      removeExcludedSite(btn.dataset.site);
    });
  });
}

function showStatus(message) {
  document.getElementById('saveStatus').textContent = message;
}

function viewLogs() {
  chrome.storage.local.get(['translationLogs'], (result) => {
    const logs = result.translationLogs || [];
    const viewer = document.getElementById('logViewer');
    if (logs.length === 0) {
      viewer.innerHTML = '<div style="color:#666;">暂无日志</div>';
    } else {
      viewer.innerHTML = logs.map(log =>
        `<div style="margin-bottom:8px; padding:4px; background:#fff; border-radius:4px;">
          <span style="color:#888;">${log.time}</span>
          <span style="color:${log.level==='ERROR'?'red':log.level==='WARN'?'orange':'green'}; font-weight:bold;">[${log.level}]</span>
          <span>${log.message}</span>
          ${log.data ? `<div style="color:#666; margin-top:2px;">${JSON.stringify(log.data)}</div>` : ''}
        </div>`
      ).join('');
    }
    viewer.style.display = viewer.style.display === 'none' ? 'block' : 'none';
  });
}
