// Supabase Edge Function: parse-timetable
// Deploy: supabase functions deploy parse-timetable
// Secret: supabase secrets set GEMINI_API_KEY=your_gemini_api_key
//
// Authenticates the caller, downloads their uploaded timetable PDF/image from
// the private `timetables` bucket, calls Gemini Vision with a strict JSON schema,
// saves normalized draft slots to `timetable_imports.raw_ai_json`, and marks the
// import `needs_review` (never writing directly to the live timetable).

import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
])

const GEMINI_MODELS = [
  Deno.env.get('GEMINI_MODEL')?.trim() || 'gemini-3.8-flash',
  'gemini-3.6-flash',
]

const EXTRACTION_PROMPT = `You are a college timetable parser.
Extract every recurring weekly class slot visible in the uploaded timetable (PDF or image).

Rules:
1. day_of_week must be an ISO integer: 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday, 7=Sunday.
2. start_time and end_time must be 24-hour "HH:MM" strings (e.g., "09:00", "14:30"). Always ensure end_time > start_time.
3. subject_name: full readable subject name if visible; otherwise a clean expanded title.
4. short_code: concise uppercase abbreviation (e.g., "CS201", "DBMS", "PHY-L"). Use distinct codes for theory vs. practical lab when possible.
5. subject_type: "practical" if labeled Lab, Practical, Workshop, Studio, or clearly a multi-hour laboratory block (>= 2 hours); otherwise "theory".
6. room: room/lab number or name if visible, otherwise null.
7. weight: default to 1 (session-based attendance by default).
8. Ignore breaks, lunch, free periods, and blank cells.
9. If a multi-hour lab spans consecutive time slots for the same subject/room, return it as a single slot spanning the full start_time to end_time.
10. Return ONLY valid JSON matching the schema.`

const RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      day_of_week: { type: 'INTEGER' },
      start_time: { type: 'STRING' },
      end_time: { type: 'STRING' },
      subject_name: { type: 'STRING' },
      short_code: { type: 'STRING' },
      subject_type: { type: 'STRING', enum: ['theory', 'practical'] },
      room: { type: 'STRING', nullable: true },
      weight: { type: 'INTEGER' },
    },
    required: [
      'day_of_week',
      'start_time',
      'end_time',
      'subject_name',
      'short_code',
      'subject_type',
      'weight',
    ],
  },
}

interface RawExtractedSlot {
  day_of_week?: unknown
  start_time?: unknown
  end_time?: unknown
  subject_name?: unknown
  short_code?: unknown
  subject_type?: unknown
  room?: unknown
  weight?: unknown
}

interface NormalizedSlot {
  day_of_week: number
  start_time: string
  end_time: string
  subject_name: string
  short_code: string
  subject_type: 'theory' | 'practical'
  room: string | null
  weight: number
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

/** Chunked base64 encoder so large PDFs/images never overflow the call stack. */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 8192
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!match) return null
  const hh = Number.parseInt(match[1], 10)
  const mm = Number.parseInt(match[2], 10)
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

function normalizeSlots(raw: unknown): NormalizedSlot[] {
  if (!Array.isArray(raw)) return []
  const cleaned: NormalizedSlot[] = []

  for (const item of raw as RawExtractedSlot[]) {
    const day = Number(item.day_of_week)
    const start = normalizeTime(item.start_time)
    const end = normalizeTime(item.end_time)
    const name = typeof item.subject_name === 'string' ? item.subject_name.trim() : ''
    const code = typeof item.short_code === 'string' ? item.short_code.trim().toUpperCase() : ''

    if (!Number.isInteger(day) || day < 1 || day > 7) continue
    if (!start || !end || end <= start) continue
    if (!name && !code) continue

    const subjectType = item.subject_type === 'practical' ? 'practical' : 'theory'
    const weight = Number.isInteger(Number(item.weight)) && Number(item.weight) >= 1
      ? Math.trunc(Number(item.weight))
      : 1
    const room =
      typeof item.room === 'string' && item.room.trim().length > 0 ? item.room.trim() : null

    cleaned.push({
      day_of_week: day,
      start_time: start,
      end_time: end,
      subject_name: name || code,
      short_code: (code || name.slice(0, 8)).toUpperCase(),
      subject_type: subjectType,
      room,
      weight,
    })
  }

  return cleaned.sort(
    (a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time),
  )
}

