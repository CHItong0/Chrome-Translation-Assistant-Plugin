(() => {
  const { STORAGE_KEYS } = globalThis.AI_TRANSLATOR_SHARED;
  const SENSITIVE_LOG_KEYS = new Set([
    'apiKey',
    'apiKeyPrefix',
    'authorization',
    'body',
    'content',
    'messages',
    'prompt',
    'result',
    'text',
    'translation',
    'translatedSegments'
  ]);

  function sanitizeLogData(data) {
    if (data === null || data === undefined) {
      return data;
    }

    if (typeof data === 'string') {
      return data;
    }

    if (Array.isArray(data)) {
      return data.map(item => sanitizeLogData(item));
    }

    if (typeof data === 'object') {
      const sanitized = {};

      for (const [key, value] of Object.entries(data)) {
        const normalizedKey = key.toLowerCase();
        const shouldRedact =
          SENSITIVE_LOG_KEYS.has(key) ||
          SENSITIVE_LOG_KEYS.has(normalizedKey) ||
          normalizedKey.includes('token') ||
          normalizedKey.includes('secret');

        sanitized[key] = shouldRedact ? '[redacted]' : sanitizeLogData(value);
      }

      return sanitized;
    }

    return data;
  }

  const Logger = {
    logs: [],
    enabled: false,
    initialized: false,

    init() {
      if (this.initialized) {
        return;
      }

      this.initialized = true;
      chrome.storage.local.get([STORAGE_KEYS.LOGS, STORAGE_KEYS.DEBUG_LOGGING], result => {
        this.logs = Array.isArray(result[STORAGE_KEYS.LOGS]) ? result[STORAGE_KEYS.LOGS] : [];
        this.enabled = Boolean(result[STORAGE_KEYS.DEBUG_LOGGING]);
      });

      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') {
          return;
        }

        if (changes[STORAGE_KEYS.LOGS]) {
          this.logs = Array.isArray(changes[STORAGE_KEYS.LOGS].newValue) ? changes[STORAGE_KEYS.LOGS].newValue : [];
        }

        if (changes[STORAGE_KEYS.DEBUG_LOGGING]) {
          this.enabled = Boolean(changes[STORAGE_KEYS.DEBUG_LOGGING].newValue);
        }
      });
    },

    add(level, message, data = null) {
      this.init();
      const sanitizedData = sanitizeLogData(data);
      console.log(`[${level}] ${message}`, sanitizedData || '');

      if (!this.enabled) {
        return;
      }

      const log = {
        time: new Date().toISOString(),
        level,
        message,
        data: sanitizedData
      };

      this.logs.unshift(log);
      if (this.logs.length > 100) {
        this.logs.pop();
      }

      chrome.storage.local.set({ [STORAGE_KEYS.LOGS]: this.logs });
    },

    info(message, data) {
      this.add('INFO', message, data);
    },

    error(message, data) {
      this.add('ERROR', message, data);
    },

    warn(message, data) {
      this.add('WARN', message, data);
    },

    async get() {
      const result = await chrome.storage.local.get([STORAGE_KEYS.LOGS]);
      return result[STORAGE_KEYS.LOGS] || [];
    },

    async clear() {
      this.init();
      this.logs = [];
      await chrome.storage.local.set({ [STORAGE_KEYS.LOGS]: [] });
    }
  };

  Logger.init();
  globalThis.AITranslatorLogger = Logger;
})();
