/**
 * Aurelia Code Plugin: AI API Key & Model Benchmark
 * ---------------------------------------------------------------------------
 * Services (10):
 *   1. Google AI Studio (Gemini) [AQ. / AIza]  6. NVIDIA NIM [nvapi-]
 *   2. GroqCloud [gsk_]                        7. Vercel AI Gateway [vck_]
 *   3. OpenRouter [sk-or-]                     8. Z.ai (GLM) [id.secret]
 *   4. Cloudflare Workers AI                   9. Cohere [co_ / probe]
 *   5. Mistral AI [probe]                     10. Cerebras [csk-]
 *
 * API Version: 1 | Full Permissions Granted Automatically
 */

export default {
  id: 'ai-key-benchmark',
  name: 'AI Key & Model Benchmark',
  version: '1.5.1',
  description:
    'Parallel multi-service benchmark with full paginated catalog discovery, granular error handling & backoff, 2-phase ping + math/format exam & CSV endpoint exporter.',
  apiVersion: '1',
  permissions: ['*'],

  activate(ctx) {
    const VERIFIED_MODELS_LS_KEY = 'aurelia.verified_ai_models.v1';

    /* ======================================================================
       1. Provider Registry (All 10 Services + Full Paginated Catalogs)
       ====================================================================== */
    const SERVICES = {
      gemini: {
        id: 'gemini',
        name: 'Google AI Studio (Gemini)',
        homeUrl: 'https://aistudio.google.com/',
        apiKeyUrl: 'https://aistudio.google.com/apikey',
        protocol: 'gemini-generateContent',
        authScheme: 'query_param_or_header',
        authHeader: 'x-goog-api-key',
        authPrefix: '',
        baseUrl: () => 'https://generativelanguage.googleapis.com/v1beta',
        entrypointFor: (model) =>
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        openAICompatUrl: () =>
          'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        detect: (k) => /^(?:AQ\.|AIza)[0-9A-Za-z\-_]{16,}$/.test(k),

        async listModels(key, helpers) {
          const models = [];
          const seen = new Set();
          let pageToken = '';
          let pageCount = 0;
          do {
            const url =
              `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&key=${encodeURIComponent(key)}` +
              (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
            const data = await helpers.fetchJson(url, { method: 'GET' });
            for (const m of data.models || []) {
              const id = String(m.name || '').replace(/^models\//, '');
              if (!id || seen.has(id)) continue;
              seen.add(id);
              const methods = m.supportedGenerationMethods || [];
              const supportsGenerate = methods.includes('generateContent');
              models.push({
                id,
                contextLength: m.inputTokenLimit || '',
                outputTokenLimit: m.outputTokenLimit || '',
                isNonChat:
                  !supportsGenerate ||
                  /embed|imagen|veo|aqa|tts|native-audio|lyria/i.test(id)
              });
            }
            pageToken = data.nextPageToken || '';
            pageCount++;
          } while (pageToken && pageCount < 25);
          return models;
        },

        async infer(key, model, prompt, maxTokens, helpers, _keyEntry, modelObj) {
          const ep = this.entrypointFor(model);
          const cappedMax =
            modelObj?.outputTokenLimit && Number(modelObj.outputTokenLimit) > 0
              ? Math.min(maxTokens, Number(modelObj.outputTokenLimit))
              : maxTokens;

          const sendReq = async (outTokens) =>
            helpers.fetchJson(`${ep}?key=${encodeURIComponent(key)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0, maxOutputTokens: outTokens }
              })
            });

          let data;
          try {
            data = await sendReq(cappedMax);
          } catch (err) {
            if ((err.status === 400 || err.status === 422) && /maxOutputTokens|max_output_tokens|token/i.test(err.message) && cappedMax > 2048) {
              data = await sendReq(2048);
            } else {
              throw err;
            }
          }

          if (data?.promptFeedback?.blockReason) {
            const e = new Error(`Prompt blocked: ${data.promptFeedback.blockReason}`);
            e.category = 'BAD_REQUEST';
            throw e;
          }

          const candidate = data?.candidates?.[0];
          const parts = candidate?.content?.parts || [];
          const answerParts = parts.filter((p) => !p.thought);
          const text = (answerParts.length ? answerParts : parts).map((p) => p.text || '').join('');
          const hasThought = parts.some((p) => p.thought && p.text);
          const finishReason = candidate?.finishReason || '';
          return { text, hasReasoning: hasThought, finishReason };
        }
      },

      groq: {
        id: 'groq',
        name: 'GroqCloud',
        homeUrl: 'https://console.groq.com/',
        apiKeyUrl: 'https://console.groq.com/keys',
        protocol: 'openai-chat',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: () => 'https://api.groq.com/openai/v1',
        entrypointFor: () => 'https://api.groq.com/openai/v1/chat/completions',
        openAICompatUrl: () => 'https://api.groq.com/openai/v1/chat/completions',
        detect: (k) => /^gsk_[0-9A-Za-z\-_]{20,}$/.test(k),

        async listModels(key, helpers) {
          const data = await helpers.fetchJson('https://api.groq.com/openai/v1/models', {
            headers: { Authorization: `Bearer ${key}` }
          });
          const seen = new Set();
          return (data.data || [])
            .filter((m) => m.id && !seen.has(m.id) && seen.add(m.id))
            .map((m) => ({
              id: m.id,
              contextLength: m.context_window || '',
              outputTokenLimit: m.max_completion_tokens || '',
              isNonChat:
                m.active === false ||
                /whisper|tts|playai|orpheus|prompt-guard|llama-guard|safeguard/i.test(m.id)
            }));
        },

        infer: (key, model, prompt, maxTokens, helpers, _keyEntry, modelObj) =>
          helpers.openAICompatInfer(
            'https://api.groq.com/openai/v1/chat/completions',
            key,
            model,
            prompt,
            maxTokens,
            {},
            modelObj
          )
      },

      openrouter: {
        id: 'openrouter',
        name: 'OpenRouter',
        homeUrl: 'https://openrouter.ai/',
        apiKeyUrl: 'https://openrouter.ai/keys',
        protocol: 'openai-chat',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: () => 'https://openrouter.ai/api/v1',
        entrypointFor: () => 'https://openrouter.ai/api/v1/chat/completions',
        openAICompatUrl: () => 'https://openrouter.ai/api/v1/chat/completions',
        detect: (k) => /^sk-or-(?:v1-)?[0-9A-Za-z\-_]{20,}$/.test(k),

        async listModels(key, helpers, cfg) {
          // /models is public on OpenRouter, so validate the key against /auth/key first.
          await helpers.fetchJson('https://openrouter.ai/api/v1/auth/key', {
            headers: { Authorization: `Bearer ${key}` }
          });
          const data = await helpers.fetchJson('https://openrouter.ai/api/v1/models', {
            headers: { Authorization: `Bearer ${key}` }
          });
          const seen = new Set();
          let models = (data.data || [])
            .filter((m) => m.id && !seen.has(m.id) && seen.add(m.id))
            .map((m) => {
              const outMods = m.architecture?.output_modalities;
              const nonTextOut = Array.isArray(outMods) && outMods.length > 0 && !outMods.includes('text');
              return {
                id: m.id,
                contextLength: m.context_length || '',
                outputTokenLimit: m.top_provider?.max_completion_tokens || '',
                isNonChat: nonTextOut || /embed|whisper|tts|flux|image|dall-e|stable-diffusion/i.test(m.id)
              };
            });
          if (cfg.openRouterFreeOnly) models = models.filter((m) => m.id.endsWith(':free'));
          return models;
        },

        infer: (key, model, prompt, maxTokens, helpers, _keyEntry, modelObj) => {
          const referer =
            typeof location !== 'undefined' && location.origin && location.origin !== 'null'
              ? location.origin
              : 'https://aurelia.local';
          return helpers.openAICompatInfer(
            'https://openrouter.ai/api/v1/chat/completions',
            key,
            model,
            prompt,
            maxTokens,
            { 'HTTP-Referer': referer, 'X-Title': 'Aurelia Code Benchmark' },
            modelObj
          );
        }
      },

      cloudflare: {
        id: 'cloudflare',
        name: 'Cloudflare Workers AI',
        homeUrl: 'https://dash.cloudflare.com/',
        apiKeyUrl: 'https://dash.cloudflare.com/profile/api-tokens',
        protocol: 'cloudflare-ai-run',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: (meta) => `https://api.cloudflare.com/client/v4/accounts/${meta?.accountId || '{account_id}'}/ai`,
        entrypointFor: (model, meta) =>
          `https://api.cloudflare.com/client/v4/accounts/${meta?.accountId || '{account_id}'}/ai/run/${model}`,
        openAICompatUrl: (meta) =>
          `https://api.cloudflare.com/client/v4/accounts/${meta?.accountId || '{account_id}'}/ai/v1/chat/completions`,
        detect: () => false,

        async resolveAccountId(key, explicitAcc, helpers) {
          if (explicitAcc) return explicitAcc;
          const res = await helpers.fetchJson('https://api.cloudflare.com/client/v4/accounts?per_page=50', {
            headers: { Authorization: `Bearer ${key}` }
          });
          const id = res?.result?.[0]?.id;
          if (!id) {
            const e = new Error(
              'Cloudflare account_id missing and could not be auto-discovered (add Account ID in settings or grant Account:Read).'
            );
            e.category = 'AUTH_ERROR';
            throw e;
          }
          return id;
        },

        async listModels(key, helpers, cfg, keyEntry) {
          const accId = await this.resolveAccountId(key, keyEntry.accountId || cfg.cloudflareAccountId, helpers);
          keyEntry.resolvedAccountId = accId;

          const models = [];
          const seen = new Set();
          let page = 1;
          let totalPages = 1;

          try {
            do {
              const url = `https://api.cloudflare.com/client/v4/accounts/${accId}/ai/models/search?per_page=100&page=${page}`;
              const data = await helpers.fetchJson(url, { headers: { Authorization: `Bearer ${key}` } });
              const batch = data.result || [];
              for (const m of batch) {
                const id = m.name || m.id;
                if (!id || seen.has(id)) continue;
                seen.add(id);
                const taskName = m.task?.name || '';
                const isTextGen = !taskName || /text\s*generation|chat/i.test(taskName);
                models.push({
                  id,
                  contextLength: '',
                  isNonChat: !isTextGen
                });
              }
              const info = data.result_info || {};
              if (info.total_pages) totalPages = info.total_pages;
              else if (info.total_count && info.per_page) totalPages = Math.ceil(info.total_count / info.per_page);
              else if (batch.length < 100) break;
              page++;
            } while (page <= totalPages && page <= 25);

            if (models.length) return models;
          } catch (err) {
            if (err.category === 'AUTH_ERROR' || err.category === 'ACCESS_DENIED' || err.category === 'CORS_BLOCKED') {
              throw err;
            }
            addLog(`[cloudflare] Catalog search failed (${err.message}); using fallback model list.`);
          }

          return [
            '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
            '@cf/meta/llama-3.1-8b-instruct',
            '@cf/qwen/qwen2.5-coder-32b-instruct',
            '@cf/mistral/mistral-7b-instruct-v0.2'
          ].map((id) => ({ id, contextLength: '', isNonChat: false }));
        },

        async infer(key, model, prompt, maxTokens, helpers, keyEntry, modelObj) {
          const accId = keyEntry.resolvedAccountId || keyEntry.accountId || helpers.cfg.cloudflareAccountId;
          const ep = this.entrypointFor(model, { accountId: accId });
          try {
            const data = await helpers.fetchJson(ep, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
              body: JSON.stringify({
                messages: [{ role: 'user', content: prompt }],
                max_tokens: maxTokens,
                temperature: 0
              })
            });
            const text =
              data?.result?.response ??
              data?.result?.choices?.[0]?.message?.content ??
              data?.choices?.[0]?.message?.content ??
              '';
            const reasoning =
              data?.result?.reasoning_content ??
              data?.result?.choices?.[0]?.message?.reasoning_content ??
              '';
            if (String(text).trim() || reasoning) {
              return { text: String(text), hasReasoning: Boolean(reasoning) };
            }
          } catch (err) {
            if (err.category !== 'BAD_REQUEST') throw err;
          }

          // Fallback to Cloudflare's OpenAI-compatible endpoint for newer / reasoning models
          const compatUrl = this.openAICompatUrl({ accountId: accId });
          return helpers.openAICompatInfer(compatUrl, key, model, prompt, maxTokens, {}, modelObj);
        }
      },

      mistral: {
        id: 'mistral',
        name: 'Mistral AI',
        homeUrl: 'https://console.mistral.ai/',
        apiKeyUrl: 'https://console.mistral.ai/api-keys',
        protocol: 'openai-chat',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: () => 'https://api.mistral.ai/v1',
        entrypointFor: () => 'https://api.mistral.ai/v1/chat/completions',
        openAICompatUrl: () => 'https://api.mistral.ai/v1/chat/completions',
        detect: () => false,

        async listModels(key, helpers) {
          const data = await helpers.fetchJson('https://api.mistral.ai/v1/models', {
            headers: { Authorization: `Bearer ${key}` }
          });
          const seen = new Set();
          return (data.data || [])
            .filter((m) => m.id && !seen.has(m.id) && seen.add(m.id))
            .map((m) => ({
              id: m.id,
              contextLength: m.max_context_length || '',
              isNonChat:
                m.capabilities?.completion_chat === false ||
                /embed|ocr|moderation|voxtral/i.test(m.id)
            }));
        },

        infer: (key, model, prompt, maxTokens, helpers, _keyEntry, modelObj) =>
          helpers.openAICompatInfer(
            'https://api.mistral.ai/v1/chat/completions',
            key,
            model,
            prompt,
            maxTokens,
            {},
            modelObj
          )
      },

      nvidia: {
        id: 'nvidia',
        name: 'NVIDIA NIM',
        homeUrl: 'https://build.nvidia.com/',
        apiKeyUrl: 'https://build.nvidia.com/settings/api-keys',
        protocol: 'openai-chat',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: () => 'https://integrate.api.nvidia.com/v1',
        entrypointFor: () => 'https://integrate.api.nvidia.com/v1/chat/completions',
        openAICompatUrl: () => 'https://integrate.api.nvidia.com/v1/chat/completions',
        detect: (k) => /^nvapi-[0-9A-Za-z\-_]{20,}$/.test(k),

        async listModels(key, helpers) {
          const data = await helpers.fetchJson('https://integrate.api.nvidia.com/v1/models', {
            headers: { Authorization: `Bearer ${key}` }
          });
          const seen = new Set();
          return (data.data || [])
            .filter((m) => m.id && !seen.has(m.id) && seen.add(m.id))
            .map((m) => ({
              id: m.id,
              contextLength: '',
              isNonChat: /embed|rerank|nemo-guard|parakeet|riva|nvclip|cosmos|vila|deplot|paligemma|ocdrnet|edify|stable-diffusion|flux|streampetr/i.test(
                m.id
              )
            }));
        },

        infer: (key, model, prompt, maxTokens, helpers, _keyEntry, modelObj) =>
          helpers.openAICompatInfer(
            'https://integrate.api.nvidia.com/v1/chat/completions',
            key,
            model,
            prompt,
            maxTokens,
            {},
            modelObj
          )
      },

      vercel: {
        id: 'vercel',
        name: 'Vercel AI Gateway',
        homeUrl: 'https://vercel.com/ai-gateway',
        apiKeyUrl: 'https://vercel.com/dashboard',
        protocol: 'openai-chat',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: () => 'https://ai-gateway.vercel.sh/v1',
        entrypointFor: () => 'https://ai-gateway.vercel.sh/v1/chat/completions',
        openAICompatUrl: () => 'https://ai-gateway.vercel.sh/v1/chat/completions',
        detect: (k) => /^(?:vck_|vercel_)[0-9A-Za-z\-_]{16,}$/.test(k),

        async listModels(key, helpers) {
          const data = await helpers.fetchJson('https://ai-gateway.vercel.sh/v1/models', {
            headers: { Authorization: `Bearer ${key}` }
          });
          const seen = new Set();
          return (data.data || [])
            .filter((m) => m.id && !seen.has(m.id) && seen.add(m.id))
            .map((m) => ({
              id: m.id,
              contextLength: m.context_window || '',
              isNonChat:
                (m.type && m.type !== 'language' && m.type !== 'chat') ||
                /embed|image|whisper|tts|dall-e/i.test(m.id)
            }));
        },

        infer: (key, model, prompt, maxTokens, helpers, _keyEntry, modelObj) =>
          helpers.openAICompatInfer(
            'https://ai-gateway.vercel.sh/v1/chat/completions',
            key,
            model,
            prompt,
            maxTokens,
            {},
            modelObj
          )
      },

      zai: {
        id: 'zai',
        name: 'Z.ai (GLM)',
        homeUrl: 'https://z.ai/model-api',
        apiKeyUrl: 'https://docs.z.ai/devpack/notice/api-key-management',
        protocol: 'openai-chat',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: (meta) => (meta?.zaiBaseUrl || state.config.zaiBaseUrl).replace(/\/$/, ''),
        entrypointFor: (_, meta) =>
          `${(meta?.zaiBaseUrl || state.config.zaiBaseUrl).replace(/\/$/, '')}/chat/completions`,
        openAICompatUrl: (meta) =>
          `${(meta?.zaiBaseUrl || state.config.zaiBaseUrl).replace(/\/$/, '')}/chat/completions`,
        detect: (k) => /^[0-9a-fA-F]{16,48}\.[0-9A-Za-z\-_]{10,}$/.test(k),

        async listModels(key, helpers, cfg) {
          const base = cfg.zaiBaseUrl.replace(/\/$/, '');
          const candidateUrls = [`${base}/models`];
          if (base !== 'https://api.z.ai/api/paas/v4') {
            candidateUrls.push('https://api.z.ai/api/paas/v4/models');
          }

          for (const url of candidateUrls) {
            try {
              const data = await helpers.fetchJson(url, {
                headers: { Authorization: `Bearer ${key}` }
              });
              const seen = new Set();
              const list = (data.data || [])
                .filter((m) => m.id && !seen.has(m.id) && seen.add(m.id))
                .map((m) => ({
                  id: m.id,
                  contextLength: m.context_length || '',
                  isNonChat: /cogview|cogvideo|embedding|rerank/i.test(m.id)
                }));
              if (list.length) return list;
            } catch (err) {
              if (err.category === 'AUTH_ERROR' || err.category === 'ACCESS_DENIED' || err.category === 'CORS_BLOCKED') {
                throw err;
              }
            }
          }

          addLog('[zai] /models unavailable; using fallback GLM catalog.');
          return [
            'glm-4.7',
            'glm-4.6',
            'glm-4.5',
            'glm-4.5-air',
            'glm-4.5-airx',
            'glm-4.5-flash',
            'glm-4-plus',
            'glm-4-air',
            'glm-4-flash',
            'glm-z1-air',
            'glm-z1-flash'
          ].map((id) => ({
            id,
            contextLength: '',
            isNonChat: false
          }));
        },

        infer: (key, model, prompt, maxTokens, helpers, _keyEntry, modelObj) =>
          helpers.openAICompatInfer(
            `${helpers.cfg.zaiBaseUrl.replace(/\/$/, '')}/chat/completions`,
            key,
            model,
            prompt,
            maxTokens,
            {},
            modelObj
          )
      },

      cohere: {
        id: 'cohere',
        name: 'Cohere',
        homeUrl: 'https://dashboard.cohere.com/',
        apiKeyUrl: 'https://dashboard.cohere.com/api-keys',
        protocol: 'cohere-v2-chat',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: () => 'https://api.cohere.com/v2',
        entrypointFor: () => 'https://api.cohere.com/v2/chat',
        openAICompatUrl: () => 'https://api.cohere.com/compatibility/v1/chat/completions',
        detect: (k) => /^co_[0-9A-Za-z\-_]{20,}$/.test(k),

        async listModels(key, helpers) {
          const models = [];
          const seen = new Set();
          let pageToken = '';
          let pageCount = 0;
          do {
            const url =
              'https://api.cohere.com/v1/models?page_size=1000' +
              (pageToken ? `&page_token=${encodeURIComponent(pageToken)}` : '');
            const data = await helpers.fetchJson(url, { headers: { Authorization: `Bearer ${key}` } });
            for (const m of data.models || []) {
              if (!m.name || seen.has(m.name)) continue;
              seen.add(m.name);
              models.push({
                id: m.name,
                contextLength: m.context_length || '',
                isNonChat: Array.isArray(m.endpoints) ? !m.endpoints.includes('chat') : /embed|rerank/i.test(m.name)
              });
            }
            pageToken = data.next_page_token || '';
            pageCount++;
          } while (pageToken && pageCount < 25);
          return models;
        },

        async infer(key, model, prompt, maxTokens, helpers) {
          const data = await helpers.fetchJson('https://api.cohere.com/v2/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
            body: JSON.stringify({
              model,
              messages: [{ role: 'user', content: prompt }],
              max_tokens: maxTokens,
              temperature: 0
            })
          });
          const parts = data?.message?.content || [];
          const textParts = parts.filter((c) => c.type === 'text' || (!c.type && typeof c.text === 'string'));
          const text = textParts.map((c) => c.text || '').join('');
          const hasReasoning = parts.some((c) => c.type === 'thinking' || Boolean(c.thinking));
          return { text, hasReasoning, finishReason: data?.finish_reason || '' };
        }
      },

      cerebras: {
        id: 'cerebras',
        name: 'Cerebras',
        homeUrl: 'https://cloud.cerebras.ai/',
        apiKeyUrl: 'https://cloud.cerebras.ai/',
        protocol: 'openai-chat',
        authScheme: 'bearer_header',
        authHeader: 'Authorization',
        authPrefix: 'Bearer ',
        baseUrl: () => 'https://api.cerebras.ai/v1',
        entrypointFor: () => 'https://api.cerebras.ai/v1/chat/completions',
        openAICompatUrl: () => 'https://api.cerebras.ai/v1/chat/completions',
        detect: (k) => /^csk-[0-9A-Za-z\-_]{20,}$/.test(k),

        async listModels(key, helpers) {
          const data = await helpers.fetchJson('https://api.cerebras.ai/v1/models', {
            headers: { Authorization: `Bearer ${key}` }
          });
          const seen = new Set();
          return (data.data || [])
            .filter((m) => m.id && !seen.has(m.id) && seen.add(m.id))
            .map((m) => ({
              id: m.id,
              contextLength: '',
              isNonChat: /embed|whisper|tts/i.test(m.id)
            }));
        },

        infer: (key, model, prompt, maxTokens, helpers, _keyEntry, modelObj) =>
          helpers.openAICompatInfer(
            'https://api.cerebras.ai/v1/chat/completions',
            key,
            model,
            prompt,
            maxTokens,
            {},
            modelObj
          )
      }
    };

    const requiredServiceFunctions = ['baseUrl', 'entrypointFor', 'openAICompatUrl', 'detect', 'listModels', 'infer'];
    const serviceIssues = Object.entries(SERVICES).flatMap(([serviceId, service]) => {
      const missing = requiredServiceFunctions.filter((name) => typeof service[name] !== 'function');
      return service.id !== serviceId || !service.name || missing.length
        ? [`${serviceId}: ${service.id !== serviceId ? 'id mismatch' : ''}${!service.name ? ' missing name' : ''}${missing.length ? ` missing ${missing.join(', ')}` : ''}`.trim()]
        : [];
    });
    if (serviceIssues.length) {
      throw new Error(`Invalid benchmark service registry: ${serviceIssues.join('; ')}`);
    }

    /* ======================================================================
       2. Persistent State & Live Telemetry Tracking
       ====================================================================== */
    const state = {
      activeTab: 'keys',
      filterText: '',
      running: false,
      abortController: null,
      keys: ctx.storage.get('keys', []),
      results: ctx.storage.get('results', {}),
      retryQueue: ctx.storage.get('retryQueue', []),
      logs: [],
      telemetry: {
        stage: 'IDLE',
        detail: 'Upload keys and click Bench All (Parallel) or ▶ on any service tile.',
        startedAt: 0,
        authDone: 0,
        authTotal: 0,
        modelsTotal: 0,
        modelsDone: 0,
        runPass: 0,
        runRetry: 0,
        runFail: 0,
        runSkip: 0,
        lastEvent: '',
        activeWorkers: new Map(),
        serviceProgress: {}
      },
      config: {
        corsProxy: '',
        cloudflareAccountId: '',
        zaiBaseUrl: 'https://api.z.ai/api/paas/v4',
        concurrency: 2,
        delayMs: 250,
        timeoutMs: 45000,
        skipNonChat: true,
        openRouterFreeOnly: false,
        randomizeExamSeed: true,
        includeRawKeyInCsv: false,
        expandCsvPerKey: false,
        ...ctx.storage.get('config', {})
      }
    };

    const clampConfigNumber = (value, min, max, fallback, integer = false) => {
      if (String(value ?? '').trim() === '') return fallback;
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) return fallback;
      const bounded = Math.min(max, Math.max(min, parsed));
      return integer ? Math.round(bounded) : bounded;
    };

    state.config.concurrency = clampConfigNumber(state.config.concurrency, 1, 8, 2, true);
    state.config.delayMs = clampConfigNumber(state.config.delayMs, 0, 5000, 250);
    state.config.timeoutMs = clampConfigNumber(state.config.timeoutMs, 5000, 120000, 45000);

    const syncVerifiedModelsToGlobalStorage = () => {
      const passed = Object.values(state.results).filter((r) => r.status === 'PASS');
      const catalog = passed.map((r) => {
        const svcKeys = state.keys.filter((k) => k.service === r.serviceId && k.authStatus === 'valid');
        return {
          serviceId: r.serviceId,
          serviceName: r.serviceName,
          modelId: r.modelId,
          baseUrl: r.baseUrl,
          endpointUrl: r.entrypoint,
          openaiCompatEndpoint: r.openAICompatUrl,
          protocol: r.protocol,
          authScheme: r.authScheme,
          authHeader: r.authHeader,
          authPrefix: r.authPrefix,
          accountId: r.accountId || '',
          corsProxy: state.config.corsProxy || '',
          pingMs: r.pingMs,
          examMs: r.examMs,
          strictFormat: Boolean(r.strictFormat),
          contextLength: r.contextLength || '',
          apiKeys: svcKeys.map((k) => k.rawKey),
          verifiedAt: r.verifiedAt
        };
      });
      ctx.storage.raw.set(VERIFIED_MODELS_LS_KEY, catalog);
      ctx.events.emit('ai-benchmark:updated', catalog);
    };

    const persistState = () => {
      ctx.storage.set('keys', state.keys);
      ctx.storage.set('results', state.results);
      ctx.storage.set('retryQueue', state.retryQueue);
      ctx.storage.set('config', state.config);
      syncVerifiedModelsToGlobalStorage();
    };

    const esc = (s = '') =>
      String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

    const maskKey = (k = '') => (k.length <= 10 ? '****' : `${k.slice(0, 6)}…${k.slice(-4)}`);

    const formatDuration = (ms) => {
      const totalSec = Math.max(0, Math.round(ms / 1000));
      const m = Math.floor(totalSec / 60);
      const s = totalSec % 60;
      if (m >= 60) {
        const h = Math.floor(m / 60);
        return `${h}h ${m % 60}m`;
      }
      return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
    };

    const sleep = (ms, signal) =>
      new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
        const onAbort = () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        signal?.addEventListener('abort', onAbort, { once: true });
      });

    const addLog = (msg) => {
      const line = `[${new Date().toLocaleTimeString([], { hour12: false })}] ${msg}`;
      state.logs.unshift(line);
      if (state.logs.length > 350) state.logs.pop();
      state.telemetry.lastEvent = msg;
      ctx.ui.logOutput(msg);
    };

    /* ======================================================================
       3. Robust CSV / TSV / Semicolon / .env Parser & Key Auto-Detector
       ====================================================================== */
    const KNOWN_KEY_EXTRACT_RE =
      /(AQ\.[0-9A-Za-z\-_]{16,}|AIza[0-9A-Za-z\-_]{16,}|gsk_[0-9A-Za-z\-_]{20,}|sk-or-(?:v1-)?[0-9A-Za-z\-_]{20,}|nvapi-[0-9A-Za-z\-_]{20,}|(?:vck_|vercel_)[0-9A-Za-z\-_]{16,}|csk-[0-9A-Za-z\-_]{20,}|co_[0-9A-Za-z\-_]{20,}|[0-9a-fA-F]{16,48}\.[0-9A-Za-z\-_]{10,})/;

    const normalizeServiceId = (raw = '') => {
      const s = raw.trim().toLowerCase();
      if (!s) return '';
      if (/gemini|google|aistudio|ai\s*studio|generativelanguage/.test(s)) return 'gemini';
      if (s.includes('groq')) return 'groq';
      if (s.includes('openrouter') || s.includes('open router')) return 'openrouter';
      if (s.includes('cloudflare') || s === 'cf' || s.includes('workers ai')) return 'cloudflare';
      if (s.includes('mistral')) return 'mistral';
      if (s.includes('nvidia') || s.includes('nim')) return 'nvidia';
      if (s.includes('vercel')) return 'vercel';
      if (s.includes('z.ai') || s === 'zai' || s.includes('glm') || s.includes('zhipu')) return 'zai';
      if (s.includes('cohere')) return 'cohere';
      if (s.includes('cerebras')) return 'cerebras';
      return '';
    };

    const cleanRawToken = (val = '') => {
      let s = String(val || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
      if (/^bearer\s+/i.test(s)) s = s.replace(/^bearer\s+/i, '').trim();
      const envMatch = s.match(/^[A-Z0-9_]+_?(?:KEY|TOKEN|SECRET)\s*=\s*(.+)$/i);
      if (envMatch) s = envMatch[1].trim();
      s = s.replace(/^['"`]+|['"`]+$/g, '').trim();
      const embedded = s.match(KNOWN_KEY_EXTRACT_RE);
      if (embedded) return embedded[1];
      return s;
    };

    const detectServiceFromKey = (rawKey) => {
      const cleaned = cleanRawToken(rawKey);
      for (const svc of Object.values(SERVICES)) {
        if (svc.detect(cleaned)) return svc.id;
      }
      return 'ambiguous';
    };

    const redetectAllKeys = () => {
      let fixed = 0;
      for (const k of state.keys) {
        const cleaned = cleanRawToken(k.rawKey);
        if (cleaned !== k.rawKey) {
          k.rawKey = cleaned;
          k.maskedKey = maskKey(cleaned);
        }
        const det = detectServiceFromKey(k.rawKey);
        if (det !== 'ambiguous' && k.service !== det) {
          k.service = det;
          k.authStatus = 'pending';
          fixed++;
        } else if (k.service === 'ambiguous' && k.label) {
          const fromLbl = normalizeServiceId(k.label);
          if (fromLbl) {
            k.service = fromLbl;
            fixed++;
          }
        }
      }
      persistState();
      return fixed;
    };

    const detectCsvDelimiter = (text) => {
      const firstLine = text.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith('#')) || '';
      const counts = [
        [',', (firstLine.match(/,/g) || []).length],
        [';', (firstLine.match(/;/g) || []).length],
        ['\t', (firstLine.match(/\t/g) || []).length]
      ].sort((a, b) => b[1] - a[1]);
      return counts[0][1] > 0 ? counts[0][0] : ',';
    };

    const parseCsvRows = (text) => {
      const clean = text.replace(/^\uFEFF/, '');
      const delim = detectCsvDelimiter(clean);
      const rows = [];
      let row = [];
      let field = '';
      let inQuotes = false;

      for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        const next = clean[i + 1];
        if (inQuotes) {
          if (ch === '"' && next === '"') {
            field += '"';
            i++;
          } else if (ch === '"') {
            inQuotes = false;
          } else {
            field += ch;
          }
        } else if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && next === '\n') i++;
          row.push(field.trim());
          if (row.some((c) => c !== '')) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
      row.push(field.trim());
      if (inQuotes) throw new Error('Unterminated quoted field in imported data.');
      if (row.some((c) => c !== '')) rows.push(row);
      return rows;
    };

    const importKeysFromText = (rawText) => {
      const rows = parseCsvRows(rawText);
      if (!rows.length) return { added: 0, updated: 0, byService: {} };

      const normHeaders = rows[0].map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const keyHeaderTokens = new Set([
        'apikey',
        'key',
        'keys',
        'token',
        'secret',
        'secretkey',
        'apikeyvalue',
        'geminikey',
        'googlekey',
        'value'
      ]);
      const svcHeaderTokens = new Set(['service', 'provider', 'vendor', 'platform', 'source']);
      const accHeaderTokens = new Set(['accountid', 'cfaccount', 'cfaccountid']);
      const lblHeaderTokens = new Set(['label', 'name', 'note', 'notes', 'alias']);

      const row0HasActualKey = rows[0].some((cell) => detectServiceFromKey(cell) !== 'ambiguous');
      const hasHeader =
        !row0HasActualKey &&
        normHeaders.some((h) => keyHeaderTokens.has(h) || svcHeaderTokens.has(h) || h.includes('apikey') || h.includes('service'));

      const keyCol = hasHeader
        ? normHeaders.findIndex((h) => keyHeaderTokens.has(h) || h.includes('apikey') || h.endsWith('key') || h.endsWith('token'))
        : -1;
      const svcCol = hasHeader ? normHeaders.findIndex((h) => svcHeaderTokens.has(h)) : -1;
      const accCol = hasHeader ? normHeaders.findIndex((h) => accHeaderTokens.has(h)) : -1;
      const lblCol = hasHeader ? normHeaders.findIndex((h) => lblHeaderTokens.has(h)) : -1;

      const dataRows = hasHeader ? rows.slice(1) : rows;
      let added = 0;
      let updated = 0;
      const byService = {};

      for (const r of dataRows) {
        if (!r.length || r[0].startsWith('#')) continue;

        let candidateCell = keyCol >= 0 ? r[keyCol] || '' : '';
        if (!candidateCell || detectServiceFromKey(candidateCell) === 'ambiguous') {
          const knownInRow = r.find((c) => detectServiceFromKey(c) !== 'ambiguous');
          if (knownInRow) candidateCell = knownInRow;
          else if (!candidateCell) {
            candidateCell =
              r.find((c) => cleanRawToken(c).length >= 18 && !cleanRawToken(c).includes(' ') && !normalizeServiceId(c)) ||
              r[0];
          }
        }

        let rawKey = cleanRawToken(candidateCell);
        if (!rawKey) continue;

        let accountId = accCol >= 0 ? cleanRawToken(r[accCol] || '') : '';
        let explicitService = svcCol >= 0 ? normalizeServiceId(r[svcCol] || '') : '';
        if (!explicitService) {
          for (const c of r) {
            if (cleanRawToken(c) === rawKey) continue;
            const inferred = normalizeServiceId(c);
            if (inferred) {
              explicitService = inferred;
              break;
            }
          }
        }
        const label = lblCol >= 0 ? r[lblCol] || '' : '';

        if (rawKey.includes(':') && !rawKey.startsWith('http')) {
          const [maybeAcc, maybeTok] = rawKey.split(':');
          if (maybeAcc.length >= 20 && maybeTok.length >= 20) {
            accountId = accountId || maybeAcc;
            rawKey = maybeTok;
            explicitService = explicitService || 'cloudflare';
          }
        }

        const detected = detectServiceFromKey(rawKey);
        const service = detected !== 'ambiguous' ? detected : explicitService || 'ambiguous';

        const existing = state.keys.find((k) => k.rawKey === rawKey);
        if (existing) {
          let changed = false;
          if (existing.service === 'ambiguous' && service !== 'ambiguous') {
            existing.service = service;
            existing.authStatus = 'pending';
            changed = true;
          }
          if (!existing.accountId && accountId) {
            existing.accountId = accountId;
            changed = true;
          }
          if (!existing.label && label) {
            existing.label = label;
            changed = true;
          }
          if (changed) {
            updated++;
            byService[existing.service] = (byService[existing.service] || 0) + 1;
          }
          continue;
        }

        state.keys.push({
          id: `k_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          rawKey,
          maskedKey: maskKey(rawKey),
          service,
          accountId,
          label,
          authStatus: 'pending',
          authError: ''
        });
        byService[service] = (byService[service] || 0) + 1;
        added++;
      }

      persistState();
      return { added, updated, byService };
    };

    /* ======================================================================
       4. Phase 2: Complex Integer Math & Deterministic Delimiter Exam
       ====================================================================== */
    const buildMathExam = (seed) => {
      seed = clampConfigNumber(seed, 1, 1000000, 1, true);
      const a0 = 5 + (seed % 7);
      let a = a0;
      for (let n = 1; n <= 6; n++) a = (3 * a + n * n + 5) % 101;
      const stepA = a;

      const m = [
        [4, -3, 2],
        [5, 7 + (seed % 3), -1],
        [-2, 3, 6]
      ];
      const stepB =
        m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
        m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
        m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

      const gcd = (x, y) => (y === 0 ? x : gcd(y, x % y));
      let stepC = 0;
      const limit = 50 + (seed % 15);
      for (let k = 1; k <= limit; k++) {
        if (gcd(k, 12) === 1 && k % 5 === 1) stepC += k;
      }

      const finalResult = stepA * stepB + stepC;
      const checksum = ((stepA + stepB + stepC + finalResult) % 9973 + 9973) % 9973;

      const prompt = `Solve this 5-part exact integer math exam carefully. Output ONLY the exact block below.

1. Recurrence: Let a_0 = ${a0}. For n = 1..6, compute a_n = (3 * a_{n-1} + n^2 + 5) mod 101. Let STEP_A = a_6.
2. Determinant: Compute exact integer STEP_B = det(M) where M rows are [${m[0].join(', ')}], [${m[1].join(', ')}], [${m[2].join(', ')}].
3. Filtered Sum: Let STEP_C be the sum of all integers k with 1 <= k <= ${limit} where gcd(k, 12) = 1 AND k mod 5 = 1.
4. Combined Value: Let FINAL_RESULT = (STEP_A * STEP_B) + STEP_C.
5. Checksum: Let CHECKSUM = (STEP_A + STEP_B + STEP_C + FINAL_RESULT) mod 9973.

STRICT OUTPUT FORMAT (parsed deterministically by line; no markdown fences, no extra lines inside):
<<<AURELIA_ANSWER_START>>>
L1: STEP_A=<integer>
L2: STEP_B=<integer>
L3: STEP_C=<integer>
L4: FINAL_RESULT=<integer>
L5: CHECKSUM=<integer>
<<<AURELIA_ANSWER_END>>>`;

      return { prompt, expected: { stepA, stepB, stepC, finalResult, checksum } };
    };

    const verifyMathExam = (rawText, expected) => {
      const cleaned = String(rawText || '')
        .replace(/<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>/gi, '')
        .trim();
      const match = cleaned.match(/<<<AURELIA_ANSWER_START>>>\s*([\s\S]*?)\s*<<<AURELIA_ANSWER_END>>>/);
      if (!match) {
        return { passed: false, reason: 'Missing delimiter block <<<AURELIA_ANSWER_START>>>...<<<AURELIA_ANSWER_END>>>' };
      }
      const lines = match[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length !== 5) {
        return { passed: false, reason: `Expected 5 lines inside block, got ${lines.length}` };
      }

      const rules = [
        ['stepA', /^L1:\s*STEP_A=(-?\d+)$/],
        ['stepB', /^L2:\s*STEP_B=(-?\d+)$/],
        ['stepC', /^L3:\s*STEP_C=(-?\d+)$/],
        ['finalResult', /^L4:\s*FINAL_RESULT=(-?\d+)$/],
        ['checksum', /^L5:\s*CHECKSUM=(-?\d+)$/]
      ];
      for (let i = 0; i < 5; i++) {
        const [field, regex] = rules[i];
        const m = lines[i].match(regex);
        if (!m) return { passed: false, reason: `Line ${i + 1} format mismatch: "${lines[i]}"` };
        if (Number(m[1]) !== expected[field]) {
          return { passed: false, reason: `Math mismatch on ${field}: got ${m[1]}, expected ${expected[field]}` };
        }
      }
      const strictClean = cleaned.startsWith('<<<AURELIA_ANSWER_START>>>') && cleaned.endsWith('<<<AURELIA_ANSWER_END>>>');
      return { passed: true, strictClean };
    };

    /* ======================================================================
       5. HTTP Fetch, Timeouts, Granular Error Classification & OpenAI Compat
       ====================================================================== */
    const RETRYABLE_CATEGORIES = new Set(['RATE_LIMIT', 'HIGH_DEMAND', 'SERVER_ERROR']);
    const KEY_ROTATABLE_CATEGORIES = new Set(['RATE_LIMIT', 'HIGH_DEMAND', 'SERVER_ERROR', 'AUTH_ERROR', 'QUOTA_EXCEEDED', 'ACCESS_DENIED']);

    const classifyError = (status, bodyText = '') => {
      const lower = String(bodyText || '').toLowerCase();
      if (status === 402 || /insufficient_quota|insufficient credits|credit balance|billing|exceeded your current quota|payment required/.test(lower)) {
        return 'QUOTA_EXCEEDED';
      }
      if (status === 429 || /rate.?limit|too many requests|resource_exhausted|requests per min|tokens per min/.test(lower)) {
        return 'RATE_LIMIT';
      }
      if (status === 408 || status === 502 || status === 503 || status === 504 || status === 529 || /high demand|overload|capacity|try again|currently loading|temporarily unavailable|upstream/.test(lower)) {
        return 'HIGH_DEMAND';
      }
      if (status === 500) return 'SERVER_ERROR';
      if (status === 401 || /invalid api key|incorrect api key|unauthorized|invalid_api_key/.test(lower)) {
        return 'AUTH_ERROR';
      }
      if (status === 403 || /permission|gated|not allowed|forbidden|region|country|eula|terms/.test(lower)) {
        return 'ACCESS_DENIED';
      }
      if (status === 404 || /not found|does not exist|decommissioned|deprecated|unknown model/.test(lower)) {
        return 'NOT_FOUND';
      }
      if (status === 400 || status === 422) return 'BAD_REQUEST';
      return 'HARD_FAIL';
    };

    const parseRetryAfterMs = (res) => {
      const ra = res?.headers?.get?.('retry-after');
      if (!ra) return 0;
      const secs = Number(ra);
      if (Number.isFinite(secs) && secs >= 0) return Math.min(15000, Math.round(secs * 1000));
      const dateMs = Date.parse(ra);
      if (Number.isFinite(dateMs)) return Math.min(15000, Math.max(0, dateMs - Date.now()));
      return 0;
    };

    const makeHelpers = () => ({
      cfg: state.config,

      async fetchJson(rawUrl, options = {}) {
        const targetUrl = state.config.corsProxy ? `${state.config.corsProxy}${encodeURIComponent(rawUrl)}` : rawUrl;
        const controller = new AbortController();
        const masterSignal = state.abortController?.signal;
        const onMasterAbort = () => controller.abort();
        masterSignal?.addEventListener('abort', onMasterAbort, { once: true });

        let timedOut = false;
        const timeoutMs = Math.max(5000, Number(state.config.timeoutMs) || 45000);
        const timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs);

        let res;
        try {
          res = await fetch(targetUrl, { ...options, signal: controller.signal });
        } catch (err) {
          if (masterSignal?.aborted) throw new DOMException('Aborted', 'AbortError');
          if (timedOut) {
            const e = new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s`);
            e.category = 'HIGH_DEMAND';
            throw e;
          }
          const e = new Error(`Network / CORS blocked (${rawUrl})`);
          e.category = 'CORS_BLOCKED';
          throw e;
        } finally {
          clearTimeout(timer);
          masterSignal?.removeEventListener('abort', onMasterAbort);
        }

        const text = await res.text();
        if (!res.ok) {
          let summary = text.slice(0, 180);
          try {
            const j = JSON.parse(text);
            summary =
              j?.error?.message ||
              j?.message ||
              j?.errors?.[0]?.message ||
              (typeof j?.error === 'string' ? j.error : summary);
          } catch {
            /* keep raw snippet */
          }
          const e = new Error(`HTTP ${res.status}: ${summary}`);
          e.status = res.status;
          e.category = classifyError(res.status, `${summary} ${text}`);
          e.retryAfterMs = parseRetryAfterMs(res);
          throw e;
        }
        try {
          return JSON.parse(text);
        } catch {
          return { text };
        }
      },

      async openAICompatInfer(url, key, model, prompt, maxTokens, extraHeaders = {}, modelObj = null) {
        const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...extraHeaders };
        const extract = (data) => {
          const choice = data?.choices?.[0];
          const msg = choice?.message;
          const text =
            typeof msg?.content === 'string'
              ? msg.content
              : Array.isArray(msg?.content)
              ? msg.content.map((p) => p.text || '').join('')
              : choice?.text || '';
          const hasReasoning = Boolean(msg?.reasoning_content || msg?.reasoning);
          return { text, hasReasoning, finishReason: choice?.finish_reason || '' };
        };

        const cappedMax =
          modelObj?.outputTokenLimit && Number(modelObj.outputTokenLimit) > 0
            ? Math.min(maxTokens, Number(modelObj.outputTokenLimit))
            : maxTokens;

        const bodyObj = {
          model,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: cappedMax,
          temperature: 0
        };

        let lastCompatibilityError;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const data = await this.fetchJson(url, { method: 'POST', headers, body: JSON.stringify(bodyObj) });
            return extract(data);
          } catch (err) {
            if (err.status !== 400 && err.status !== 422) throw err;
            const msg = err.message || '';
            let adjusted = false;

            if (/max_completion_tokens|max_tokens.*not supported|unsupported.*max_tokens/i.test(msg) && 'max_tokens' in bodyObj) {
              bodyObj.max_completion_tokens = bodyObj.max_tokens;
              delete bodyObj.max_tokens;
              adjusted = true;
            }
            if (/temperature/i.test(msg) && 'temperature' in bodyObj) {
              if (/must be 1|only.*1/i.test(msg)) bodyObj.temperature = 1;
              else delete bodyObj.temperature;
              adjusted = true;
            }
            const limitMatch = msg.match(/(?:less than or equal to|at most|maximum(?: is| of)?|<=?)\s*(\d+)/i);
            if (limitMatch) {
              const limit = Math.max(64, Number(limitMatch[1]));
              if ('max_tokens' in bodyObj && bodyObj.max_tokens > limit) {
                bodyObj.max_tokens = limit;
                adjusted = true;
              }
              if ('max_completion_tokens' in bodyObj && bodyObj.max_completion_tokens > limit) {
                bodyObj.max_completion_tokens = limit;
                adjusted = true;
              }
            } else if (/max_tokens|max_completion_tokens|too large|exceed/i.test(msg)) {
              if ('max_tokens' in bodyObj && bodyObj.max_tokens > 2048) {
                bodyObj.max_tokens = 2048;
                adjusted = true;
              } else if ('max_completion_tokens' in bodyObj && bodyObj.max_completion_tokens > 2048) {
                bodyObj.max_completion_tokens = 2048;
                adjusted = true;
              }
            }

            if (!adjusted) throw err;
            lastCompatibilityError = err;
          }
        }
        throw lastCompatibilityError || new Error('OpenAI-compatible request exhausted compatibility retries.');
      }
    });

    /* ======================================================================
       6. Parallel Multi-Service Benchmark Engine + Live Telemetry Ticker
       ====================================================================== */
    const statusPill = ctx.ui.addStatusItem({
      id: 'bench-status',
      align: 'left',
      text: 'Bench: Ready',
      title: 'Open AI Key Benchmark Console',
      onClick: () => toggleDashboard()
    });

    let tickerTimer = null;

    const startTicker = () => {
      stopTicker();
      tickerTimer = setInterval(() => {
        if (!state.running) return;
        updateTelemetryUI();
      }, 500);
    };

    const stopTicker = () => {
      if (tickerTimer) {
        clearInterval(tickerTimer);
        tickerTimer = null;
      }
    };

    const updateStatusBar = () => {
      const passed = Object.values(state.results).filter((r) => r.status === 'PASS').length;
      const retry = state.retryQueue.length;
      const t = state.telemetry;
      if (state.running && t.modelsTotal > 0) {
        const pct = Math.round((t.modelsDone / t.modelsTotal) * 100);
        statusPill.update(`Bench [${t.stage}]: ${t.modelsDone}/${t.modelsTotal} (${pct}%) • ${passed} pass • ${retry} retry`);
      } else if (state.running) {
        statusPill.update(`Bench [${t.stage}]: ${t.authDone}/${t.authTotal} keys`);
      } else {
        statusPill.update(`Bench: ${passed} pass • ${retry} retry`);
      }
    };

    const upsertRetryItem = (serviceId, modelId, phase, reason, pingMs = null, contextLength = '', category = 'HIGH_DEMAND') => {
      const existing = state.retryQueue.find((r) => r.serviceId === serviceId && r.modelId === modelId);
      if (existing) {
        existing.phase = Math.max(existing.phase, phase);
        existing.reason = reason;
        existing.category = category;
        existing.attempts = (existing.attempts || 1) + 1;
        existing.pingMs = pingMs ?? existing.pingMs;
      } else {
        state.retryQueue.push({
          serviceId,
          modelId,
          phase,
          reason,
          category,
          pingMs,
          contextLength,
          attempts: 1,
          addedAt: new Date().toISOString()
        });
      }
    };

    const removeRetryItem = (serviceId, modelId) => {
      state.retryQueue = state.retryQueue.filter((r) => !(r.serviceId === serviceId && r.modelId === modelId));
    };

    const probeAmbiguousKey = async (keyEntry, helpers) => {
      const candidates = ['gemini', 'mistral', 'cohere', 'cloudflare'];
      for (const svcId of candidates) {
        try {
          const models = await SERVICES[svcId].listModels(keyEntry.rawKey, helpers, state.config, keyEntry);
          keyEntry.service = svcId;
          addLog(`Auto-identified key ${keyEntry.maskedKey} -> ${SERVICES[svcId].name}`);
          return { svcId, models };
        } catch (err) {
          if (err.name === 'AbortError') throw err;
        }
      }
      return null;
    };

    const runWithKeyRotationAndBackoff = async (validKeys, seedIdx, fn) => {
      let lastErr;
      const maxRounds = 2; // Up to 1 inline backoff round across keys for transient/429 errors
      for (let round = 0; round < maxRounds; round++) {
        let sawRetryable = false;
        let suggestedWait = 0;
        for (let i = 0; i < validKeys.length; i++) {
          const ke = validKeys[(seedIdx + i) % validKeys.length];
          try {
            return await fn(ke);
          } catch (err) {
            if (err.name === 'AbortError') throw err;
            lastErr = err;
            if (RETRYABLE_CATEGORIES.has(err.category)) {
              sawRetryable = true;
              suggestedWait = Math.max(suggestedWait, err.retryAfterMs || (round + 1) * 1500);
            }
            if (!KEY_ROTATABLE_CATEGORIES.has(err.category)) throw err;
          }
        }
        if (!sawRetryable || round === maxRounds - 1) break;
        await sleep(Math.min(15000, suggestedWait), state.abortController?.signal);
      }
      throw lastErr;
    };

    const getEndpointMetadata = (svc, modelId, validKeys) => {
      const accountId = validKeys[0]?.resolvedAccountId || validKeys[0]?.accountId || state.config.cloudflareAccountId || '';
      const meta = { accountId, zaiBaseUrl: state.config.zaiBaseUrl };
      return {
        accountId,
        baseUrl: svc.baseUrl(meta),
        entrypoint: svc.entrypointFor(modelId, meta),
        openAICompatUrl: svc.openAICompatUrl(meta)
      };
    };

    const buildResultRecord = (svc, modelObj, validKeys, extra) => {
      const epMeta = getEndpointMetadata(svc, modelObj.id, validKeys);
      return {
        serviceId: svc.id,
        serviceName: svc.name,
        modelId: modelObj.id,
        baseUrl: epMeta.baseUrl,
        entrypoint: epMeta.entrypoint,
        openAICompatUrl: epMeta.openAICompatUrl,
        accountId: epMeta.accountId,
        protocol: svc.protocol,
        authScheme: svc.authScheme,
        authHeader: svc.authHeader,
        authPrefix: svc.authPrefix,
        contextLength: modelObj.contextLength || '',
        verifiedAt: new Date().toISOString(),
        ...extra
      };
    };

    const mapErrorToResultStatus = (category, phase) => {
      if (RETRYABLE_CATEGORIES.has(category)) return category; // RATE_LIMIT, HIGH_DEMAND, SERVER_ERROR
      if (['QUOTA_EXCEEDED', 'AUTH_ERROR', 'ACCESS_DENIED', 'NOT_FOUND', 'BAD_REQUEST', 'CORS_BLOCKED'].includes(category)) {
        return category;
      }
      return phase === 1 ? 'FAIL_PING' : 'FAIL_EXAM';
    };

    const testModel = async (svc, modelObj, validKeys, rotSeed, helpers, startPhase = 1, existingPingMs = null) => {
      const modelId = modelObj.id;
      const resKey = `${svc.id}::${modelId}`;
      const sp =
        state.telemetry.serviceProgress[svc.id] ||
        (state.telemetry.serviceProgress[svc.id] = { status: 'Testing', done: 0, total: 0, pass: 0, retry: 0, fail: 0 });

      if (state.config.skipNonChat && modelObj.isNonChat) {
        state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
          status: 'SKIPPED_NON_CHAT',
          reason: 'Skipped non-chat modality (audio/embed/image)',
          pingMs: null,
          examMs: null
        });
        state.telemetry.runSkip++;
        state.telemetry.modelsDone++;
        sp.done++;
        return;
      }

      let pingMs = existingPingMs;

      // PHASE 1: Basic Liveness Ping
      if (startPhase <= 1) {
        state.telemetry.activeWorkers.set(resKey, {
          svcId: svc.id,
          svcName: svc.name,
          modelId,
          phaseLabel: 'Phase 1: Ping',
          startedAt: Date.now()
        });
        updateTelemetryUI();

        const t0 = performance.now();
        try {
          const reply = await runWithKeyRotationAndBackoff(validKeys, rotSeed, (ke) =>
            svc.infer(ke.rawKey, modelId, 'Reply with exactly the single word: PONG', 1024, helpers, ke, modelObj)
          );
          pingMs = Math.round(performance.now() - t0);
          if (!String(reply.text || '').trim() && !reply.hasReasoning) {
            const reason = reply.finishReason
              ? `Empty response on Phase 1 ping (finish_reason: ${reply.finishReason})`
              : 'Empty response on Phase 1 ping';
            state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
              status: 'FAIL_PING',
              reason,
              pingMs,
              examMs: null
            });
            state.telemetry.runFail++;
            state.telemetry.modelsDone++;
            sp.fail++;
            sp.done++;
            addLog(`[${svc.id}] ${modelId} -> FAIL Phase 1 (${reason})`);
            return;
          }
          addLog(`[${svc.id}] ${modelId} -> Phase 1 PONG (${pingMs}ms)`);
        } catch (err) {
          if (err.name === 'AbortError') throw err;
          const status = mapErrorToResultStatus(err.category, 1);
          if (RETRYABLE_CATEGORIES.has(err.category)) {
            upsertRetryItem(svc.id, modelId, 1, err.message, null, modelObj.contextLength, err.category);
            state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
              status,
              reason: `Phase 1: ${err.message}`,
              pingMs: null,
              examMs: null
            });
            state.telemetry.runRetry++;
            sp.retry++;
            addLog(`[${svc.id}] ${modelId} -> ${status} Phase 1 (${err.message})`);
          } else {
            state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
              status,
              reason: `Phase 1: ${err.message}`,
              pingMs: null,
              examMs: null
            });
            state.telemetry.runFail++;
            sp.fail++;
            addLog(`[${svc.id}] ${modelId} -> ${status} Phase 1 (${err.message})`);
          }
          state.telemetry.modelsDone++;
          sp.done++;
          return;
        } finally {
          state.telemetry.activeWorkers.delete(resKey);
        }
      }

      if (state.config.delayMs > 0) await sleep(state.config.delayMs, state.abortController?.signal);

      // PHASE 2: Complex Math + Exact 5-Line Delimiter Exam
      state.telemetry.activeWorkers.set(resKey, {
        svcId: svc.id,
        svcName: svc.name,
        modelId,
        phaseLabel: 'Phase 2: Math Exam',
        startedAt: Date.now()
      });
      updateTelemetryUI();

      const seed = state.config.randomizeExamSeed ? Math.floor(Math.random() * 500) + 1 : 1;
      const exam = buildMathExam(seed);
      const t1 = performance.now();

      try {
        const examReply = await runWithKeyRotationAndBackoff(validKeys, rotSeed + 1, (ke) =>
          svc.infer(ke.rawKey, modelId, exam.prompt, 8192, helpers, ke, modelObj)
        );
        const examMs = Math.round(performance.now() - t1);

        if (!String(examReply.text || '').trim() && examReply.hasReasoning) {
          removeRetryItem(svc.id, modelId);
          const reason = `Reasoning exhausted output tokens (${examReply.finishReason || 'length'}) before emitting delimiter block`;
          state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
            status: 'FAIL_EXAM',
            reason,
            pingMs,
            examMs
          });
          state.telemetry.runFail++;
          sp.fail++;
          addLog(`[${svc.id}] ${modelId} -> FAIL EXAM (${reason})`);
          return;
        }

        const check = verifyMathExam(examReply.text, exam.expected);

        if (check.passed) {
          removeRetryItem(svc.id, modelId);
          state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
            status: 'PASS',
            strictFormat: check.strictClean,
            reason: check.strictClean ? 'Exact clean delimiter match' : 'Passed exam (thinking/prose stripped)',
            pingMs,
            examMs
          });
          state.telemetry.runPass++;
          sp.pass++;
          addLog(`[${svc.id}] ${modelId} -> PASS EXAM (${examMs}ms)`);
        } else {
          removeRetryItem(svc.id, modelId);
          state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
            status: 'FAIL_EXAM',
            reason: check.reason,
            pingMs,
            examMs
          });
          state.telemetry.runFail++;
          sp.fail++;
          addLog(`[${svc.id}] ${modelId} -> FAIL EXAM (${check.reason})`);
        }
      } catch (err) {
        if (err.name === 'AbortError') throw err;
        const status = mapErrorToResultStatus(err.category, 2);
        if (RETRYABLE_CATEGORIES.has(err.category)) {
          upsertRetryItem(svc.id, modelId, 2, err.message, pingMs, modelObj.contextLength, err.category);
          state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
            status,
            reason: `Phase 2: ${err.message}`,
            pingMs,
            examMs: null
          });
          state.telemetry.runRetry++;
          sp.retry++;
          addLog(`[${svc.id}] ${modelId} -> ${status} Phase 2 (${err.message})`);
        } else {
          removeRetryItem(svc.id, modelId);
          state.results[resKey] = buildResultRecord(svc, modelObj, validKeys, {
            status,
            reason: `Phase 2: ${err.message}`,
            pingMs,
            examMs: null
          });
          state.telemetry.runFail++;
          sp.fail++;
          addLog(`[${svc.id}] ${modelId} -> ${status} Phase 2 (${err.message})`);
        }
      } finally {
        state.telemetry.activeWorkers.delete(resKey);
        state.telemetry.modelsDone++;
        sp.done++;
      }
    };

    const runPool = async (items, concurrency, worker) => {
      let idx = 0;
      const count = Math.min(Math.max(1, concurrency), Math.max(1, items.length));
      await Promise.all(
        Array.from({ length: count }, async () => {
          while (idx < items.length) {
            if (state.abortController?.signal.aborted) break;
            const currentIdx = idx++;
            await worker(items[currentIdx], currentIdx);
          }
        })
      );
    };

    const resetRunTelemetry = (stage, detail, authTotal = 0) => {
      state.telemetry = {
        stage,
        detail,
        startedAt: Date.now(),
        authDone: 0,
        authTotal,
        modelsTotal: 0,
        modelsDone: 0,
        runPass: 0,
        runRetry: 0,
        runFail: 0,
        runSkip: 0,
        lastEvent: '',
        activeWorkers: new Map(),
        serviceProgress: {}
      };
    };

    const runBenchmark = async (onlyServiceId = null) => {
      if (state.running) return;
      const targetKeys = onlyServiceId
        ? state.keys.filter((k) => k.service === onlyServiceId)
        : state.keys;
      if (!targetKeys.length) return ctx.ui.toast('No matching keys uploaded.', 'error');

      state.running = true;
      state.abortController = new AbortController();
      resetRunTelemetry(
        'STAGE 1/2: AUTH & DISCOVERY',
        onlyServiceId ? `Authenticating ${SERVICES[onlyServiceId]?.name} keys…` : 'Authenticating all service keys & discovering full catalogs in parallel…',
        targetKeys.length
      );

      const helpers = makeHelpers();
      startTicker();
      updateShellHeader();
      updateTelemetryUI();
      refreshDynamicTables(true);
      updateStatusBar();

      try {
        const serviceModels = new Map();
        const serviceValidKeys = new Map();

        const groupedKeys = new Map();
        for (const ke of targetKeys) {
          const groupKey = ke.service;
          if (!groupedKeys.has(groupKey)) groupedKeys.set(groupKey, []);
          groupedKeys.get(groupKey).push(ke);
        }

        await Promise.all(
          [...groupedKeys.entries()].map(async ([_groupKey, keysInGroup]) => {
            for (const ke of keysInGroup) {
              if (state.abortController.signal.aborted) break;
              state.telemetry.activeWorkers.set(`auth::${ke.id}`, {
                svcId: ke.service,
                svcName: SERVICES[ke.service]?.name || 'Auto-Probe',
                modelId: ke.maskedKey,
                phaseLabel: 'Auth + Full Catalog',
                startedAt: Date.now()
              });
              updateTelemetryUI();

              try {
                if (ke.service === 'ambiguous') {
                  const probed = await probeAmbiguousKey(ke, helpers);
                  if (!probed) {
                    ke.authStatus = 'invalid';
                    ke.authError = 'Unrecognized key (Gemini/Mistral/Cohere/CF failed)';
                    continue;
                  }
                }
                const svc = SERVICES[ke.service];
                if (!svc) continue;
                state.telemetry.serviceProgress[svc.id] = state.telemetry.serviceProgress[svc.id] || {
                  status: 'Discovering…',
                  done: 0,
                  total: 0,
                  pass: 0,
                  retry: 0,
                  fail: 0
                };
                const models = await svc.listModels(ke.rawKey, helpers, state.config, ke);
                ke.authStatus = 'valid';
                ke.authError = `${models.length} models`;
                if (!serviceValidKeys.has(svc.id)) serviceValidKeys.set(svc.id, []);
                serviceValidKeys.get(svc.id).push(ke);

                if (!serviceModels.has(svc.id)) serviceModels.set(svc.id, new Map());
                const mMap = serviceModels.get(svc.id);
                for (const m of models) {
                  if (!mMap.has(m.id)) mMap.set(m.id, m);
                }
              } catch (err) {
                if (err.name === 'AbortError') throw err;
                ke.authStatus =
                  err.category === 'CORS_BLOCKED'
                    ? 'cors'
                    : err.category === 'RATE_LIMIT' || err.category === 'HIGH_DEMAND'
                    ? 'rate_limited'
                    : 'invalid';
                ke.authError = err.message;
                addLog(`[${ke.service}] Key ${ke.maskedKey} failed auth/catalog: ${err.message}`);
              } finally {
                state.telemetry.activeWorkers.delete(`auth::${ke.id}`);
                state.telemetry.authDone++;
                updateTelemetryUI();
                updateStatusBar();
                refreshDynamicTables(true);
              }
            }
          })
        );

        let totalModels = 0;
        for (const [svcId, mMap] of serviceModels.entries()) {
          totalModels += mMap.size;
          state.telemetry.serviceProgress[svcId] = {
            status: 'Testing…',
            done: 0,
            total: mMap.size,
            pass: 0,
            retry: 0,
            fail: 0
          };
        }

        state.telemetry.stage = 'STAGE 2/2: PARALLEL BENCHMARK';
        state.telemetry.modelsTotal = totalModels;
        state.telemetry.startedAt = Date.now();
        state.telemetry.detail = `Running ${serviceModels.size} service(s) in parallel (${totalModels} models: Phase 1 Ping → Phase 2 Math Exam).`;
        updateTelemetryUI();
        updateStatusBar();

        await Promise.all(
          [...serviceModels.entries()].map(async ([svcId, mMap]) => {
            const svc = SERVICES[svcId];
            const validKeys = serviceValidKeys.get(svcId) || [];
            const modelList = [...mMap.values()];
            addLog(`=== ${svc.name}: benchmarking ${modelList.length} model(s) across ${validKeys.length} valid key(s) ===`);

            await runPool(modelList, Number(state.config.concurrency) || 2, async (modelObj, idx) => {
              await testModel(svc, modelObj, validKeys, idx, helpers, 1, null);
              persistState();
              updateStatusBar();
              updateShellHeader();
              updateTelemetryUI();
              refreshDynamicTables(true);
            });

            if (state.telemetry.serviceProgress[svcId]) {
              state.telemetry.serviceProgress[svcId].status = 'Done';
            }
            updateTelemetryUI();
            refreshDynamicTables(true);
          })
        );

        state.telemetry.stage = 'COMPLETE';
        state.telemetry.detail = `Finished all ${totalModels} model(s): ${state.telemetry.runPass} passed, ${state.telemetry.runRetry} retryable, ${state.telemetry.runFail} failed.`;
        ctx.ui.toast('Benchmark run completed!', 'gold');
      } catch (err) {
        if (err.name === 'AbortError') {
          state.telemetry.stage = 'STOPPED';
          state.telemetry.detail = 'Benchmark stopped by user.';
          ctx.ui.toast('Benchmark stopped');
        } else {
          state.telemetry.stage = 'ERROR';
          state.telemetry.detail = err.message;
          ctx.ui.toast(`Benchmark error: ${err.message}`, 'error');
        }
      } finally {
        stopTicker();
        state.running = false;
        state.abortController = null;
        state.telemetry.activeWorkers.clear();
        persistState();
        updateStatusBar();
        updateShellHeader();
        updateTelemetryUI();
        refreshDynamicTables(false);
      }
    };

    const retryHighDemand = async (subset = null) => {
      if (state.running) return;
      const items = subset || [...state.retryQueue];
      if (!items.length) return ctx.ui.toast('Retry queue is empty.');

      state.running = true;
      state.abortController = new AbortController();
      resetRunTelemetry('RETRY: QUEUED MODELS', `Retrying ${items.length} queued model(s) in parallel across services…`, 0);
      state.telemetry.modelsTotal = items.length;

      const helpers = makeHelpers();
      startTicker();
      updateShellHeader();
      updateTelemetryUI();
      refreshDynamicTables(true);
      updateStatusBar();

      try {
        const byService = new Map();
        for (const item of items) {
          if (!byService.has(item.serviceId)) byService.set(item.serviceId, []);
          byService.get(item.serviceId).push(item);
          state.telemetry.serviceProgress[item.serviceId] = state.telemetry.serviceProgress[item.serviceId] || {
            status: 'Retrying…',
            done: 0,
            total: 0,
            pass: 0,
            retry: 0,
            fail: 0
          };
          state.telemetry.serviceProgress[item.serviceId].total++;
        }

        await Promise.all(
          [...byService.entries()].map(async ([svcId, svcItems]) => {
            const svc = SERVICES[svcId];
            const validKeys = state.keys.filter((k) => k.service === svcId && k.authStatus === 'valid');
            if (!svc || !validKeys.length) {
              addLog(`[${svcId}] Cannot retry: no valid key in pool.`);
              state.telemetry.modelsDone += svcItems.length;
              return;
            }
            await runPool(svcItems, Number(state.config.concurrency) || 2, async (item, idx) => {
              await testModel(
                svc,
                { id: item.modelId, contextLength: item.contextLength || '', isNonChat: false },
                validKeys,
                idx,
                helpers,
                item.phase,
                item.pingMs
              );
              persistState();
              updateStatusBar();
              updateShellHeader();
              updateTelemetryUI();
              refreshDynamicTables(true);
            });
            state.telemetry.serviceProgress[svcId].status = 'Done';
          })
        );

        state.telemetry.stage = 'COMPLETE';
        state.telemetry.detail = `Retry finished: ${state.telemetry.runPass} promoted to Passed, ${state.retryQueue.length} still in Retry queue.`;
        ctx.ui.toast('Retry finished', 'gold');
      } catch (err) {
        if (err?.name === 'AbortError') {
          state.telemetry.stage = 'STOPPED';
          state.telemetry.detail = 'Retry stopped by user.';
          ctx.ui.toast('Retry stopped');
        } else {
          const message = err?.message || String(err);
          state.telemetry.stage = 'ERROR';
          state.telemetry.detail = message;
          addLog(`[retry] ${message}`);
          ctx.ui.toast(`Retry failed: ${message}`, 'error');
        }
      } finally {
        stopTicker();
        state.running = false;
        state.abortController = null;
        state.telemetry.activeWorkers.clear();
        persistState();
        updateStatusBar();
        updateShellHeader();
        updateTelemetryUI();
        refreshDynamicTables(false);
      }
    };

    /* ======================================================================
       7. CSV Export (Full Model Endpoint, OpenAI-Compat URL & Auth Metadata)
       ====================================================================== */
    const csvCell = (val = '') => {
      const s = String(val ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };

    const buildPassedCsv = () => {
      const passed = Object.values(state.results).filter((r) => r.status === 'PASS');
      const headers = [
        'service_id',
        'service_name',
        'model_id',
        'endpoint_url',
        'base_url',
        'openai_compat_endpoint',
        'request_protocol',
        'auth_scheme',
        'auth_header',
        'auth_prefix',
        'account_id',
        'cors_proxy',
        'status',
        'ping_ms',
        'exam_ms',
        'strict_format',
        'context_length',
        'valid_keys_count',
        'masked_keys',
        ...(state.config.includeRawKeyInCsv ? ['api_key'] : []),
        'verified_at'
      ];

      const lines = [headers.join(',')];
      for (const r of passed) {
        const svcKeys = state.keys.filter((k) => k.service === r.serviceId && k.authStatus === 'valid');
        const makeRow = (keysList) =>
          [
            r.serviceId,
            r.serviceName,
            r.modelId,
            r.entrypoint,
            r.baseUrl,
            r.openAICompatUrl,
            r.protocol,
            r.authScheme,
            r.authHeader,
            r.authPrefix,
            r.accountId || '',
            state.config.corsProxy || '',
            r.status,
            r.pingMs ?? '',
            r.examMs ?? '',
            r.strictFormat ? 'true' : 'false',
            r.contextLength ?? '',
            svcKeys.length,
            keysList.map((k) => k.maskedKey).join(' | '),
            ...(state.config.includeRawKeyInCsv ? [keysList.map((k) => k.rawKey).join(' | ')] : []),
            r.verifiedAt
          ]
            .map(csvCell)
            .join(',');

        if (state.config.expandCsvPerKey && state.config.includeRawKeyInCsv && svcKeys.length) {
          for (const k of svcKeys) lines.push(makeRow([k]));
        } else {
          lines.push(makeRow(svcKeys));
        }
      }
      return lines.join('\n');
    };

    const downloadBlob = (content, filename, mime = 'text/csv;charset=utf-8;') => {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const downloadPassedCsv = () => {
      const passedCount = Object.values(state.results).filter((r) => r.status === 'PASS').length;
      if (!passedCount) return ctx.ui.toast('No passed models to export yet.', 'error');
      downloadBlob(buildPassedCsv(), `aurelia-passed-models-${new Date().toISOString().slice(0, 10)}.csv`);
      ctx.ui.toast(`Exported ${passedCount} passed model(s)`, 'gold');
    };

    const saveCsvToWorkspace = async () => {
      const passedCount = Object.values(state.results).filter((r) => r.status === 'PASS').length;
      if (!passedCount) return ctx.ui.toast('No passed models to save yet.', 'error');
      const path = 'benchmarks/passed-models.csv';
      try {
        await ctx.fs.writeFile(path, buildPassedCsv());
        overlayEl = null;
        ctx.editor.setOverlay(null);
        await ctx.editor.openFile(path);
        ctx.ui.toast(`Saved ${path}`, 'gold');
      } catch (err) {
        ctx.ui.toast(`Could not save ${path}: ${err?.message || String(err)}`, 'error');
      }
    };

    /* ======================================================================
       8. Non-Destructive Dark & Gold Dashboard UI + Live Telemetry Panel
       ====================================================================== */
    ctx.ui.injectCSS(`
      .bench-wrap { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; color: var(--text); }
      .bench-top { flex-shrink: 0; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; border-bottom: 1px solid var(--border); padding-bottom: 10px; }
      .bench-title-row { display: flex; align-items: center; gap: 8px; }
      .bench-title { font-size: 13px; font-weight: 600; letter-spacing: 0.08em; color: var(--gold); }
      .bench-ver { font-family: var(--font-mono); font-size: 10px; color: var(--text-muted); border: 1px solid var(--border); background: var(--bg-1); padding: 1px 6px; border-radius: 99px; }
      .bench-counts { font-size: 11px; color: var(--text-dim); margin-top: 2px; font-variant-numeric: tabular-nums; }
      .bench-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .bench-telemetry { flex-shrink: 0; border: 1px solid var(--border); background: var(--bg-1); border-radius: 6px; padding: 10px 12px; display: flex; flex-direction: column; gap: 7px; transition: border-color 0.2s ease, box-shadow 0.2s ease; }
      .bench-telemetry.running { border-color: var(--border-gold); box-shadow: inset 0 0 18px rgba(212, 175, 55, 0.06), 0 0 12px rgba(212, 175, 55, 0.06); }
      .bench-tele-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; font-size: 11px; font-variant-numeric: tabular-nums; }
      .bench-live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--gold-bright); box-shadow: 0 0 6px var(--gold-bright); animation: benchPulse 1.4s ease-in-out infinite; display: inline-block; }
      @keyframes benchPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.8); } }
      .bench-progress-track { height: 5px; width: 100%; background: var(--bg-0); border-radius: 99px; overflow: hidden; border: 1px solid var(--border); }
      .bench-progress-fill { height: 100%; background: linear-gradient(90deg, var(--gold-dim), var(--gold-bright)); transition: width 0.22s ease; box-shadow: 0 0 8px rgba(212, 175, 55, 0.35); }
      .bench-workers { display: flex; flex-wrap: wrap; gap: 5px; font-family: var(--font-mono); font-size: 10px; }
      .bench-worker-pill { background: var(--bg-0); border: 1px solid var(--border-gold); color: var(--text-dim); padding: 2px 7px; border-radius: 4px; font-variant-numeric: tabular-nums; }
      .bench-tabs { flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--border); padding-bottom: 6px; }
      .bench-tab { background: transparent; border: 1px solid transparent; color: var(--text-dim); padding: 5px 11px; font-size: 11.5px; cursor: pointer; border-radius: 4px; transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease; font-variant-numeric: tabular-nums; }
      .bench-tab:hover:not(.active) { color: var(--text); background: rgba(255, 255, 255, 0.03); border-color: var(--border); }
      .bench-tab.active { color: var(--gold-bright); border-color: var(--border-gold); background: var(--gold-tint); font-weight: 500; }
      .bench-body-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 10px; padding-right: 2px; }
      .bench-grid { flex-shrink: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 10px; }
      .bench-card { border: 1px solid var(--border); background: var(--bg-1); padding: 12px; border-radius: 6px; display: flex; flex-direction: column; gap: 8px; transition: border-color 0.16s ease; }
      .bench-card:hover { border-color: rgba(212, 175, 55, 0.28); }
      .bench-quick-links { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding-top: 2px; border-top: 1px dashed var(--border); }
      .bench-quick-label { font-size: 10px; color: var(--text-muted); font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; margin-right: 2px; }
      .bench-quick-link { font-size: 10px; font-family: var(--font-mono); color: var(--text-dim); text-decoration: none; padding: 2px 6px; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-0); transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease; white-space: nowrap; }
      .bench-quick-link:hover { color: var(--gold-bright); border-color: var(--border-gold); background: var(--gold-tint); }
      .bench-matrix { flex-shrink: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; }
      .bench-svc-chip { border: 1px solid var(--border); background: var(--bg-1); padding: 8px 10px; border-radius: 5px; font-size: 11px; display: flex; flex-direction: column; gap: 5px; min-width: 0; transition: border-color 0.16s ease, background-color 0.16s ease, transform 0.12s ease; }
      .bench-svc-chip:hover { border-color: rgba(212, 175, 55, 0.4); }
      .bench-svc-chip.has-keys { border-color: var(--border-gold); background: rgba(212, 175, 55, 0.045); }
      .bench-svc-row { display: flex; justify-content: space-between; align-items: center; gap: 6px; min-width: 0; }
      .bench-svc-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
      .bench-svc-ctrl { flex-shrink: 0; display: flex; align-items: center; gap: 4px; }
      .bench-svc-sub { font-family: var(--font-mono); font-size: 10px; color: var(--text-muted); display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
      .bench-svc-links { display: flex; align-items: center; gap: 8px; padding-top: 4px; border-top: 1px solid rgba(255, 255, 255, 0.05); font-size: 10px; }
      .bench-ext-link { color: var(--text-dim); text-decoration: none; display: inline-flex; align-items: center; gap: 2px; transition: color 0.14s ease; }
      .bench-ext-link:hover { color: var(--gold-bright); text-decoration: underline; }
      .bench-ext-link.primary { color: var(--gold); font-weight: 500; }
      .bench-ext-link.primary:hover { color: var(--gold-bright); }
      .bench-table-wrap { flex: 1; min-height: 220px; overflow: auto; border: 1px solid var(--border); background: var(--bg-1); border-radius: 6px; }
      .bench-table { width: 100%; border-collapse: collapse; font-size: 11px; font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
      .bench-table th, .bench-table td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--border); white-space: nowrap; max-width: 280px; overflow: hidden; text-overflow: ellipsis; }
      .bench-table th { background: var(--bg-2); color: var(--gold); position: sticky; top: 0; font-weight: 600; z-index: 1; letter-spacing: 0.02em; }
      .bench-table tbody tr { transition: background-color 0.12s ease; }
      .bench-table tbody tr:hover { background: rgba(212, 175, 55, 0.045); }
      .bench-num { text-align: right; color: var(--text-dim); }
      .pill { padding: 2px 7px; border-radius: 4px; font-size: 10px; font-weight: 600; letter-spacing: 0.02em; display: inline-block; font-variant-numeric: tabular-nums; }
      .pill-pass { background: rgba(82, 196, 138, 0.15); color: var(--success); border: 1px solid rgba(82, 196, 138, 0.35); }
      .pill-retry { background: var(--gold-tint); color: var(--gold-bright); border: 1px solid var(--border-gold); }
      .pill-fail { background: rgba(224, 108, 117, 0.14); color: var(--danger); border: 1px solid rgba(224, 108, 117, 0.3); }
      .pill-muted { background: var(--bg-2); color: var(--text-dim); border: 1px solid var(--border); }
      .bench-filter-bar { flex-shrink: 0; display: flex; align-items: center; gap: 8px; }
      .bench-filter-bar input { flex: 1; min-width: 180px; }
      .bench-filter-bar input:focus, .bench-card textarea:focus { outline: none; border-color: var(--border-gold); box-shadow: 0 0 0 1px rgba(212, 175, 55, 0.2); }
      .bench-copy-cell { display: block; width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: color 0.15s ease; }
      .bench-copy-cell:hover { color: var(--gold-bright); text-decoration: underline; }
      .bench-wrap button:focus-visible, .bench-wrap a:focus-visible, .bench-wrap input:focus-visible,
      .bench-wrap select:focus-visible, .bench-wrap textarea:focus-visible {
        outline: 2px solid var(--gold-bright);
        outline-offset: 2px;
      }
      .bench-note { color: var(--text-muted); font-size: 10px; }
      @media (max-width: 560px) {
        .editor-plugin-overlay:has(.bench-wrap) {
          position: fixed;
          inset: var(--menubar-h) 0 var(--statusbar-h);
          z-index: 20;
          padding: 8px;
        }
        .bench-wrap { gap: 8px; }
        .bench-top { align-items: stretch; }
        .bench-actions { width: 100%; }
        .bench-actions > button { flex: 1 1 120px; }
        .bench-grid, .bench-matrix { grid-template-columns: minmax(0, 1fr); }
        .bench-wrap .setting-row { align-items: flex-start; flex-wrap: wrap; }
        .bench-wrap .setting-row > span { flex-basis: 100%; }
        .bench-filter-bar { flex-wrap: wrap; }
        .bench-filter-bar input { width: 100%; min-width: 0; }
        .bench-table { min-width: 680px; }
        .bench-tele-head > div:last-child { width: 100%; flex-wrap: wrap; gap: 4px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .bench-wrap *, .bench-wrap *::before, .bench-wrap *::after {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
          scroll-behavior: auto !important;
        }
      }
    `);

    let overlayEl = null;

    const updateTelemetryUI = () => {
      if (!overlayEl || !overlayEl.isConnected) { overlayEl = null; return; }
      const box = overlayEl.querySelector('#b-telemetry');
      if (!box) return;

      const t = state.telemetry;
      box.classList.toggle('running', state.running);

      const elapsedMs = t.startedAt ? Date.now() - t.startedAt : 0;
      let pct = 0;
      let etaText = '—';

      if (t.stage.startsWith('STAGE 1')) {
        pct = t.authTotal ? Math.round((t.authDone / t.authTotal) * 100) : 0;
        etaText = 'Discovering model catalogs…';
      } else if (t.modelsTotal > 0) {
        pct = Math.round((t.modelsDone / t.modelsTotal) * 100);
        if (state.running) {
          if (t.modelsDone >= 2 && elapsedMs > 500) {
            const avgMs = elapsedMs / t.modelsDone;
            const remMs = (t.modelsTotal - t.modelsDone) * avgMs;
            etaText = `~${formatDuration(remMs)} remaining`;
          } else {
            etaText = 'Estimating ETA…';
          }
        } else {
          etaText = t.stage === 'COMPLETE' ? 'Completed' : 'Stopped';
        }
      }
      pct = Math.min(100, Math.max(0, pct));

      const workersHtml = [...t.activeWorkers.values()]
        .slice(0, 8)
        .map((w) => {
          const sec = ((Date.now() - w.startedAt) / 1000).toFixed(1);
          return `<span class="bench-worker-pill"><b style="color:var(--gold)">${esc(w.svcId)}</b> ${esc(w.modelId)} • ${esc(w.phaseLabel)} (${sec}s)</span>`;
        })
        .join('');

      box.innerHTML = `
        <div class="bench-tele-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="pill ${state.running ? 'pill-retry' : t.stage === 'COMPLETE' ? 'pill-pass' : 'pill-muted'}" style="display:inline-flex;align-items:center;gap:5px;">${state.running ? '<span class="bench-live-dot"></span>' : ''}${esc(t.stage)}</span>
            <span style="color:var(--text-dim);">${esc(t.detail)}</span>
          </div>
          <div style="font-family:var(--font-mono);color:var(--text-dim);display:flex;gap:12px;">
            <span>Progress: <b style="color:var(--gold)">${t.modelsTotal ? `${t.modelsDone}/${t.modelsTotal} (${pct}%)` : t.authTotal ? `${t.authDone}/${t.authTotal} keys` : '0/0'}</b></span>
            <span>Elapsed: <b>${t.startedAt ? formatDuration(elapsedMs) : '0s'}</b></span>
            <span>ETA: <b style="color:var(--gold-bright)">${esc(etaText)}</b></span>
          </div>
        </div>
        <div class="bench-progress-track" role="progressbar" aria-label="Benchmark progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
          <div class="bench-progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="bench-tele-head" style="font-size:10.5px;color:var(--text-muted);">
          <span>Run Metrics — Pass: <b style="color:var(--success)">${t.runPass}</b> • Retry Queue: <b style="color:var(--gold)">${t.runRetry}</b> • Fail: <b style="color:var(--danger)">${t.runFail}</b> • Skip: <b>${t.runSkip}</b></span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:55%;">${esc(t.lastEvent ? `Latest: ${t.lastEvent}` : '')}</span>
        </div>
        ${workersHtml ? `<div class="bench-workers">${workersHtml}</div>` : ''}
      `;
    };

    const isRetryStatus = (s) => RETRYABLE_CATEGORIES.has(s);
    const isFailStatus = (s) =>
      s.startsWith('FAIL') || ['QUOTA_EXCEEDED', 'AUTH_ERROR', 'ACCESS_DENIED', 'NOT_FOUND', 'BAD_REQUEST', 'CORS_BLOCKED'].includes(s);

    const updateShellHeader = () => {
      if (!overlayEl || !overlayEl.isConnected) { overlayEl = null; return; }
      const allRes = Object.values(state.results);
      const passedCount = allRes.filter((r) => r.status === 'PASS').length;
      const failCount = allRes.filter((r) => isFailStatus(r.status)).length;

      const countsEl = overlayEl.querySelector('#b-counts');
      if (countsEl) {
        countsEl.innerHTML = `Total Stored — Keys: <b>${state.keys.length}</b> • Passed: <b style="color:var(--success)">${passedCount}</b> • Retry Queue: <b style="color:var(--gold)">${state.retryQueue.length}</b> • Failed: <b>${failCount}</b>`;
      }
      const runBtn = overlayEl.querySelector('#b-run');
      const stopBtn = overlayEl.querySelector('#b-stop');
      const retryBtn = overlayEl.querySelector('#b-retry-all');
      if (runBtn) runBtn.classList.toggle('hidden', state.running);
      if (stopBtn) stopBtn.classList.toggle('hidden', !state.running);
      if (retryBtn) {
        retryBtn.disabled = state.running || !state.retryQueue.length;
        retryBtn.textContent = `Retry Queued (${state.retryQueue.length})`;
      }

      const tabNames = {
        keys: `1. Keys & Services (${state.keys.length})`,
        passed: `2. Passed Exam (${passedCount})`,
        retry: `3. Retry Queue (${state.retryQueue.length})`,
        all: `4. All Results & Logs (${allRes.length})`
      };
      overlayEl.querySelectorAll('.bench-tab').forEach((b) => {
        const active = b.dataset.tab === state.activeTab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
        b.textContent = tabNames[b.dataset.tab];
      });
    };

    const renderKeysTbodyAndMatrix = () => {
      if (!overlayEl || !overlayEl.isConnected) { overlayEl = null; return; }
      const tbody = overlayEl.querySelector('#b-keys-tbody');
      const matrix = overlayEl.querySelector('#b-service-matrix');
      if (matrix) {
        matrix.innerHTML = Object.values(SERVICES)
          .map((svc) => {
            const ks = state.keys.filter((k) => k.service === svc.id);
            const valid = ks.filter((k) => k.authStatus === 'valid').length;
            const hasKeys = ks.length > 0;
            const sp = state.telemetry.serviceProgress[svc.id];
            const svcRes = Object.values(state.results).filter((r) => r.serviceId === svc.id);
            const svcPass = svcRes.filter((r) => r.status === 'PASS').length;
            const svcRetry = svcRes.filter((r) => isRetryStatus(r.status)).length;

            return `<div class="bench-svc-chip ${hasKeys ? 'has-keys' : ''}">
              <div class="bench-svc-row">
                <span class="bench-svc-name" title="${esc(svc.name)}">${esc(svc.name)}</span>
                <span class="bench-svc-ctrl">
                  <span class="pill ${valid ? 'pill-pass' : hasKeys ? 'pill-retry' : 'pill-muted'}" title="${valid} valid / ${ks.length} total keys">${valid}/${ks.length}</span>
                  <button class="btn-ghost-xs" data-run-svc="${svc.id}" aria-label="Benchmark ${esc(svc.name)}" ${!hasKeys || state.running ? 'disabled' : ''} title="${hasKeys ? `Benchmark ${svc.name}` : 'Add key(s) first'}">▶</button>
                </span>
              </div>
              <div class="bench-svc-sub">
                <span>${esc(sp ? `${sp.status} ${sp.total ? `${sp.done}/${sp.total}` : ''}` : hasKeys ? 'Ready' : 'No keys')}</span>
                <span>${svcPass}✓ ${svcRetry}↻</span>
              </div>
              <div class="bench-svc-links">
                <a class="bench-ext-link" href="${esc(svc.homeUrl)}" target="_blank" rel="noopener noreferrer" title="Open ${esc(svc.name)} homepage">Home ↗</a>
                <a class="bench-ext-link primary" href="${esc(svc.apiKeyUrl)}" target="_blank" rel="noopener noreferrer" title="Register or create API key for ${esc(svc.name)}">Get API Key ↗</a>
              </div>
            </div>`;
          })
          .join('');
        matrix.querySelectorAll('[data-run-svc]').forEach((btn) => {
          btn.onclick = () => runBenchmark(btn.dataset.runSvc);
        });
      }

      if (!tbody) return;
      if (!state.keys.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:16px;">No keys loaded. Upload a CSV or paste keys above.</td></tr>`;
        return;
      }

      tbody.innerHTML = state.keys
        .map(
          (k) => `<tr>
            <td>
              <select class="thin-input" style="padding:2px 4px;font-size:10.5px;" data-svc-key="${esc(k.id)}" aria-label="Provider for key ${esc(k.maskedKey)}">
                <option value="ambiguous" ${k.service === 'ambiguous' ? 'selected' : ''}>Auto-Probe (Ambiguous)</option>
                ${Object.values(SERVICES)
                  .map((s) => `<option value="${s.id}" ${k.service === s.id ? 'selected' : ''}>${esc(s.name)}</option>`)
                  .join('')}
              </select>
            </td>
            <td>${esc(k.maskedKey)}</td>
            <td>${esc(k.label || k.accountId || '—')}</td>
            <td><span class="pill ${k.authStatus === 'valid' ? 'pill-pass' : k.authStatus === 'rate_limited' ? 'pill-retry' : k.authStatus === 'invalid' || k.authStatus === 'cors' ? 'pill-fail' : 'pill-muted'}">${esc(k.authStatus.toUpperCase())}</span></td>
            <td title="${esc(k.authError)}">${esc(k.authError || 'Pending')}</td>
            <td><button class="micro-btn" data-del-key="${esc(k.id)}" aria-label="Remove key ${esc(k.maskedKey)}">×</button></td>
          </tr>`
        )
        .join('');

      tbody.querySelectorAll('[data-svc-key]').forEach((sel) => {
        sel.onchange = () => {
          const item = state.keys.find((x) => x.id === sel.dataset.svcKey);
          if (item) {
            item.service = sel.value;
            item.authStatus = 'pending';
            persistState();
            renderKeysTbodyAndMatrix();
          }
        };
      });
      tbody.querySelectorAll('[data-del-key]').forEach((btn) => {
        btn.onclick = () => {
          state.keys = state.keys.filter((x) => x.id !== btn.dataset.delKey);
          persistState();
          updateShellHeader();
          renderKeysTbodyAndMatrix();
        };
      });
    };

    const refreshDynamicTables = (preserveInputs = false) => {
      if (!overlayEl || !overlayEl.isConnected) { overlayEl = null; return; }
      if (state.activeTab === 'keys' && preserveInputs && overlayEl.querySelector('#b-keys-tbody')) {
        renderKeysTbodyAndMatrix();
        return;
      }
      if ((state.activeTab === 'passed' || state.activeTab === 'all') && preserveInputs && overlayEl.querySelector('#b-filter-input')) {
        const activeId = document.activeElement?.id;
        if (activeId === 'b-filter-input') {
          updateFilteredTableOnly();
          return;
        }
      }
      renderTabBody();
    };

    const showImportFeedback = ({ added, updated, byService }) => {
      const summary = Object.entries(byService)
        .map(([svc, n]) => `${n} ${SERVICES[svc]?.id || svc}`)
        .join(', ');
      const parts = [];
      if (added) parts.push(`Imported ${added} new`);
      if (updated) parts.push(`Updated ${updated}`);
      if (!added && !updated) parts.push('No new keys (already present)');
      ctx.ui.toast(`${parts.join(' • ')}${summary ? ` (${summary})` : ''}`, 'gold');
    };

    const copyEndpointUrl = async (url) => {
      if (!url) return;
      try {
        await navigator.clipboard.writeText(url);
        ctx.ui.toast('Copied endpoint URL', 'gold');
      } catch {
        ctx.ui.toast('Clipboard unavailable', 'error');
      }
    };

    const renderPassedRowsHtml = (filteredPassed, totalCount) => {
      if (!filteredPassed.length) {
        const msg = totalCount
          ? 'No passed models match the current filter.'
          : 'No models have passed both Phase 1 &amp; Phase 2 yet.';
        return `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px;">${msg}</td></tr>`;
      }
      return filteredPassed
        .map(
          (r) => `<tr>
            <td>${esc(r.serviceName)}</td>
            <td style="color:var(--gold-bright)">${esc(r.modelId)}</td>
            <td><button class="bench-copy-cell" type="button" data-copy-url="${esc(r.entrypoint)}" aria-label="Copy exact model endpoint" title="Click to copy: ${esc(r.entrypoint)}">${esc(r.entrypoint)}</button></td>
            <td><button class="bench-copy-cell" type="button" data-copy-url="${esc(r.openAICompatUrl)}" aria-label="Copy OpenAI-compatible endpoint" title="Click to copy: ${esc(r.openAICompatUrl)}">${esc(r.openAICompatUrl)}</button></td>
            <td>${esc(r.authHeader)}</td>
            <td class="bench-num">${r.pingMs != null ? `${r.pingMs}ms` : '—'}</td>
            <td class="bench-num">${r.examMs != null ? `${r.examMs}ms` : '—'}</td>
          </tr>`
        )
        .join('');
    };

    const renderAllRowsHtml = (filteredAll, totalCount) => {
      if (!filteredAll.length) {
        const msg = totalCount ? 'No benchmark results match the current filter.' : 'No benchmark results yet.';
        return `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px;">${msg}</td></tr>`;
      }
      return filteredAll
        .map((r) => {
          const cls =
            r.status === 'PASS'
              ? 'pill-pass'
              : isRetryStatus(r.status)
              ? 'pill-retry'
              : isFailStatus(r.status)
              ? 'pill-fail'
              : 'pill-muted';
          return `<tr>
            <td><span class="pill ${cls}">${esc(r.status)}</span></td>
            <td>${esc(r.serviceName)}</td>
            <td>${esc(r.modelId)}</td>
            <td class="bench-num">${r.pingMs != null ? `${r.pingMs}ms` : '—'}</td>
            <td class="bench-num">${r.examMs != null ? `${r.examMs}ms` : '—'}</td>
            <td title="${esc(r.reason)}">${esc(r.reason)}</td>
          </tr>`;
        })
        .join('');
    };

    const updateFilteredTableOnly = () => {
      if (!overlayEl || !overlayEl.isConnected) return;
      const q = state.filterText.trim().toLowerCase();
      const allRes = Object.values(state.results);
      const countEl = overlayEl.querySelector('#b-filter-count');
      if (state.activeTab === 'passed') {
        const passedRes = allRes.filter((r) => r.status === 'PASS');
        const filtered = q
          ? passedRes.filter((r) =>
              `${r.serviceId} ${r.serviceName} ${r.modelId} ${r.entrypoint} ${r.openAICompatUrl}`.toLowerCase().includes(q)
            )
          : passedRes;
        const tbody = overlayEl.querySelector('#b-passed-tbody');
        if (tbody) {
          tbody.innerHTML = renderPassedRowsHtml(filtered, passedRes.length);
          tbody.querySelectorAll('[data-copy-url]').forEach((cell) => {
            cell.onclick = () => copyEndpointUrl(cell.dataset.copyUrl);
          });
        }
        if (countEl) countEl.textContent = `${filtered.length}/${passedRes.length}`;
      } else if (state.activeTab === 'all') {
        const filtered = q
          ? allRes.filter((r) =>
              `${r.status} ${r.serviceId} ${r.serviceName} ${r.modelId} ${r.reason}`.toLowerCase().includes(q)
            )
          : allRes;
        const tbody = overlayEl.querySelector('#b-all-tbody');
        if (tbody) tbody.innerHTML = renderAllRowsHtml(filtered, allRes.length);
        if (countEl) countEl.textContent = `${filtered.length}/${allRes.length}`;
      }
    };

    const bindFilterAndCopyHandlers = (body) => {
      const inp = body.querySelector('#b-filter-input');
      if (inp) {
        inp.oninput = () => {
          state.filterText = inp.value;
          updateFilteredTableOnly();
        };
      }
      const clr = body.querySelector('#b-filter-clear');
      if (clr) {
        clr.onclick = () => {
          state.filterText = '';
          renderTabBody();
        };
      }
      body.querySelectorAll('[data-copy-url]').forEach((cell) => {
        cell.onclick = () => copyEndpointUrl(cell.dataset.copyUrl);
      });
    };

    const renderTabBody = () => {
      if (!overlayEl || !overlayEl.isConnected) { overlayEl = null; return; }
      const body = overlayEl.querySelector('#bench-tab-body');
      if (!body) return;

      const prevBodyScroll = body.scrollTop;
      const prevWrap = body.querySelector('.bench-table-wrap');
      const prevWrapScroll = prevWrap ? prevWrap.scrollTop : 0;

      const allRes = Object.values(state.results);
      const passedRes = allRes.filter((r) => r.status === 'PASS');

      if (state.activeTab === 'keys') {
        body.innerHTML = `
          <div class="bench-grid">
            <div class="bench-card">
              <div class="field-label">Bulk CSV Upload / Paste API Keys</div>
              <div style="font-size:11px;color:var(--text-dim);">Auto-detects Google AI Studio (<b>AQ.… / AIza…</b>), Groq, OpenRouter, NVIDIA, Vercel, Z.ai, Cerebras &amp; probes Mistral/Cohere/CF.</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn-gold-sm" id="b-upload-csv">Upload .CSV</button>
                <button class="btn-ghost-sm" id="b-sample-csv">Sample CSV</button>
                <button class="btn-ghost-sm" id="b-redetect">Re-detect Keys</button>
                <button class="btn-ghost-sm" id="b-clear-keys">Clear All</button>
                <input type="file" id="b-csv-input" accept=".csv,.tsv,.txt,.env" multiple hidden />
              </div>
              <textarea id="b-paste-keys" class="thin-input" rows="2" aria-label="Paste raw API keys, CSV, or environment lines" placeholder="Paste raw keys, CSV, or .env lines here…"></textarea>
              <button class="btn-ghost-sm" id="b-import-paste">Import Pasted Keys</button>
              <div class="bench-quick-links">
                <span class="bench-quick-label">Get Keys:</span>
                ${Object.values(SERVICES)
                  .map(
                    (s) =>
                      `<a class="bench-quick-link" href="${esc(s.apiKeyUrl)}" target="_blank" rel="noopener noreferrer" title="Register / Get API Key at ${esc(s.name)} (${esc(s.apiKeyUrl)})">${esc(s.id)} ↗</a>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="bench-card">
              <div class="field-label">Parallel Execution, Endpoints &amp; CSV Options</div>
              <div class="setting-row">
                <span>Per-Service Concurrency / Delay / Timeout (ms)</span>
                <div style="display:flex;gap:4px;">
                  <input type="number" id="b-conc" min="1" max="8" class="thin-input" style="width:46px" value="${state.config.concurrency}" aria-label="Maximum parallel requests per service" />
                  <input type="number" id="b-delay" min="0" max="5000" step="50" class="thin-input" style="width:60px" value="${state.config.delayMs}" aria-label="Delay between requests in milliseconds" />
                  <input type="number" id="b-timeout" min="5000" max="120000" step="1000" class="thin-input" style="width:72px" value="${state.config.timeoutMs}" aria-label="Request timeout in milliseconds" />
                </div>
              </div>
              <div class="setting-row">
                <span>Cloudflare Account ID</span>
                <input type="text" id="b-cf-acc" class="thin-input" style="width:165px" value="${esc(state.config.cloudflareAccountId)}" placeholder="Auto-discovered if blank" aria-label="Cloudflare account ID" />
              </div>
              <div class="setting-row">
                <span>Z.ai Endpoint Base</span>
                <select id="b-zai-url" class="thin-input" style="width:165px" aria-label="Z.ai endpoint base">
                  <option value="https://api.z.ai/api/paas/v4" ${state.config.zaiBaseUrl.includes('/api/paas/v4') ? 'selected' : ''}>Standard (/api/paas/v4)</option>
                  <option value="https://api.z.ai/api/coding/paas/v4" ${state.config.zaiBaseUrl.includes('/api/coding/') ? 'selected' : ''}>Coding (/api/coding/paas/v4)</option>
                </select>
              </div>
              <div class="setting-row">
                <span>CORS Proxy Prefix</span>
                <input type="text" id="b-cors" class="thin-input" style="width:165px" value="${esc(state.config.corsProxy)}" placeholder="Optional relay URL" aria-label="Optional CORS proxy prefix" />
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:10px;font-size:11px;color:var(--text-dim);">
                <label><input type="checkbox" id="b-skip-nonchat" ${state.config.skipNonChat ? 'checked' : ''} /> Skip non-chat</label>
                <label><input type="checkbox" id="b-or-free" ${state.config.openRouterFreeOnly ? 'checked' : ''} /> OpenRouter :free only</label>
                <label title="API credentials are sensitive; enable only when the CSV destination is trusted."><input type="checkbox" id="b-inc-key" ${state.config.includeRawKeyInCsv ? 'checked' : ''} /> Export raw keys</label>
                <label><input type="checkbox" id="b-expand-csv" ${state.config.expandCsvPerKey ? 'checked' : ''} /> Expand rows (key × model)</label>
              </div>
              <div class="bench-note">Raw API keys are omitted from CSV unless you explicitly enable export.</div>
            </div>
          </div>

          <div class="field-label" style="flex-shrink:0;">All 10 Services — Click ▶ for Single Service or "Bench All (Parallel)" Above</div>
          <div class="bench-matrix" id="b-service-matrix"></div>

          <div class="bench-table-wrap" style="flex:0 0 auto;max-height:320px;">
            <table class="bench-table">
              <thead><tr><th>Service</th><th>Key</th><th>Label / CF Acc</th><th>Auth Status</th><th>Detail</th><th></th></tr></thead>
              <tbody id="b-keys-tbody"></tbody>
            </table>
          </div>
        `;

        renderKeysTbodyAndMatrix();

        const csvInp = document.getElementById('b-csv-input');
        document.getElementById('b-upload-csv').onclick = () => csvInp.click();
        csvInp.onchange = async () => {
          let added = 0;
          let updated = 0;
          const byService = {};
          const failures = [];
          for (const f of csvInp.files || []) {
            try {
              const res = importKeysFromText(await f.text());
              added += res.added;
              updated += res.updated;
              for (const [k, v] of Object.entries(res.byService)) byService[k] = (byService[k] || 0) + v;
            } catch (err) {
              failures.push(`${f.name}: ${err?.message || String(err)}`);
            }
          }
          csvInp.value = '';
          if (added || updated || !failures.length) showImportFeedback({ added, updated, byService });
          if (failures.length) {
            ctx.ui.toast(`Could not import ${failures.length} file(s): ${failures.join('; ')}`, 'error');
          }
          updateShellHeader();
          renderKeysTbodyAndMatrix();
        };
        document.getElementById('b-sample-csv').onclick = () => {
          const sample =
            'service,api_key,account_id,label\n' +
            'gemini,AQ.ExampleGoogleAIStudioKey1234567890,,personal-gemini\n' +
            'groq,gsk_ExampleKey1234567890123456789012345,,groq-key-1\n' +
            'cloudflare,cf_token_example,your_cf_account_id,cf-workers\n';
          downloadBlob(sample, 'sample-api-keys.csv');
        };
        document.getElementById('b-redetect').onclick = () => {
          const count = redetectAllKeys();
          ctx.ui.toast(`Re-scanned keys (${count} updated)`, 'gold');
          updateShellHeader();
          renderKeysTbodyAndMatrix();
        };
        document.getElementById('b-import-paste').onclick = () => {
          const ta = document.getElementById('b-paste-keys');
          try {
            const res = importKeysFromText(ta.value);
            ta.value = '';
            showImportFeedback(res);
            updateShellHeader();
            renderKeysTbodyAndMatrix();
          } catch (err) {
            ctx.ui.toast(`Could not import pasted keys: ${err?.message || String(err)}`, 'error');
          }
        };
        document.getElementById('b-clear-keys').onclick = () => {
          state.keys = [];
          state.results = {};
          state.retryQueue = [];
          state.telemetry.serviceProgress = {};
          persistState();
          updateStatusBar();
          updateShellHeader();
          updateTelemetryUI();
          renderKeysTbodyAndMatrix();
        };

        const bindCfg = () => {
          state.config.concurrency = clampConfigNumber(document.getElementById('b-conc').value, 1, 8, 2, true);
          state.config.delayMs = clampConfigNumber(document.getElementById('b-delay').value, 0, 5000, 250);
          state.config.timeoutMs = clampConfigNumber(document.getElementById('b-timeout').value, 5000, 120000, 45000);
          document.getElementById('b-conc').value = state.config.concurrency;
          document.getElementById('b-delay').value = state.config.delayMs;
          document.getElementById('b-timeout').value = state.config.timeoutMs;
          state.config.cloudflareAccountId = document.getElementById('b-cf-acc').value.trim();
          state.config.zaiBaseUrl = document.getElementById('b-zai-url').value;
          state.config.corsProxy = document.getElementById('b-cors').value.trim();
          state.config.skipNonChat = document.getElementById('b-skip-nonchat').checked;
          state.config.openRouterFreeOnly = document.getElementById('b-or-free').checked;
          state.config.includeRawKeyInCsv = document.getElementById('b-inc-key').checked;
          state.config.expandCsvPerKey = document.getElementById('b-expand-csv').checked;
          persistState();
        };
        ['b-conc', 'b-delay', 'b-timeout', 'b-cf-acc', 'b-zai-url', 'b-cors', 'b-skip-nonchat', 'b-or-free', 'b-inc-key', 'b-expand-csv'].forEach((id) => {
          document.getElementById(id).onchange = bindCfg;
        });
      } else if (state.activeTab === 'passed') {
        const q = state.filterText.trim().toLowerCase();
        const filteredPassed = q
          ? passedRes.filter((r) =>
              `${r.serviceId} ${r.serviceName} ${r.modelId} ${r.entrypoint} ${r.openAICompatUrl}`.toLowerCase().includes(q)
            )
          : passedRes;
        body.innerHTML = `
          <div class="bench-filter-bar">
            <input type="search" id="b-filter-input" class="thin-input" value="${esc(state.filterText)}" placeholder="Filter passed models by service, model ID, or endpoint…" />
            <span id="b-filter-count" style="font-size:11px;color:var(--text-dim);font-family:var(--font-mono);">${filteredPassed.length}/${passedRes.length}</span>
            ${state.filterText ? `<button class="btn-ghost-xs" id="b-filter-clear">Clear</button>` : ''}
          </div>
          <div class="bench-table-wrap">
            <table class="bench-table">
              <thead><tr><th>Service</th><th>Model ID</th><th>Exact Model Endpoint (click to copy)</th><th>OpenAI-Compat Endpoint (click to copy)</th><th>Auth Header</th><th>Ping</th><th>Exam</th></tr></thead>
              <tbody id="b-passed-tbody">
                ${renderPassedRowsHtml(filteredPassed, passedRes.length)}
              </tbody>
            </table>
          </div>
        `;
        bindFilterAndCopyHandlers(body);
      } else if (state.activeTab === 'retry') {
        body.innerHTML = `
          <div class="bench-table-wrap">
            <table class="bench-table">
              <thead><tr><th>Service</th><th>Model ID</th><th>Paused At</th><th>Category</th><th>Attempts</th><th>Reason</th><th>Action</th></tr></thead>
              <tbody>
                ${
                  state.retryQueue.length
                    ? state.retryQueue
                        .map(
                          (q, i) => `<tr>
                            <td>${esc(SERVICES[q.serviceId]?.name || q.serviceId)}</td>
                            <td>${esc(q.modelId)}</td>
                            <td><span class="pill pill-retry">Phase ${q.phase}</span></td>
                            <td>${esc(q.category || 'HIGH_DEMAND')}</td>
                            <td>${q.attempts || 1}</td>
                            <td title="${esc(q.reason)}">${esc(q.reason)}</td>
                            <td><button class="btn-ghost-xs" data-retry-idx="${i}" ${state.running ? 'disabled' : ''}>Retry</button></td>
                          </tr>`
                        )
                        .join('')
                    : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px;">Retry queue is empty.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        `;
        body.querySelectorAll('[data-retry-idx]').forEach((btn) => {
          btn.onclick = () => retryHighDemand([state.retryQueue[Number(btn.dataset.retryIdx)]]);
        });
      } else {
        const q = state.filterText.trim().toLowerCase();
        const filteredAll = q
          ? allRes.filter((r) =>
              `${r.status} ${r.serviceId} ${r.serviceName} ${r.modelId} ${r.reason}`.toLowerCase().includes(q)
            )
          : allRes;
        body.innerHTML = `
          <div class="bench-filter-bar">
            <input type="search" id="b-filter-input" class="thin-input" value="${esc(state.filterText)}" placeholder="Filter all results by status, service, model ID, or detail…" />
            <span id="b-filter-count" style="font-size:11px;color:var(--text-dim);font-family:var(--font-mono);">${filteredAll.length}/${allRes.length}</span>
            ${state.filterText ? `<button class="btn-ghost-xs" id="b-filter-clear">Clear</button>` : ''}
          </div>
          <div class="bench-table-wrap" style="flex:1;">
            <table class="bench-table">
              <thead><tr><th>Status</th><th>Service</th><th>Model ID</th><th>Ping</th><th>Exam</th><th>Details</th></tr></thead>
              <tbody id="b-all-tbody">
                ${renderAllRowsHtml(filteredAll, allRes.length)}
              </tbody>
            </table>
          </div>
          <pre class="guide-pre" style="max-height:130px;flex-shrink:0;">${esc(state.logs.join('\n') || 'Diagnostic logs appear here during benchmark runs.')}</pre>
        `;
        bindFilterAndCopyHandlers(body);
      }

      body.scrollTop = prevBodyScroll;
      const nextWrap = body.querySelector('.bench-table-wrap');
      if (nextWrap && prevWrapScroll) nextWrap.scrollTop = prevWrapScroll;
    };

    const mountDashboard = () => {
      ctx.editor.setOverlay((el) => {
        overlayEl = el;
        el.innerHTML = `
          <div class="bench-wrap">
            <div class="bench-top">
              <div>
                <div class="bench-title-row">
                  <div class="bench-title">AI API KEY &amp; MODEL BENCHMARK</div>
                  <span class="bench-ver">v1.5.1</span>
                </div>
                <div id="b-counts" class="bench-counts"></div>
              </div>
              <div class="bench-actions">
                <button class="btn-gold-sm" id="b-run">Bench All (Parallel)</button>
                <button class="btn-danger-outline hidden" id="b-stop">Stop</button>
                <button class="btn-ghost-sm" id="b-retry-all">Retry Queued (0)</button>
                <button class="btn-ghost-sm" id="b-dl-csv">Export CSV</button>
                <button class="btn-ghost-sm" id="b-ws-csv">Save CSV to Editor</button>
                <button class="btn-ghost-sm" id="b-close">Back to Editor</button>
              </div>
            </div>

            <div id="b-telemetry" class="bench-telemetry"></div>

            <div class="bench-tabs">
              <button class="bench-tab" type="button" data-tab="keys" aria-pressed="false"></button>
              <button class="bench-tab" type="button" data-tab="passed" aria-pressed="false"></button>
              <button class="bench-tab" type="button" data-tab="retry" aria-pressed="false"></button>
              <button class="bench-tab" type="button" data-tab="all" aria-pressed="false"></button>
            </div>

            <div id="bench-tab-body" class="bench-body-scroll" role="region" aria-label="Benchmark view"></div>
          </div>
        `;

        el.querySelectorAll('.bench-tab').forEach((btn) => {
          btn.onclick = () => {
            state.activeTab = btn.dataset.tab;
            updateShellHeader();
            renderTabBody();
          };
        });

        el.querySelector('#b-run').onclick = () => runBenchmark(null);
        el.querySelector('#b-stop').onclick = () => state.abortController?.abort();
        el.querySelector('#b-retry-all').onclick = () => retryHighDemand();
        el.querySelector('#b-dl-csv').onclick = downloadPassedCsv;
        el.querySelector('#b-ws-csv').onclick = saveCsvToWorkspace;
        el.querySelector('#b-close').onclick = () => {
          overlayEl = null;
          ctx.editor.setOverlay(null);
        };

        updateShellHeader();
        updateTelemetryUI();
        renderTabBody();
      });
    };

    const toggleDashboard = () => {
      if (overlayEl && overlayEl.isConnected) {
        overlayEl = null;
        ctx.editor.setOverlay(null);
      } else {
        mountDashboard();
      }
    };

    /* ======================================================================
       9. Register Commands, Menu Items & Toolbar Entry Points
       ====================================================================== */
    ctx.commands.register({
      id: 'ai-benchmark.toggle',
      category: 'Plugins',
      title: 'AI Benchmark: Toggle Console',
      run: toggleDashboard
    });

    ctx.ui.addPluginMenuItem({
      id: 'open-bench',
      label: 'AI Benchmark: Open Console',
      onClick: () => {
        if (!overlayEl || !overlayEl.isConnected) mountDashboard();
      }
    });

    ctx.ui.addPluginMenuItem({
      id: 'bench-all',
      label: 'AI Benchmark: Bench All Services (Parallel)',
      onClick: () => {
        if (!overlayEl || !overlayEl.isConnected) mountDashboard();
        runBenchmark(null);
      }
    });

    ctx.ui.addPluginMenuItem({
      id: 'retry-high-demand',
      label: 'AI Benchmark: Retry Queued Models',
      onClick: () => {
        if (!overlayEl || !overlayEl.isConnected) mountDashboard();
        retryHighDemand();
      }
    });

    ctx.ui.addPluginMenuItem({
      id: 'export-csv',
      label: 'AI Benchmark: Export Passed Models CSV',
      onClick: downloadPassedCsv
    });

    ctx.ui.addToolbarButton({
      id: 'bench-btn',
      title: 'Toggle AI API Key & Model Benchmark',
      label: 'AI Bench',
      onClick: toggleDashboard
    });

    redetectAllKeys();
    updateStatusBar();
    syncVerifiedModelsToGlobalStorage();

    return () => {
      stopTicker();
      state.abortController?.abort();
      overlayEl = null;
    };
  }
};