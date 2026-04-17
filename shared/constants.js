(() => {
  const STORAGE_KEYS = {
    MODELS: 'aiModels',
    DEFAULT_MODE: 'defaultMode',
    EXCLUDED_SITES: 'excludedSites',
    DEBUG_LOGGING: 'debugLoggingEnabled',
    LOGS: 'translationLogs'
  };

  const MESSAGE_TYPES = {
    TRANSLATE_SELECTION: 'translate',
    TRANSLATE_PAGE_REQUESTED: 'translatePageRequested',
    EXTRACT_PAGE_CONTENT: 'extractPageContentV2',
    APPLY_PAGE_TRANSLATION: 'applyPageTranslationV2',
    SELECTION_TRANSLATED: 'selectionTranslated',
    ERROR: 'errorV2',
    GET_LOGS: 'getLogs',
    CLEAR_LOGS: 'clearLogs'
  };

  const TRANSLATION_MODES = {
    TRANSLATED_ONLY: 'translated_only',
    PARALLEL: 'parallel'
  };

  globalThis.AI_TRANSLATOR_SHARED = {
    SEGMENT_DELIMITER: '[[[SEGMENT_BREAK]]]',
    CONTENT_BRIDGE_VERSION: '2026-04-15-bridge-2',
    CONTENT_SCRIPT_FILES: [
      'shared/constants.js',
      'content/page-translator.js',
      'content/selection-popup.js',
      'content.js'
    ],
    MESSAGE_TYPES,
    STORAGE_KEYS,
    TRANSLATION_MODES
  };
})();
