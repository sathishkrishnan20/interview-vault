import axios from 'axios'
import { config } from '../config'
import { logger } from '../utils/logger'

export type LLMProvider = 'openrouter' | 'ollama'

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface LLMResponse {
  content: string
  provider: LLMProvider
  model: string
  promptTokens?: number
  completionTokens?: number
}

// ─── OpenRouter ───────────────────────────────────────────────────────────────

async function callOpenRouter(messages: LLMMessage[], systemPrompt?: string): Promise<LLMResponse> {
  if (!config.openrouterApiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured')
  }

  const allMessages: LLMMessage[] = systemPrompt
    ? [{ role: 'system', content: systemPrompt }, ...messages]
    : messages

  const response = await axios.post(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      model: config.openrouterModel,
      messages: allMessages,
      max_tokens: config.llmMaxTokens,
      temperature: config.llmTemperature,
    },
    {
      headers: {
        Authorization: `Bearer ${config.openrouterApiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': config.openrouterSiteUrl,
        'X-Title': config.openrouterSiteName,
      },
    }
  )

  const choice = response.data.choices?.[0]
  if (!choice) throw new Error('No response from OpenRouter')

  return {
    content: choice.message.content,
    provider: 'openrouter',
    model: config.openrouterModel,
    promptTokens: response.data.usage?.prompt_tokens,
    completionTokens: response.data.usage?.completion_tokens,
  }
}

// ─── Ollama ───────────────────────────────────────────────────────────────────

async function callOllama(messages: LLMMessage[], systemPrompt?: string): Promise<LLMResponse> {
  const allMessages: LLMMessage[] = systemPrompt
    ? [{ role: 'system', content: systemPrompt }, ...messages]
    : messages

  const response = await axios.post(
    `${config.ollamaBaseUrl}/api/chat`,
    {
      model: config.ollamaModel,
      messages: allMessages,
      stream: false,
      options: {
        temperature: config.llmTemperature,
        num_predict: config.llmMaxTokens,
      },
    },
    { timeout: 120_000 } // Ollama can be slow on first run
  )

  const content = response.data.message?.content
  if (!content) throw new Error('No response from Ollama')

  return {
    content,
    provider: 'ollama',
    model: config.ollamaModel,
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function callLLM(
  messages: LLMMessage[],
  systemPrompt?: string,
  providerOverride?: LLMProvider
): Promise<LLMResponse> {
  const provider = providerOverride ?? config.llmProvider

  logger.debug(`LLM call via ${provider}`, { messageCount: messages.length })

  try {
    if (provider === 'openrouter') {
      return await callOpenRouter(messages, systemPrompt)
    } else {
      return await callOllama(messages, systemPrompt)
    }
  } catch (err: any) {
    logger.error(`LLM call failed (${provider}): ${err.message}`)
    throw new Error(`LLM error [${provider}]: ${err.message}`)
  }
}

/**
 * Health check — verify connectivity to the configured LLM provider
 */
export async function checkLLMHealth(): Promise<{ ok: boolean; provider: LLMProvider; model: string; error?: string }> {
  const provider = config.llmProvider
  const model = provider === 'openrouter' ? config.openrouterModel : config.ollamaModel

  try {
    if (provider === 'ollama') {
      await axios.get(`${config.ollamaBaseUrl}/api/tags`, { timeout: 5000 })
    } else {
      if (!config.openrouterApiKey) throw new Error('API key not set')
      await axios.get('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${config.openrouterApiKey}` },
        timeout: 5000,
      })
    }
    return { ok: true, provider, model }
  } catch (err: any) {
    return { ok: false, provider, model, error: err.message }
  }
}
