import { Router, Request, Response } from 'express'
import { z } from 'zod'
import {
  getAllQuestions,
  appendQuestion,
  updateQuestion,
  deleteQuestion,
} from '../services/sheets.service'
import { categorizeQuestion } from '../services/categorize.service'
import { logger } from '../utils/logger'

const router = Router()

const questionSchema = z.object({
  topic: z.string().min(1),
  question: z.string().min(5),
  answer: z.string().min(5),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  tags: z.array(z.string()).default([]),
  sourceUrl: z.string().url().optional(),
})

// GET /api/questions
router.get('/', async (_req: Request, res: Response) => {
  try {
    const questions = await getAllQuestions()
    return res.json({ questions, count: questions.length })
  } catch (err: any) {
    logger.error(`GET questions failed: ${err.message}`)
    return res.status(500).json({ error: err.message })
  }
})

// POST /api/questions
router.post('/', async (req: Request, res: Response) => {
  const parsed = questionSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() })
  }
  try {
    const question = await appendQuestion(parsed.data)
    return res.status(201).json({ question })
  } catch (err: any) {
    logger.error(`POST question failed: ${err.message}`)
    return res.status(500).json({ error: err.message })
  }
})

// PUT /api/questions/:id
router.put('/:id', async (req: Request, res: Response) => {
  const parsed = questionSchema.partial().safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() })
  }
  try {
    const existing = (await getAllQuestions()).find((q) => q.id === req.params.id)
    if (!existing) return res.status(404).json({ error: 'Question not found' })
    const updated = await updateQuestion({ ...existing, ...parsed.data })
    return res.json({ question: updated })
  } catch (err: any) {
    return res.status(500).json({ error: err.message })
  }
})

// DELETE /api/questions/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await deleteQuestion(req.params.id)
    return res.json({ success: true })
  } catch (err: any) {
    return res.status(500).json({ error: err.message })
  }
})

/**
 * POST /api/questions/categorize
 * Run LLM categorization on a raw Q&A — does NOT save, just returns suggestions
 */
router.post('/categorize', async (req: Request, res: Response) => {
  const schema = z.object({
    question: z.string().min(5),
    answer: z.string().min(5),
    llmProvider: z.enum(['openrouter', 'ollama']).optional(),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() })
  }
  try {
    const result = await categorizeQuestion(
      parsed.data.question,
      parsed.data.answer,
      parsed.data.llmProvider
    )
    return res.json(result)
  } catch (err: any) {
    return res.status(500).json({ error: err.message })
  }
})

export default router
