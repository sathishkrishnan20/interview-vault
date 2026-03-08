import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { config } from './config'
import { logger } from './utils/logger'
import { errorHandler, notFound } from './middleware/errorHandler'

// Routes
import healthRouter from './routes/health.route'
import questionsRouter from './routes/questions.route'
import twitterRouter from './routes/twitter.route'

export function createApp() {
  const app = express()

  // ─── Security ──────────────────────────────────────────────────────────────
  app.use(helmet())
  app.use(
    cors({
      origin: config.allowedOrigins,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  )

  // ─── Rate limiting ─────────────────────────────────────────────────────────
  // NOTE: In Lambda, each invocation is stateless so in-memory rate limiting
  // only applies within a single warm container. For production use, swap
  // rateLimit store to Redis (e.g. rate-limit-redis) or use API Gateway
  // throttling instead (configured in serverless.yml).
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: { error: 'Too many requests, please try again later.' },
    // Skip rate limiting if API Gateway already handles it
    skip: () => process.env.SKIP_RATE_LIMIT === 'true',
  })

  const llmLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    message: { error: 'LLM rate limit exceeded. Max 10 requests per minute.' },
    skip: () => process.env.SKIP_RATE_LIMIT === 'true',
  })

  app.use(limiter)

  // ─── Body parsing ──────────────────────────────────────────────────────────
  app.use(express.json({ limit: '1mb' }))
  app.use(express.urlencoded({ extended: true }))

  // ─── Request logging ───────────────────────────────────────────────────────
  app.use((req, _res, next) => {
    logger.debug(`${req.method} ${req.path}`)
    next()
  })

  // ─── Routes ────────────────────────────────────────────────────────────────
  app.use('/api/health', healthRouter)
  app.use('/api/questions', questionsRouter)
  app.use('/api/twitter', llmLimiter, twitterRouter)

  // ─── 404 & Error handling ──────────────────────────────────────────────────
  app.use(notFound)
  app.use(errorHandler)

  return app
}

export default createApp()
