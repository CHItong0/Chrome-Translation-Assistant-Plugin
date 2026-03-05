document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  setupEventListeners();
});

function loadSettings() {
  chrome.storage.local.get(['apiUrl', 'apiKey', 'modelName', 'defaultMode', 'excludedSites'], (result) => {
    document.getElementById('apiUrl').value = result.apiUrl || '';
    document.getElementById('apiKey').value = result.apiKey || '';
    document.getElementById('modelName').value = result.modelName || 'gpt-3.5-turbo';
    document.getElementById('defaultMode').value = result.defaultMode || 'translated_only';
    renderExcludedSites(result.excludedSites || []);
  });
}

function setupEventListeners() {
  document.getElementById('saveBtn').addEventListener('click', saveSettings);
  document.getElementById('addSiteBtn').addEventListener('click', addExcludedSite);
  document.getElementById('newSite').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addExcludedSite();
  });
}

function saveSettings() {
  const settings = {
    apiUrl: document.getElementById('apiUrl').value,
    apiKey: document.getElementById('apiKey').value,
    modelName: document.getElementById('modelName').value,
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
