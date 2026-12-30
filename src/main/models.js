// Models shown before any key is added, newest first. Checked on 2026-12-26 against each provider's own model page
// (OpenRouter: its public list). "Load models" adds anything newer, and those stay in the list.
export const MODELS = {
  anthropic: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-opus-5', 'claude-sonnet-5', 'claude-opus-4-8'],
  openai: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
  gemini: ['gemini-helium', 'gemini-4-neon', 'gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  openrouter: ['anthropic/claude-opus-5.6', 'anthropic/claude-sonnet-5.6', 'anthropic/claude-haiku-5.5', 'openai/gpt-6.3-astra', 'openai/gpt-6.2-sol', 'google/gemini-helium', 'google/gemini-4-neon', 'google/gemini-3.8-flash', 'x-ai/grok-4.7', 'deepseek/deepseek-v4.1-flash-1214', 'mistralai/mistral-large-4-0', 'qwen/qwen4-max', 'moonshotai/kimi-k3.1-pro', 'z-ai/glm-5.4', 'minimax/minimax-m4'],
  groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen/qwen3.8-27b'],
  deepseek: ['deepseek-flash', 'deepseek-v4-pro'],
  mistral: ['mistral-large-4-0', 'mistral-small-latest', 'mistral-5-flash', 'mistral-5-nano'],
  xai: ['grok-4.7', 'grok-4.6', 'grok-4.5', 'grok-4.3'],
  together: ['moonshotai/Kimi-K3.1-Pro', 'moonshotai/Kimi-K3', 'zai-org/GLM-5.3', 'zai-org/GLM-5.3-Flash', 'deepseek-ai/DeepSeek-V4.1-Flash', 'MiniMaxAI/MiniMax-M3.1-Flash', 'Qwen/Qwen3.5-9B'],
  ollama: ['qwen4', 'qwen3.8', 'mistral-5-flash', 'mistral-5-nano'],
};
// Where each provider hands out keys.
export const KEY_PAGES = {
  anthropic: 'https://platform.claude.com/settings/keys', openai: 'https://platform.openai.com/api-keys', gemini: 'https://aistudio.google.com/apikey', openrouter: 'https://openrouter.ai/settings/keys', groq: 'https://console.groq.com/keys',
  deepseek: 'https://platform.deepseek.com/api_keys', mistral: 'https://console.mistral.ai/api-keys', xai: 'https://console.x.ai', together: 'https://api.together.ai/settings/api-keys',
};
// Built-in models first, then the ones a "Load models" brought in.
export const modelList = (id, loaded = []) => [...new Set([...(MODELS[id] || []), ...loaded])];

// Turns a provider's own list into ids that can chat: no batch copies, and nothing that only makes sound, pictures or embeddings.
const NOT_CHAT = /embed|whisper|tts|transcri|moderation|dall-e|gpt-image|imagen|veo|sora|rerank|realtime|speech|-live|aqa|:batch$|:tee$/i;
export function chatModels(list) {
  return list.filter((m) => !m.supported_parameters || m.supported_parameters.includes('tools')).map((m) => String(m.id || m.name || '').replace(/^models\//, '')).filter((id) => id && !NOT_CHAT.test(id)).sort();
}

// Names for newly pasted keys: the given name (numbered when several come at once), or the last four letters.
export function newKeys(text, name, have = []) {
  const values = [...new Set(String(text).split(/[\s,;]+/).filter(Boolean))].filter((v) => !have.includes(v)); name = cleanName(name);
  return values.map((value, i) => ({ value, tail: '…' + value.slice(-4), label: name ? (values.length > 1 ? `${name} ${i + 1}` : name) : '…' + value.slice(-4) }));
}
export const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);
