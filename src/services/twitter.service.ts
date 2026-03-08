import axios from 'axios'
import { config } from '../config'
import { logger } from '../utils/logger'

export interface Tweet {
  id: string
  text: string
  authorId: string
  authorName: string
  authorUsername: string
  createdAt: string
  likeCount: number
  replyCount: number
  retweetCount: number
}

export interface TweetThread {
  tweet: Tweet
  topReplies: Tweet[]
}

const TWITTER_API_BASE = 'https://api.twitter.com/2'

const twitterAxios = axios.create({
  baseURL: TWITTER_API_BASE,
  headers: {
    Authorization: `Bearer ${config.twitterBearerToken}`,
  },
})

/**
 * Extract tweet ID from various Twitter/X URL formats:
 * - https://twitter.com/user/status/123456789
 * - https://x.com/user/status/123456789
 * - https://twitter.com/i/web/status/123456789
 */
export function extractTweetId(url: string): string | null {
  const patterns = [
    /(?:twitter\.com|x\.com)\/\w+\/status\/(\d+)/,
    /(?:twitter\.com|x\.com)\/i\/web\/status\/(\d+)/,
  ]
  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match) return match[1]
  }
  return null
}

const TWEET_FIELDS = 'text,author_id,created_at,public_metrics'
const USER_FIELDS = 'name,username,profile_image_url'
const EXPANSIONS = 'author_id'

/**
 * Fetch a single tweet by ID with author info
 */
async function fetchTweet(tweetId: string): Promise<Tweet> {
  logger.debug(`Fetching tweet: ${tweetId}`)

  const response = await twitterAxios.get(`/tweets/${tweetId}`, {
    params: {
      'tweet.fields': TWEET_FIELDS,
      'user.fields': USER_FIELDS,
      expansions: EXPANSIONS,
    },
  })

  const data = response.data.data
  const users: any[] = response.data.includes?.users || []
  const author = users.find((u: any) => u.id === data.author_id)

  return {
    id: data.id,
    text: data.text,
    authorId: data.author_id,
    authorName: author?.name || 'Unknown',
    authorUsername: author?.username || 'unknown',
    createdAt: data.created_at,
    likeCount: data.public_metrics?.like_count || 0,
    replyCount: data.public_metrics?.reply_count || 0,
    retweetCount: data.public_metrics?.retweet_count || 0,
  }
}

/**
 * Fetch replies to a tweet, sorted by likes descending
 * Returns top N replies (default 5)
 */
async function fetchTopReplies(tweetId: string, authorUsername: string, topN = 5): Promise<Tweet[]> {
  logger.debug(`Fetching replies for tweet: ${tweetId}`)

  try {
    // Search for replies to this specific tweet
    const query = `conversation_id:${tweetId} is:reply -is:retweet`

    const response = await twitterAxios.get('/tweets/search/recent', {
      params: {
        query,
        max_results: 100, // fetch max to sort by likes
        'tweet.fields': TWEET_FIELDS,
        'user.fields': USER_FIELDS,
        expansions: EXPANSIONS,
        sort_order: 'relevancy',
      },
    })

    const tweets: any[] = response.data.data || []
    const users: any[] = response.data.includes?.users || []

    const userMap = new Map(users.map((u: any) => [u.id, u]))

    const replies: Tweet[] = tweets.map((t: any) => {
      const author = userMap.get(t.author_id)
      return {
        id: t.id,
        text: t.text,
        authorId: t.author_id,
        authorName: author?.name || 'Unknown',
        authorUsername: author?.username || 'unknown',
        createdAt: t.created_at,
        likeCount: t.public_metrics?.like_count || 0,
        replyCount: t.public_metrics?.reply_count || 0,
        retweetCount: t.public_metrics?.retweet_count || 0,
      }
    })

    // Sort by likes descending, take top N
    return replies
      .sort((a, b) => b.likeCount - a.likeCount)
      .slice(0, topN)
  } catch (err: any) {
    // Replies search might fail with free tier — return empty gracefully
    logger.warn(`Could not fetch replies: ${err.message}`)
    return []
  }
}

/**
 * Main entry: fetch tweet + top liked replies from a URL
 */
export async function fetchTweetThread(tweetUrl: string): Promise<TweetThread> {
  const tweetId = extractTweetId(tweetUrl)
  if (!tweetId) {
    throw new Error(`Could not extract tweet ID from URL: ${tweetUrl}`)
  }

  const [tweet, topReplies] = await Promise.all([
    fetchTweet(tweetId),
    fetchTopReplies(tweetId, ''),
  ])

  logger.info(`Fetched tweet ${tweetId} with ${topReplies.length} top replies`)

  return { tweet, topReplies }
}
