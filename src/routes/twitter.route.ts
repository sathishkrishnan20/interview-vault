import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { fetchTweetThread } from '../services/twitter.service'
import { extractAndCategorizeFromTweet } from '../services/categorize.service'
import { appendQuestion } from '../services/sheets.service'
import { logger } from '../utils/logger'

const router = Router()

const importSchema = z.object({
  url: z.string().url('Must be a valid URL').refine(
    (u) => u.includes('twitter.com') || u.includes('x.com'),
    'Must be a Twitter/X URL'
  ),
  llmProvider: z.enum(['openrouter', 'ollama']).optional(),
  topRepliesCount: z.coerce.number().min(1).max(10).default(5),
  saveToSheet: z.boolean().default(true),
})

/**
 * POST /api/twitter/import
 * Parse a tweet URL → extract Q&A → categorize → optionally save to Sheets
 *
 * Body: { url, llmProvider?, topRepliesCount?, saveToSheet? }
 */
router.post('/import', async (req: Request, res: Response) => {
  const parseResult = importSchema.safeParse(req.body)
  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    })
  }

  const { url, llmProvider, topRepliesCount, saveToSheet } = parseResult.data

  try {
    // Step 1: Fetch tweet + top replies from Twitter API
    logger.info(`Importing tweet: ${url}`)
    const thread = await fetchTweetThread(url)

    const replyTexts = thread.topReplies
      .slice(0, topRepliesCount)
      .map((r) => r.text)

    // Step 2: LLM extract question + answer + categorize
    logger.info(`Categorizing tweet via LLM (${llmProvider ?? 'default'})`)
    const categorized = await extractAndCategorizeFromTweet(
      thread.tweet.text,
      replyTexts,
      llmProvider
    )

    // Step 3: Optionally save to Google Sheets
    let saved = null
    if (saveToSheet) {
      saved = await appendQuestion({
        topic: categorized.topic,
        question: categorized.question,
        answer: categorized.answer,
        difficulty: categorized.difficulty,
        tags: categorized.tags,
        sourceUrl: url,
      })
    }

    return res.json({
      success: true,
      tweet: {
        id: thread.tweet.id,
        text: thread.tweet.text,
        author: thread.tweet.authorUsername,
        likes: thread.tweet.likeCount,
        replies: thread.tweet.replyCount,
      },
      topReplies: thread.topReplies.map((r) => ({
        text: r.text,
        author: r.authorUsername,
        likes: r.likeCount,
      })),
      categorized,
      saved,
    })
  } catch (err: any) {
    logger.error(`Tweet import failed: ${err.message}`, { url })
    return res.status(500).json({ error: err.message })
  }
})

/**
 * POST /api/twitter/preview
 * Preview tweet parsing without saving — useful for the frontend to show
 * what will be imported before confirming
 */
router.post('/preview', async (req: Request, res: Response) => {
  const parseResult = importSchema.omit({ saveToSheet: true }).safeParse(req.body)
  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    })
  }

  const { url, llmProvider, topRepliesCount } = parseResult.data

  try {
    const thread = await fetchTweetThread(url)
    const replyTexts = thread.topReplies.slice(0, topRepliesCount).map((r) => r.text)
    const categorized = await extractAndCategorizeFromTweet(thread.tweet.text, replyTexts, llmProvider)

    return res.json({
      tweet: thread.tweet,
      topReplies: thread.topReplies,
      categorized,
    })
  } catch (err: any) {
    logger.error(`Tweet preview failed: ${err.message}`)
    return res.status(500).json({ error: err.message })
  }
})

export default router
