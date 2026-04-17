(() => {
  const moduleVersion = `${globalThis.AI_TRANSLATOR_SHARED.CONTENT_BRIDGE_VERSION}:page`;
  if (globalThis.__AI_TRANSLATOR_PAGE_MODULE__ === moduleVersion) {
    return;
  }

  globalThis.__AI_TRANSLATOR_PAGE_MODULE__ = moduleVersion;
  const { TRANSLATION_MODES } = globalThis.AI_TRANSLATOR_SHARED;
  const TRANSLATABLE_TAGS = [
    'p', 'li', 'td', 'th',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'blockquote', 'figcaption', 'dt', 'dd', 'caption'
  ];
  const TRANSLATABLE_SELECTOR = TRANSLATABLE_TAGS.join(',');
  const PRUNED_TEXT_SELECTOR = 'script, style, noscript, template';
  const EXCLUDED_REGION_SELECTOR = [
    'nav',
    'header',
    'footer',
    'aside',
    'form',
    '[role="navigation"]',
    '[aria-hidden="true"]',
    '#ai-translator-popup',
    '#ai-translator-restore'
  ].join(', ');

  let translationState = [];

  function normalizeText(text) {
    return text.replace(/\s+/g, ' ').trim();
  }

  function isElementVisible(element) {
    const style = window.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
  }

  function isExcludedRegion(element) {
    return Boolean(element.closest(EXCLUDED_REGION_SELECTOR));
  }

  function extractCleanText(element) {
    const clone = element.cloneNode(true);
    clone.querySelectorAll(PRUNED_TEXT_SELECTOR).forEach(node => node.remove());
    return normalizeText(clone.textContent || '');
  }

  function hasHighLinkDensity(element, text) {
    const links = element.querySelectorAll('a');
    if (links.length < 3) {
      return false;
    }

    let linkTextLength = 0;
    for (const link of links) {
      linkTextLength += normalizeText(link.textContent || '').length;
    }

    return linkTextLength > 0 && (linkTextLength / text.length) > 0.6;
  }

  function looksLikeStyleOrTemplateNoise(text) {
    const cssSignalCount = (text.match(/[{};]/g) || []).length;
    if (cssSignalCount >= 8) {
      return true;
    }

    return /(?:\/\*|@media|font-size:|background:|display:|position:|border:|padding:|margin:)/i.test(text);
  }

  function collectTranslatableNodes() {
    const elements = Array.from(document.querySelectorAll(TRANSLATABLE_SELECTOR));
    const nodes = [];

    for (const element of elements) {
      if (!isElementVisible(element) || isExcludedRegion(element)) {
        continue;
      }

      const text = extractCleanText(element);
      if (!text || text.length < 2) {
        continue;
      }

      if (hasHighLinkDensity(element, text) || looksLikeStyleOrTemplateNoise(text)) {
        continue;
      }

      nodes.push({
        element,
        originalText: text
      });
    }

    return nodes;
  }

  function getTextNodesWithIndices(nodeIndexMap) {
    const indexSet = nodeIndexMap ? new Set(nodeIndexMap) : null;
    const nodes = collectTranslatableNodes();
    if (!indexSet) {
      return nodes;
    }

    return nodes.filter((node, index) => indexSet.has(index));
  }

  function collectPageTextPayload() {
    return collectTranslatableNodes().map((node, index) => ({
      index,
      text: node.originalText
    }));
  }

  function createParallelTranslationFragment(originalChildren, translation) {
    const originalWrapper = document.createElement('span');
    originalWrapper.className = 'ai-original-text';
    originalWrapper.append(...originalChildren);

    const lineBreak = document.createElement('br');
    const translatedWrapper = document.createElement('span');
    translatedWrapper.className = 'ai-translated-text';
    translatedWrapper.textContent = translation;

    return [originalWrapper, lineBreak, translatedWrapper];
  }

  function addRestoreButton() {
    const existingButton = document.getElementById('ai-translator-restore');
    if (existingButton) {
      existingButton.remove();
    }

    const button = document.createElement('button');
    button.id = 'ai-translator-restore';
    button.textContent = '恢复原文';
    button.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 999999;
      padding: 10px 20px;
      background: #4CAF50;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.2);
    `;
    button.addEventListener('click', restoreOriginal);
    document.body.appendChild(button);
  }

  function applyPageTranslation(translatedSegments, nodeIndexMap, mode) {
    if (translationState.length > 0) {
      restoreOriginal();
    }

    const textNodes = getTextNodesWithIndices(nodeIndexMap);
    translationState = textNodes.map(node => ({
      element: node.element,
      originalChildren: Array.from(node.element.childNodes)
    }));

    if (mode === TRANSLATION_MODES.TRANSLATED_ONLY) {
      textNodes.forEach((node, index) => {
        if (translatedSegments[index]) {
          node.element.replaceChildren(document.createTextNode(translatedSegments[index]));
        }
      });
    } else if (mode === TRANSLATION_MODES.PARALLEL) {
      textNodes.forEach((node, index) => {
        if (translatedSegments[index]) {
          const state = translationState[index];
          node.element.replaceChildren(...createParallelTranslationFragment(state.originalChildren, translatedSegments[index]));
        }
      });
    }

    if (translationState.length > 0) {
      addRestoreButton();
    }

    return { appliedCount: textNodes.length };
  }

  function restoreOriginal() {
    translationState.forEach(state => {
      if (state.element && state.element.isConnected) {
        state.element.replaceChildren(...state.originalChildren);
      }
    });

    const button = document.getElementById('ai-translator-restore');
    if (button) {
      button.remove();
    }

    translationState = [];
  }

  globalThis.AITranslatorPage = {
    applyPageTranslation,
    collectPageTextPayload,
    restoreOriginal
  };
})();
