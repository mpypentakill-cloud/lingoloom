/**
 * Server-side mirror of `src/data/providers.ts`.
 *
 * Keep the `id`, `kind`, `baseUrl` and `defaultModel` fields in sync with the
 * frontend catalogue. The gateway only needs the wire protocol (`kind`), the
 * default endpoint and the default model; UI-only fields (taglines, hues,
 * docs links...) stay in the frontend.
 *
 * This file is plain ESM with no dependencies so it can be imported by the
 * gateway, scripts and tests alike.
 */

/** @typedef {'openai' | 'anthropic'} ProviderKind */

/**
 * @typedef {object} ServerProvider
 * @property {string} id
 * @property {string} name
 * @property {ProviderKind} kind
 * @property {string} baseUrl
 * @property {string} defaultModel
 * @property {boolean} requiresKey
 * @property {boolean} [local]
 */

/** @type {ServerProvider[]} */
export const PROVIDERS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    kind: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresKey: true,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    requiresKey: true,
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-5',
    requiresKey: true,
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    kind: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    requiresKey: true,
  },
  {
    id: 'qwen',
    name: '通义千问 Qwen',
    kind: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    requiresKey: true,
  },
  {
    id: 'moonshot',
    name: '月之暗面 Kimi',
    kind: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k2-turbo-preview',
    requiresKey: true,
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    kind: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    requiresKey: true,
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    kind: 'openai',
    baseUrl: 'https://api.minimaxi.com/v1',
    defaultModel: 'MiniMax-Text-01',
    requiresKey: true,
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow 硅基流动',
    kind: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    requiresKey: true,
  },
  {
    id: 'antdigital',
    name: '蚂蚁数科 DTMaaS',
    kind: 'openai',
    baseUrl: 'https://maas-api.antdigital.com/v1',
    defaultModel: 'qwen3.6-plus',
    requiresKey: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    kind: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4.1-mini',
    requiresKey: true,
  },
  {
    id: 'groq',
    name: 'Groq',
    kind: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    requiresKey: true,
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    kind: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-4-fast',
    requiresKey: true,
  },
  {
    id: 'ollama',
    name: 'Ollama',
    kind: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen3:8b',
    requiresKey: false,
    local: true,
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    kind: 'openai',
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    requiresKey: false,
    local: true,
  },
  {
    id: 'custom',
    name: 'Custom endpoint',
    kind: 'openai',
    baseUrl: '',
    defaultModel: '',
    requiresKey: false,
  },
];

/** @type {Record<string, ServerProvider>} */
export const PROVIDER_MAP = Object.fromEntries(PROVIDERS.map((provider) => [provider.id, provider]));

export const DEFAULT_PROVIDER_ID = 'deepseek';

/** @param {string} id */
export function getProvider(id) {
  return PROVIDER_MAP[id] ?? null;
}

/**
 * Remote provider hostnames that are always allowed as a `baseUrl` override.
 * Loopback / LAN hosts are deliberately NOT included here (see below).
 */
export const KNOWN_AI_HOSTS = new Set(
  PROVIDERS.filter((provider) => provider.baseUrl && !provider.local)
    .map((provider) => {
      try {
        return new URL(provider.baseUrl).hostname.toLowerCase().replace(/^\[|\]$/g, '');
      } catch {
        return '';
      }
    })
    .filter(Boolean),
);

/**
 * Exact origins of the built-in local providers (Ollama / LM Studio).
 *
 * These fixed endpoints are allowed without `ALLOW_CUSTOM_AI_HOSTS` so the
 * "local model" providers keep working out of the box. Any other loopback or
 * private-network address — including a different port on localhost — is
 * rejected unless `ALLOW_CUSTOM_AI_HOSTS=1` or the host is listed in
 * `EXTRA_AI_HOSTS`. This keeps the default SSRF surface limited to the two
 * documented local inference ports.
 */
export const LOCAL_AI_ORIGINS = new Set([
  'http://localhost:11434',
  'http://127.0.0.1:11434',
  'http://[::1]:11434',
  'http://localhost:1234',
  'http://127.0.0.1:1234',
  'http://[::1]:1234',
]);