function buildGeminiEndpoint(model: string, apiKey: string): string {
  const trimmedKey = apiKey.trim()

  // Vertex AI Express API keys start with `AQ.` and require aiplatform.googleapis.com.
  if (trimmedKey.startsWith('AQ.')) {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent`
  }

  // Standard Gemini Developer API keys (e.g. `AIza...`) use generativelanguage.googleapis.com.
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
}

async function callGeminiWithFallback(
  apiKey: string,
  base64Data: string,
  mimeType: string,
): Promise<NormalizedSlot[]> {
  let lastError = 'Gemini API request failed.'
  const trimmedKey = apiKey.trim()

  for (const model of [...new Set(GEMINI_MODELS)]) {
    const url = buildGeminiEndpoint(model, trimmedKey)

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: EXTRACTION_PROMPT },
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      lastError = `Model ${model} returned ${response.status}: ${errText.slice(0, 300)}`
      // Retry fallback model on not-found, rate-limit, or transient server errors.
      if (response.status === 404 || response.status === 429 || response.status >= 500) {
        continue
      }
      throw new Error(lastError)
    }

    const payload = await response.json()
    const rawText: string | undefined =
      payload?.candidates?.[0]?.content?.parts?.[0]?.text

    if (!rawText) {
      lastError = `Model ${model} returned an empty response.`
      continue
    }

    const parsed = JSON.parse(rawText)
    return normalizeSlots(parsed)
  }

  throw new Error(lastError)
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY')
  const authHeader = req.headers.get('Authorization')

  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse({ error: 'Supabase environment variables are missing.' }, 500)
  }
  if (!geminiApiKey) {
    return jsonResponse(
      { error: 'GEMINI_API_KEY secret is not set on this Supabase project.' },
      500,
    )
  }
  if (!authHeader) {
    return jsonResponse({ error: 'Missing Authorization header.' }, 401)
  }

  // User-scoped client enforces Storage and Table RLS automatically.
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  })

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return jsonResponse({ error: 'Unauthorized. Please sign in again.' }, 401)
  }

  let body: { import_id?: string; file_path?: string; mime_type?: string }
  try {
    body = await req.json()
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400)
  }

  const { import_id: importId, file_path: filePath, mime_type: mimeType } = body

  if (!importId || !filePath || !mimeType) {
    return jsonResponse({ error: 'import_id, file_path, and mime_type are required.' }, 400)
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return jsonResponse(
      { error: 'Unsupported file type. Upload a PDF, PNG, JPG, or WEBP file.' },
      400,
    )
  }
  if (!filePath.startsWith(`${user.id}/`)) {
    return jsonResponse({ error: 'Access denied to this timetable file path.' }, 403)
  }

  try {
    const { data: blob, error: downloadError } = await supabase.storage
      .from('timetables')
      .download(filePath)

    if (downloadError || !blob) {
      throw new Error(downloadError?.message || 'Could not download uploaded timetable file.')
    }

    const base64Data = arrayBufferToBase64(await blob.arrayBuffer())
    const slots = await callGeminiWithFallback(geminiApiKey, base64Data, mimeType)

    if (slots.length === 0) {
      throw new Error(
        'No readable class slots were detected. Try a clearer image or PDF, or add rows manually.',
      )
    }

    const { error: updateError } = await supabase
      .from('timetable_imports')
      .update({
        status: 'needs_review',
        raw_ai_json: slots,
        error_message: null,
      })
      .eq('id', importId)
      .eq('user_id', user.id)

    if (updateError) {
      throw new Error(updateError.message)
    }

    return jsonResponse({ import_id: importId, status: 'needs_review', slots })
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected error while extracting timetable.'

    await supabase
      .from('timetable_imports')
      .update({
        status: 'failed',
        error_message: message,
      })
      .eq('id', importId)
      .eq('user_id', user.id)

    return jsonResponse({ error: message }, 500)
  }
})
