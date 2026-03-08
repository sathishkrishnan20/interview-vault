import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const configSchema = z.object({
  port: z.coerce.number().default(4000),
  nodeEnv: z.enum(['development', 'production', 'test']).default('development'),
  allowedOrigins: z.string().transform((s) => s.split(',')).default('http://localhost:3000'),

  // Twitter
  twitterBearerToken: z.string().min(1, 'TWITTER_BEARER_TOKEN is required'),

  // Google Sheets
  googleSpreadsheetId: z.string().min(1, 'GOOGLE_SPREADSHEET_ID is required'),
  googleServiceAccountJson: z.string().optional(),
  googleServiceAccountPath: z.string().optional(),

  // LLM
  llmProvider: z.enum(['openrouter', 'ollama']).default('openrouter'),

  // OpenRouter
  openrouterApiKey: z.string().optional(),
  openrouterModel: z.string().default('anthropic/claude-3-haiku'),
  openrouterSiteUrl: z.string().default('http://localhost:3000'),
  openrouterSiteName: z.string().default('PrepVault'),

  // Ollama
  ollamaBaseUrl: z.string().default('http://localhost:11434'),
  ollamaModel: z.string().default('llama3.1'),

  // LLM shared
  llmMaxTokens: z.coerce.number().default(1024),
  llmTemperature: z.coerce.number().default(0.2),
})

function loadConfig() {
  const raw = {
    port: process.env.PORT,
    nodeEnv: process.env.NODE_ENV,
    allowedOrigins: process.env.ALLOWED_ORIGINS,
    twitterBearerToken: process.env.TWITTER_BEARER_TOKEN,
    googleSpreadsheetId: process.env.GOOGLE_SPREADSHEET_ID,
    googleServiceAccountJson: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
    googleServiceAccountPath: process.env.GOOGLE_SERVICE_ACCOUNT_PATH,
    llmProvider: process.env.LLM_PROVIDER,
    openrouterApiKey: process.env.OPENROUTER_API_KEY,
    openrouterModel: process.env.OPENROUTER_MODEL,
    openrouterSiteUrl: process.env.OPENROUTER_SITE_URL,
    openrouterSiteName: process.env.OPENROUTER_SITE_NAME,
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL,
    ollamaModel: process.env.OLLAMA_MODEL,
    llmMaxTokens: process.env.LLM_MAX_TOKENS,
    llmTemperature: process.env.LLM_TEMPERATURE,
  }

  const result = configSchema.safeParse(raw)
  if (!result.success) {
    console.error('❌ Invalid configuration:')
    result.error.errors.forEach((e) => {
      console.error(`  ${e.path.join('.')}: ${e.message}`)
    })
    process.exit(1)
  }

  return result.data
}

export const config = loadConfig()
export type Config = typeof config
