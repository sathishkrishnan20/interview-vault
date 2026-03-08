import { callLLM } from './llm.service'
import { logger } from '../utils/logger'

export type Difficulty = 'Beginner' | 'Intermediate' | 'Advanced'

export interface CategorizedQuestion {
  question: string
  answer: string
  topic: string
  difficulty: Difficulty
  tags: string[]
  confidence: number // 0-1, how confident the LLM was
  reasoning?: string
}

// Known topics to guide the LLM (it can also propose new ones)
const KNOWN_TOPICS = [
  'Node.js', 'React.js', 'Vue.js', 'Angular', 'TypeScript', 'JavaScript',
  'System Design', 'CSS', 'HTML', 'Python', 'Java', 'Go', 'Rust',
  'DevOps', 'Docker', 'Kubernetes', 'AWS', 'SQL', 'MongoDB', 'GraphQL',
  'REST APIs', 'Testing', 'Security', 'Algorithms', 'Data Structures',
  'Next.js', 'Express.js', 'PostgreSQL', 'Redis', 'CI/CD', 'Git',
]

const SYSTEM_PROMPT = `You are an expert technical interviewer and content categorizer for a software engineering interview question bank.

Your job is to analyze a question and answer, then categorize them accurately.

Known topics (prefer these, but you may suggest a new one if clearly needed):
${KNOWN_TOPICS.join(', ')}

Difficulty definitions:
- Beginner: Foundational concepts, definitions, basic usage. A junior dev (0-1 yr exp) should know this.
- Intermediate: Requires understanding of how things work internally, tradeoffs, common patterns. Mid-level dev (2-4 yrs).
- Advanced: Deep internals, architecture, optimization, edge cases. Senior dev (5+ yrs).

Always respond with ONLY valid JSON — no markdown, no explanation outside JSON.`

const USER_PROMPT_TEMPLATE = (question: string, answer: string) => `
Categorize this interview Q&A:

QUESTION:
${question}

ANSWER:
${answer}

Respond with this exact JSON structure:
{
  "topic": "string (one of the known topics or a new specific one)",
  "difficulty": "Beginner" | "Intermediate" | "Advanced",
  "tags": ["array", "of", "3-6", "relevant", "lowercase", "tags"],
  "confidence": 0.0 to 1.0,
  "reasoning": "one sentence explaining your difficulty choice"
}
`

/**
 * Use LLM to categorize a question+answer pair
 */
export async function categorizeQuestion(
  question: string,
  answer: string,
  providerOverride?: 'openrouter' | 'ollama'
): Promise<Omit<CategorizedQuestion, 'question' | 'answer'>> {
  logger.debug('Categorizing question via LLM', { questionPreview: question.slice(0, 60) })

  const response = await callLLM(
    [{ role: 'user', content: USER_PROMPT_TEMPLATE(question, answer) }],
    SYSTEM_PROMPT,
    providerOverride
  )

  // Parse LLM JSON response — strip any accidental markdown fences
  let cleaned = response.content.trim()
  cleaned = cleaned.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '').trim()

  let parsed: any
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    logger.error('LLM returned invalid JSON', { raw: response.content })
    // Fallback — return sensible defaults
    return {
      topic: inferTopicFromText(question),
      difficulty: 'Intermediate',
      tags: extractSimpleTags(question),
      confidence: 0.3,
      reasoning: 'Fallback categorization — LLM returned invalid JSON',
    }
  }

  // Validate fields
  const difficulty = (['Beginner', 'Intermediate', 'Advanced'] as Difficulty[]).includes(parsed.difficulty)
    ? (parsed.difficulty as Difficulty)
    : 'Intermediate'

  return {
    topic: typeof parsed.topic === 'string' ? parsed.topic : inferTopicFromText(question),
    difficulty,
    tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 8) : [],
    confidence: typeof parsed.confidence === 'number' ? Math.min(1, Math.max(0, parsed.confidence)) : 0.7,
    reasoning: typeof parsed.reasoning === 'string' ? parsed.reasoning : undefined,
  }
}

/**
 * Parse a raw tweet thread into a structured Q&A,
 * then categorize it with the LLM
 */
