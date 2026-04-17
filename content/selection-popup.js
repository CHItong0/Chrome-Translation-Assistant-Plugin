(() => {
  const moduleVersion = `${globalThis.AI_TRANSLATOR_SHARED.CONTENT_BRIDGE_VERSION}:popup`;
  if (globalThis.__AI_TRANSLATOR_SELECTION_POPUP_MODULE__ === moduleVersion) {
    return;
  }

  globalThis.__AI_TRANSLATOR_SELECTION_POPUP_MODULE__ = moduleVersion;
  function createPopup() {
    const popup = document.createElement('div');
    popup.id = 'ai-translator-popup';
    popup.innerHTML = `
      <div class="popup-content">
        <div class="popup-header">
          <span class="original-text"></span>
          <button class="close-btn">&times;</button>
        </div>
        <div class="popup-body">
          <div class="phonetic"></div>
          <div class="translation"></div>
        </div>
      </div>
    `;

    document.body.appendChild(popup);
    popup.querySelector('.close-btn').addEventListener('click', () => {
      popup.classList.remove('visible');
    });

    return popup;
  }

  function getPopup() {
    return document.getElementById('ai-translator-popup') || createPopup();
  }

  function showTranslation(original, translation, showOriginal = false) {
    const popup = getPopup();
    const originalNode = popup.querySelector('.original-text');
    const phoneticNode = popup.querySelector('.phonetic');
    const translationNode = popup.querySelector('.translation');

    if (showOriginal) {
      originalNode.textContent = original;
      originalNode.style.display = 'block';
    } else {
      originalNode.style.display = 'none';
    }

    phoneticNode.textContent = '';
    translationNode.textContent = translation;

    popup.style.position = 'fixed';
    popup.style.left = '50%';
    popup.style.transform = 'translateX(-50%)';
    popup.style.top = '20px';
    popup.classList.add('visible');
  }

  function handleDocumentMouseDown(event) {
    const popup = document.getElementById('ai-translator-popup');
    if (popup && !popup.contains(event.target)) {
      popup.classList.remove('visible');
    }
  }

  globalThis.AITranslatorSelectionPopup = {
    handleDocumentMouseDown,
    showTranslation
  };
})();
