// Content script for AI Translation Assistant

// Handle messages from popup or background
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  if (request.action === 'translateSelection') {
    handleSelectionTranslation(sendResponse);
    return true;
  } else if (request.action === 'translatePage') {
    handlePageTranslation(sendResponse);
    return true;
  }
});

// Translate selected text
function handleSelectionTranslation(sendResponse) {
  const selection = window.getSelection().toString().trim();

  if (!selection) {
    sendResponse({ translation: '请先选择要翻译的文本' });
    return;
  }

  // Send to background for translation
  chrome.runtime.sendMessage(
    { action: 'getTranslation', text: selection },
    function(response) {
      if (response && response.translation) {
        showTranslationPopup(response.translation);
        sendResponse({ translation: response.translation });
      }
    }
  );
}

// Translate entire page
function handlePageTranslation(sendResponse) {
  // Placeholder for page translation logic
  const pageText = document.body.innerText;
  chrome.runtime.sendMessage(
    { action: 'getTranslation', text: pageText },
    function(response) {
      if (response && response.translation) {
        document.body.innerHTML = `<div class="translated-page">${response.translation}</div>`;
        sendResponse({ translation: '页面翻译完成' });
      }
    }
  );
}

// Show translation popup near selection
function showTranslationPopup(text) {
  // Remove existing popup
  const existingPopup = document.getElementById('translation-popup');
  if (existingPopup) {
    existingPopup.remove();
  }

  const popup = document.createElement('div');
  popup.id = 'translation-popup';
  popup.className = 'translation-popup';
  popup.textContent = text;

  document.body.appendChild(popup);

  // Position popup near selection (simplified)
  popup.style.position = 'fixed';
  popup.style.top = '10px';
  popup.style.right = '10px';
  popup.style.maxWidth = '300px';
  popup.style.zIndex = '999999';

  // Auto-hide after 5 seconds
  setTimeout(() => {
    popup.remove();
  }, 5000);
}