export async function extractAndCategorizeFromTweet(
  tweetText: string,
  topReplies: string[],
  providerOverride?: 'openrouter' | 'ollama'
): Promise<CategorizedQuestion> {
  logger.debug('Extracting Q&A from tweet thread')

  const extractPrompt = `
You are analyzing a tweet that contains an interview question, and its top-liked replies which contain answers.

TWEET (the question):
${tweetText}

TOP REPLIES (potential answers, ordered by likes):
${topReplies.map((r, i) => `[Reply ${i + 1}]: ${r}`).join('\n\n')}

Tasks:
1. Extract/rephrase the interview question clearly (remove Twitter-specific language like hashtags, "Thread:", etc.)
2. Synthesize the best answer from the replies (combine insights from top replies into a coherent, complete answer)
3. Categorize the question

Respond with ONLY this JSON:
{
  "question": "clean rephrased question",
  "answer": "synthesized best answer from replies",
  "topic": "one of the known topics or a new specific tech topic",
  "difficulty": "Beginner" | "Intermediate" | "Advanced",
  "tags": ["3-6 lowercase tags"],
  "confidence": 0.0 to 1.0,
  "reasoning": "one sentence on difficulty choice"
}

Known topics: ${KNOWN_TOPICS.join(', ')}
`

  const response = await callLLM(
    [{ role: 'user', content: extractPrompt }],
    SYSTEM_PROMPT,
    providerOverride
  )

  let cleaned = response.content.trim()
  cleaned = cleaned.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '').trim()

  let parsed: any
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    logger.error('LLM returned invalid JSON for tweet extraction', { raw: response.content })
    // Best-effort fallback
    return {
      question: cleanTweetText(tweetText),
      answer: topReplies[0] || '',
      topic: inferTopicFromText(tweetText),
      difficulty: 'Intermediate',
      tags: extractSimpleTags(tweetText),
      confidence: 0.2,
    }
  }

  const difficulty = (['Beginner', 'Intermediate', 'Advanced'] as Difficulty[]).includes(parsed.difficulty)
    ? (parsed.difficulty as Difficulty)
    : 'Intermediate'

  return {
    question: parsed.question || cleanTweetText(tweetText),
    answer: parsed.answer || topReplies[0] || '',
    topic: parsed.topic || inferTopicFromText(tweetText),
    difficulty,
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.7,
    reasoning: parsed.reasoning,
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function cleanTweetText(text: string): string {
  return text
    .replace(/#\w+/g, '') // remove hashtags
    .replace(/@\w+/g, '') // remove mentions
    .replace(/https?:\/\/\S+/g, '') // remove URLs
    .replace(/\s+/g, ' ')
    .trim()
}

function inferTopicFromText(text: string): string {
  const lower = text.toLowerCase()
  const topicMap: [RegExp, string][] = [
    [/\bnode\.?js\b/i, 'Node.js'],
    [/\breact\.?js\b|\breact\b/i, 'React.js'],
    [/\bvue\.?js\b|\bvue\b/i, 'Vue.js'],
    [/\bangular\b/i, 'Angular'],
    [/\btypescript\b|\bts\b/i, 'TypeScript'],
    [/\bjavascript\b|\bjs\b/i, 'JavaScript'],
    [/\bsystem design\b/i, 'System Design'],
    [/\bdocker\b|\bcontainer\b/i, 'Docker'],
    [/\bkubernetes\b|\bk8s\b/i, 'Kubernetes'],
    [/\baws\b|\bamazon web\b/i, 'AWS'],
    [/\bsql\b|\bpostgres\b|\bmysql\b/i, 'SQL'],
    [/\bmongodb\b|\bmongo\b/i, 'MongoDB'],
    [/\bgraphql\b/i, 'GraphQL'],
    [/\bpython\b/i, 'Python'],
    [/\bjava\b/i, 'Java'],
    [/\brust\b/i, 'Rust'],
    [/\bgo\b|\bgolang\b/i, 'Go'],
    [/\bcss\b/i, 'CSS'],
    [/\bhtml\b/i, 'HTML'],
    [/\balgorithm\b|\bleetcode\b/i, 'Algorithms'],
    [/\bdata structure\b/i, 'Data Structures'],
  ]

  for (const [pattern, topic] of topicMap) {
    if (pattern.test(lower)) return topic
  }

  return 'JavaScript' // sensible default for tech tweets
}

function extractSimpleTags(text: string): string[] {
  const techKeywords = [
    'async', 'await', 'promise', 'closure', 'event loop', 'hooks',
    'state', 'props', 'api', 'rest', 'json', 'http', 'cache',
    'performance', 'security', 'testing', 'debugging', 'deployment',
    'database', 'auth', 'jwt', 'oauth', 'typescript', 'javascript',
  ]
  const lower = text.toLowerCase()
  return techKeywords.filter((k) => lower.includes(k)).slice(0, 5)
}
