/**
 * Local development server
 * Run with: npm run dev
 *
 * In production/Lambda this file is NOT used — lambda.ts is the entry point.
 */
import { createApp } from './index'
import { config } from './config'
import { logger } from './utils/logger'

const app = createApp()

app.listen(config.port, () => {
  logger.info(`🚀 PrepVault backend (local) running on http://localhost:${config.port}`)
  logger.info(`   LLM provider : ${config.llmProvider}`)
  logger.info(`   LLM model    : ${config.llmProvider === 'openrouter' ? config.openrouterModel : config.ollamaModel}`)
  logger.info(`   Spreadsheet  : ${config.googleSpreadsheetId}`)
  logger.info(`   Env          : ${config.nodeEnv}`)
  logger.info('')
  logger.info('  Routes:')
  logger.info(`  GET    http://localhost:${config.port}/api/health`)
  logger.info(`  GET    http://localhost:${config.port}/api/questions`)
  logger.info(`  POST   http://localhost:${config.port}/api/questions`)
  logger.info(`  POST   http://localhost:${config.port}/api/twitter/preview`)
  logger.info(`  POST   http://localhost:${config.port}/api/twitter/import`)
})
