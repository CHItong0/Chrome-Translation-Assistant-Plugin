// Popup script for AI Translation Assistant
document.addEventListener('DOMContentLoaded', function() {
  // Translate selected text
  document.getElementById('translate-selection').addEventListener('click', async function() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    chrome.tabs.sendMessage(tab.id, { action: 'translateSelection' }, function(response) {
      if (response && response.translation) {
        document.getElementById('result').textContent = response.translation;
      }
    });
  });

  // Translate entire page
  document.getElementById('translate-page').addEventListener('click', async function() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    chrome.tabs.sendMessage(tab.id, { action: 'translatePage' }, function(response) {
      if (response && response.translation) {
        document.getElementById('result').textContent = '页面翻译完成';
      }
    });
  });
});
