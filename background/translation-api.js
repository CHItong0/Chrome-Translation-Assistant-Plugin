(() => {
  const { SEGMENT_DELIMITER, TRANSLATION_MODES } = globalThis.AI_TRANSLATOR_SHARED;
  const Logger = globalThis.AITranslatorLogger;
  const PAGE_TRANSLATION_BATCH_SIZE = 24;

  async function postJson(url, requestBody, headers) {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`API 请求失败: ${response.status} - ${errorText}`);
    }

    return response.json();
  }

  async function callOpenAI(model, prompt) {
    Logger.info('OpenAI请求', { provider: 'openai', modelId: model.modelId });

    const data = await postJson(model.apiUrl, {
      model: model.modelId,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 4000
    }, {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${model.apiKey}`
    });

    Logger.info('OpenAI响应数据', {
      provider: 'openai',
      choiceCount: Array.isArray(data.choices) ? data.choices.length : 0,
      finishReason: data.choices?.[0]?.finish_reason || null
    });

    return data.choices[0].message.content;
  }

  async function callZhipu(model, prompt) {
    Logger.info('智谱API请求', { provider: 'zhipu', modelId: model.modelId });

    const data = await postJson(model.apiUrl, {
      model: model.modelId,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 4000
    }, {
      'Content-Type': 'application/json',
      'Authorization': `${model.apiKey}`
    });

    Logger.info('智谱API响应数据', {
      provider: 'zhipu',
      choiceCount: Array.isArray(data.choices) ? data.choices.length : 0,
      finishReason: data.choices?.[0]?.finish_reason || null
    });

    return data.choices[0].message.content;
  }

  async function callMinimax(model, prompt) {
    Logger.info('MiniMax请求', { provider: 'minimax', modelId: model.modelId });

    const data = await postJson(model.apiUrl, {
      model: model.modelId,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 4000
    }, {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${model.apiKey}`
    });

    return data.choices[0].message.content;
  }

  async function callAnthropic(model, prompt) {
    Logger.info('Anthropic请求', { provider: 'anthropic', modelId: model.modelId });

    const data = await postJson(model.apiUrl, {
      model: model.modelId,
      max_tokens: 4000,
      messages: [{ role: 'user', content: prompt }]
    }, {
      'Content-Type': 'application/json',
      'x-api-key': model.apiKey,
      'anthropic-version': '2023-06-01'
    });

    return data.content[0].text;
  }

  async function callCustomAPI(model, prompt) {
    Logger.info('自定义API请求', { provider: 'custom', modelId: model.modelId });

    const data = await postJson(model.apiUrl, {
      model: model.modelId,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 4000
    }, {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${model.apiKey}`
    });

    return data.choices[0].message.content;
  }

  function buildPagePrompt(texts, mode) {
    const text = texts.join(`\n${SEGMENT_DELIMITER}\n`);
    return [
      '请将以下英文翻译成中文。',
      `共 ${texts.length} 段，必须保持与输入完全一一对应。`,
      `只返回译文，不要添加解释、编号或代码块。每段译文之间必须只使用 ${SEGMENT_DELIMITER} 作为分隔符。`,
      mode === TRANSLATION_MODES.PARALLEL
        ? '译文会与原文并排显示，请保持分段顺序稳定。'
        : '输出仅用于替换页面原文，请保持分段顺序稳定。',
      '待翻译内容：',
      text
    ].join('\n\n');
  }

  function buildSingleSegmentPrompt(text, mode) {
    return [
      '请将以下英文翻译成中文。',
      mode === TRANSLATION_MODES.PARALLEL
        ? '译文会显示在原文下方，请只返回完整译文，不要添加解释、编号或分隔符。'
        : '输出将直接替换页面原文，请只返回完整译文，不要添加解释、编号或分隔符。',
      '待翻译内容：',
      text
    ].join('\n\n');
  }

  function normalizeSingleSegmentResult(result) {
    return result
      .split(SEGMENT_DELIMITER)
      .map(segment => segment.trim())
      .filter(Boolean)
      .join('\n\n')
      .trim();
  }

  async function requestModelResult(model, prompt, textCount) {
    Logger.info('准备调用API', {
      type: model.type,
      modelId: model.modelId,
      hasApiKey: !!model.apiKey,
      textCount
    });

    switch (model.type) {
      case 'openai':
        return callOpenAI(model, prompt);
      case 'zhipu':
        return callZhipu(model, prompt);
      case 'anthropic':
        return callAnthropic(model, prompt);
      case 'minimax':
        return callMinimax(model, prompt);
      case 'custom':
      default:
        return callCustomAPI(model, prompt);
    }
  }

  async function translateSingleSegment(model, text, mode) {
    const result = await requestModelResult(model, buildSingleSegmentPrompt(text, mode), 1);
    return [normalizeSingleSegmentResult(result)];
  }

  async function translateBatch(model, texts, mode) {
    if (texts.length === 1) {
      return translateSingleSegment(model, texts[0], mode);
    }

    const prompt = buildPagePrompt(texts, mode);
    const result = await requestModelResult(model, prompt, texts.length);

    const segments = result.split(SEGMENT_DELIMITER).map(segment => segment.trim()).filter(Boolean);
    if (segments.length !== texts.length) {
      throw new Error(`译文分段数量不匹配：预期 ${texts.length} 段，实际 ${segments.length} 段`);
    }

    return segments;
  }

  async function translateBatchWithFallback(model, texts, mode, batchIndex) {
    try {
      return await translateBatch(model, texts, mode);
    } catch (error) {
      if (texts.length === 1) {
        throw error;
      }

      Logger.warn('批量翻译分段不匹配，降级为逐段翻译', {
        batchIndex,
        textCount: texts.length,
        error: error.message
      });

      const translated = [];
      for (const text of texts) {
        const [segment] = await translateSingleSegment(model, text, mode);
        translated.push(segment);
      }
      return translated;
    }
  }

  async function callTranslationAPI(model, texts, mode) {
    const translatedSegments = [];

    for (let offset = 0; offset < texts.length; offset += PAGE_TRANSLATION_BATCH_SIZE) {
      const batch = texts.slice(offset, offset + PAGE_TRANSLATION_BATCH_SIZE);
      const batchIndex = Math.floor(offset / PAGE_TRANSLATION_BATCH_SIZE);
      const batchTranslated = await translateBatchWithFallback(model, batch, mode, batchIndex);
      translatedSegments.push(...batchTranslated);
    }

    return translatedSegments;
  }

  async function translateText(model, prompt) {
    switch (model.type) {
      case 'openai':
        return callOpenAI(model, prompt);
      case 'zhipu':
        return callZhipu(model, prompt);
      case 'anthropic':
        return callAnthropic(model, prompt);
      case 'minimax':
        return callMinimax(model, prompt);
      case 'custom':
      default:
        return callCustomAPI(model, prompt);
    }
  }

  globalThis.AITranslatorApi = {
    callTranslationAPI,
    translateText
  };
})();
