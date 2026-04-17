(() => {
  const {
    CONTENT_BRIDGE_VERSION,
    MESSAGE_TYPES
  } = globalThis.AI_TRANSLATOR_SHARED;

  if (globalThis.__AI_TRANSLATOR_CONTENT_BRIDGE__ === CONTENT_BRIDGE_VERSION) {
    return;
  }

  globalThis.__AI_TRANSLATOR_CONTENT_BRIDGE__ = CONTENT_BRIDGE_VERSION;

  const pageTranslator = globalThis.AITranslatorPage;
  const selectionPopup = globalThis.AITranslatorSelectionPopup;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.type) {
      case MESSAGE_TYPES.EXTRACT_PAGE_CONTENT:
        sendResponse({ nodes: pageTranslator.collectPageTextPayload() });
        return true;

      case MESSAGE_TYPES.APPLY_PAGE_TRANSLATION:
      case 'translatedV2':
      case 'translated':
        sendResponse(pageTranslator.applyPageTranslation(
          message.translatedSegments,
          message.nodeIndexMap,
          message.mode
        ));
        return true;

      case MESSAGE_TYPES.SELECTION_TRANSLATED:
        selectionPopup.showTranslation(message.text, message.translation);
        return false;

      case MESSAGE_TYPES.ERROR:
      case 'errorV2':
      case 'error':
        alert(message.message);
        return false;

      default:
        return false;
    }
  });

  document.addEventListener('mousedown', selectionPopup.handleDocumentMouseDown);
})();
