import { google, sheets_v4 } from 'googleapis'
import { v4 as uuidv4 } from 'uuid'
import { config } from '../config'
import { logger } from '../utils/logger'
import fs from 'fs'

export interface SheetQuestion {
  id: string
  topic: string
  question: string
  answer: string
  difficulty: string
  tags: string[]
  createdAt: string
  updatedAt: string
  sourceUrl?: string
}

const SHEET_NAME = 'Questions'
const HEADERS = ['ID', 'Topic', 'Question', 'Answer', 'Difficulty', 'Tags', 'CreatedAt', 'UpdatedAt', 'SourceURL']

function getAuth() {
  let credentials: any

  if (config.googleServiceAccountJson) {
    credentials = JSON.parse(config.googleServiceAccountJson)
  } else if (config.googleServiceAccountPath && fs.existsSync(config.googleServiceAccountPath)) {
    credentials = JSON.parse(fs.readFileSync(config.googleServiceAccountPath, 'utf-8'))
  } else {
    throw new Error(
      'Google service account not configured. Set GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_SERVICE_ACCOUNT_PATH'
    )
  }

  return new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  })
}

async function getSheetsClient(): Promise<sheets_v4.Sheets> {
  const auth = getAuth()
  return google.sheets({ version: 'v4', auth })
}

async function ensureSheet(sheets: sheets_v4.Sheets) {
  const spreadsheet = await sheets.spreadsheets.get({
    spreadsheetId: config.googleSpreadsheetId,
  })

  const exists = spreadsheet.data.sheets?.some((s) => s.properties?.title === SHEET_NAME)

  if (!exists) {
    logger.info(`Creating sheet: ${SHEET_NAME}`)
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: config.googleSpreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: SHEET_NAME } } }],
      },
    })
    await sheets.spreadsheets.values.update({
      spreadsheetId: config.googleSpreadsheetId,
      range: `${SHEET_NAME}!A1:I1`,
      valueInputOption: 'RAW',
      requestBody: { values: [HEADERS] },
    })
  }
}

function rowToQuestion(row: string[]): SheetQuestion {
  return {
    id: row[0] || '',
    topic: row[1] || '',
    question: row[2] || '',
    answer: row[3] || '',
    difficulty: row[4] || 'Beginner',
    tags: row[5] ? row[5].split(',').map((t) => t.trim()).filter(Boolean) : [],
    createdAt: row[6] || '',
    updatedAt: row[7] || '',
    sourceUrl: row[8] || undefined,
  }
}

export async function getAllQuestions(): Promise<SheetQuestion[]> {
  const sheets = await getSheetsClient()
  await ensureSheet(sheets)

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.googleSpreadsheetId,
    range: `${SHEET_NAME}!A2:I`,
  })

  return (res.data.values || []).filter((r) => r[0]).map(rowToQuestion)
}

export async function appendQuestion(q: Omit<SheetQuestion, 'id' | 'createdAt' | 'updatedAt'>): Promise<SheetQuestion> {
  const sheets = await getSheetsClient()
  await ensureSheet(sheets)

  const id = `q_${uuidv4().replace(/-/g, '').slice(0, 12)}`
  const now = new Date().toISOString()

  const row = [
    id,
    q.topic,
    q.question,
    q.answer,
    q.difficulty,
    q.tags.join(', '),
    now,
    now,
    q.sourceUrl || '',
  ]

  await sheets.spreadsheets.values.append({
    spreadsheetId: config.googleSpreadsheetId,
    range: `${SHEET_NAME}!A:I`,
    valueInputOption: 'RAW',
    requestBody: { values: [row] },
  })

  logger.info(`Appended question: ${id} — ${q.topic}`)
  return { ...q, id, createdAt: now, updatedAt: now }
}

export async function updateQuestion(q: SheetQuestion): Promise<SheetQuestion> {
  const sheets = await getSheetsClient()

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.googleSpreadsheetId,
    range: `${SHEET_NAME}!A2:I`,
  })

  const rows = res.data.values || []
  const rowIdx = rows.findIndex((r) => r[0] === q.id)
  if (rowIdx === -1) throw new Error(`Question ${q.id} not found`)

  const sheetRow = rowIdx + 2
  const now = new Date().toISOString()
  const updatedRow = [
    q.id, q.topic, q.question, q.answer, q.difficulty,
    q.tags.join(', '), rows[rowIdx][6] || now, now, q.sourceUrl || '',
  ]

  await sheets.spreadsheets.values.update({
    spreadsheetId: config.googleSpreadsheetId,
    range: `${SHEET_NAME}!A${sheetRow}:I${sheetRow}`,
    valueInputOption: 'RAW',
    requestBody: { values: [updatedRow] },
  })

  return { ...q, updatedAt: now }
}

export async function deleteQuestion(id: string): Promise<void> {
  const sheets = await getSheetsClient()

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.googleSpreadsheetId,
    range: `${SHEET_NAME}!A2:I`,
  })

  const rows = res.data.values || []
  const rowIdx = rows.findIndex((r) => r[0] === id)
  if (rowIdx === -1) throw new Error(`Question ${id} not found`)

  const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: config.googleSpreadsheetId })
  const sheet = spreadsheet.data.sheets?.find((s) => s.properties?.title === SHEET_NAME)
  const sheetId = sheet?.properties?.sheetId

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: config.googleSpreadsheetId,
    requestBody: {
      requests: [{
        deleteDimension: {
          range: { sheetId, dimension: 'ROWS', startIndex: rowIdx + 1, endIndex: rowIdx + 2 },
        },
      }],
    },
  })

  logger.info(`Deleted question: ${id}`)
}
