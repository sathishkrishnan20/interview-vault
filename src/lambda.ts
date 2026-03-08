/**
 * AWS Lambda entry point
 *
 * serverless-http bridges API Gateway events ↔ Express request/response.
 * The Express app is created once per cold start and reused across warm
 * invocations (connection pooling, cached config, etc.).
 */
import serverless from 'serverless-http'
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda'
import { createApp } from './index'
import { logger } from './utils/logger'

// Create the Express app once at module load time (cold start).
// Subsequent warm invocations reuse this instance.
const app = createApp()
const handler = serverless(app, {
  // Tell serverless-http about binary content types so it base64-encodes them
  binary: ['image/*', 'application/octet-stream', 'application/pdf'],
})

export const api = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  // Prevent Lambda from waiting for the event loop to drain (important for
  // async operations like Mongoose/pg connections that linger)
  context.callbackWaitsForEmptyEventLoop = false

  logger.debug('Lambda invoked', {
    path: event.path,
    method: event.httpMethod,
    stage: event.requestContext?.stage,
  })

  return handler(event, context) as Promise<APIGatewayProxyResult>
}
