import { Router, Request, Response } from 'express'
import { checkLLMHealth } from '../services/llm.service'
import { config } from '../config'

const router = Router()

router.get('/', async (_req: Request, res: Response) => {
  const llmHealth = await checkLLMHealth()

  return res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    config: {
      llmProvider: config.llmProvider,
      llmModel: config.llmProvider === 'openrouter' ? config.openrouterModel : config.ollamaModel,
      spreadsheetId: config.googleSpreadsheetId
        ? `${config.googleSpreadsheetId.slice(0, 8)}...`
        : 'not set',
    },
    llm: llmHealth,
  })
})

export default router
