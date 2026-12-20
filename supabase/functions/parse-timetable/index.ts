// Supabase Edge Function: parse-timetable (Groq Vision API)
// Deploy: supabase functions deploy parse-timetable
// Secret: supabase secrets set GROQ_API_KEY=your_groq_api_key
//
// Authenticates the caller, downloads their uploaded timetable image from the
// private `timetables` bucket, calls Groq's OpenAI-compatible Vision API
// (`meta-llama/llama-4-scout-17b-16e-instruct`), normalizes the extracted slots,
// and stores them in `timetable_imports.raw_ai_json` with status `needs_review`.

import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
])

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_MODEL =
  Deno.env.get('GROQ_MODEL')?.trim() || 'meta-llama/llama-4-scout-17b-16e-instruct'

function buildExtractionPrompt(section: string, electives: string): string {
  const sectionRule = section
    ? `SECTION FILTER (user's section: "${section}"):
- EXCLUDE any class/lab/tutorial explicitly labeled for a DIFFERENT section (e.g., "Sec. B", "Section - B", "SEC B" when user is Section A).
- KEEP shared lectures (no section tag) AND classes matching "${section}" (including "Section A & B" / "Sec A/B").
- Strip the section label from "n" and set "sec" to the short tag (e.g. "A", "B") or null if shared.`
    : `SECTION LABELS:
- Strip section labels (e.g. "Sec. A", "Section - B") from "n" and set "sec" to the short tag (e.g. "A", "B") or null if shared.`

  const electiveRule = electives
    ? `ELECTIVES (user chose: "${electives}"):
- In multi-option "Any One" cells, output ONLY matching elective(s), mapping title/code from the legend table if shown, and set "el":true.`
    : `ELECTIVES (not specified):
- In multi-option "Any One" cells, emit each option as a separate item with "el":true so the student can keep theirs and delete the rest.`

  return `Extract EVERY recurring class slot from this college timetable image.

CRITICAL GRID SCANNING RULE:
Scan EVERY weekday row in the grid from top to bottom: Monday, Tuesday, Wednesday, Thursday, and Friday (and Saturday/Sunday if present). Do NOT stop after Wednesday.
Thursday and Friday often contain stacked two-line cells (e.g., "Chemistry (T)/ Sec. A/ 208" on top and "BE (T)/ Sec B/ 235" below, or "Engineering Graphics / SEC B /203" above "Chemistry Lab. / Section A"). Read BOTH lines of every cell and apply the section filter ("Sec. A" vs "Sec. B") to each line independently.

COMPACT JSON OUTPUT FORMAT (no markdown, no explanations):
{"slots":[{"d":1,"s":"09:00","e":"10:00","n":"Data Structures","c":"DSA","t":"T","r":"204","w":1,"sec":null,"el":false}]}
Keys:
- d: ISO day 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat, 7=Sun
- s, e: 24h "HH:MM" start/end (e > s; merge consecutive blocks of the same lab into one slot)
- n: clean subject name (use legend table if visible)
- c: uppercase short code (distinct for theory vs lab, e.g. "DBMS", "DBMS-L")
- t: "P" for Lab/Practical/Workshop/Studio/2+ hr lab block, otherwise "T"
- r: room/lab string or null
- w: integer weight (default 1)
- sec: section tag ("A", "B") or null
- el: boolean (true for elective options)
Ignore breaks, lunch, free periods, and empty cells.

${sectionRule}
${electiveRule}`
}

interface RawExtractedSlot {
  // Canonical keys (legacy/fallback)
  day_of_week?: unknown
  start_time?: unknown
  end_time?: unknown
  subject_name?: unknown
  short_code?: unknown
  subject_type?: unknown
  room?: unknown
  weight?: unknown
  section_tag?: unknown
  is_elective?: unknown
  // Compact keys (token-saving format)
  d?: unknown
  s?: unknown
  e?: unknown
  n?: unknown
  c?: unknown
  t?: unknown
  r?: unknown
  w?: unknown
  sec?: unknown
  el?: unknown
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
  section_tag: string | null
  is_elective: boolean
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

/** Chunked base64 encoder so large images never overflow the call stack. */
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

function normalizeSectionTag(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value
    .trim()
    .replace(/^(section|sec\.?)\s*[-:]?\s*/i, '')
    .trim()
    .toUpperCase()
  return cleaned.length > 0 ? cleaned.slice(0, 12) : null
}

function normalizeSlots(raw: unknown): NormalizedSlot[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { slots?: unknown }).slots)
      ? (raw as { slots: unknown[] }).slots
      : []

  const cleaned: NormalizedSlot[] = []

  for (const item of list as RawExtractedSlot[]) {
    const rawDay = item.d ?? item.day_of_week
    const rawStart = item.s ?? item.start_time
    const rawEnd = item.e ?? item.end_time
    const rawName = item.n ?? item.subject_name
    const rawCode = item.c ?? item.short_code
    const rawType = item.t ?? item.subject_type
    const rawRoom = item.r ?? item.room
    const rawWeight = item.w ?? item.weight
    const rawSec = item.sec ?? item.section_tag
    const rawElective = item.el ?? item.is_elective

    const day = Number(rawDay)
    const start = normalizeTime(rawStart)
    const end = normalizeTime(rawEnd)
    const name = typeof rawName === 'string' ? rawName.trim() : ''
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : ''

    if (!Number.isInteger(day) || day < 1 || day > 7) continue
    if (!start || !end || end <= start) continue
    if (!name && !code) continue

    const normalizedTypeStr = typeof rawType === 'string' ? rawType.trim().toLowerCase() : ''
    const subjectType =
      normalizedTypeStr === 'p' || normalizedTypeStr === 'practical' ? 'practical' : 'theory'
    const weightNum = Number(rawWeight)
    const weight = Number.isInteger(weightNum) && weightNum >= 1 ? Math.trunc(weightNum) : 1
    const room =
      typeof rawRoom === 'string' && rawRoom.trim().length > 0 ? rawRoom.trim() : null

    cleaned.push({
      day_of_week: day,
      start_time: start,
      end_time: end,
      subject_name: name || code,
      short_code: (code || name.slice(0, 8)).toUpperCase(),
      subject_type: subjectType,
      room,
      weight,
      section_tag: normalizeSectionTag(rawSec),
      is_elective: Boolean(rawElective),
    })
  }

  return cleaned.sort(
    (a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time),
  )
}

async function callGroqVision(
  apiKey: string,
  base64Data: string,
  mimeType: string,
  section: string,
  electives: string,
): Promise<NormalizedSlot[]> {
  const prompt = buildExtractionPrompt(section, electives)

  const baseBody = {
    model: GROQ_MODEL,
    temperature: 0.1,
    max_completion_tokens: 4096,
    response_format: { type: 'json_object' as const },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          {
            type: 'image_url',
            image_url: {
              url: `data:${mimeType};base64,${base64Data}`,
            },
          },
        ],
      },
    ],
  }

  // Try disabling verbose thinking tokens first (saves output budget on reasoning models like Qwen3.8).
  // If a model does not accept `reasoning_effort`, retry once cleanly without it.
  let response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({ ...baseBody, reasoning_effort: 'none' }),
  })

  if (response.status === 400) {
    const errPreview = await response.clone().text()
    if (/reasoning_effort/i.test(errPreview)) {
      response = await fetch(GROQ_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify(baseBody),
      })
    }
  }

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`Groq API returned ${response.status}: ${errText.slice(0, 300)}`)
  }

  const payload = await response.json()
  const rawText: string | undefined = payload?.choices?.[0]?.message?.content

  if (!rawText) {
    throw new Error('Groq Vision returned an empty response.')
  }

  const parsed = JSON.parse(rawText)
  return normalizeSlots(parsed)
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
  const groqApiKey = Deno.env.get('GROQ_API_KEY')
  const authHeader = req.headers.get('Authorization')

  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse({ error: 'Supabase environment variables are missing.' }, 500)
  }
  if (!groqApiKey) {
    return jsonResponse(
      { error: 'GROQ_API_KEY secret is not set on this Supabase project.' },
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

  let body: {
    import_id?: string
    file_path?: string
    mime_type?: string
    section?: string
    electives?: string
  }
  try {
    body = await req.json()
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400)
  }

  const {
    import_id: importId,
    file_path: filePath,
    mime_type: mimeType,
    section: rawSection,
    electives: rawElectives,
  } = body
  const section = typeof rawSection === 'string' ? rawSection.trim() : ''
  const electives = typeof rawElectives === 'string' ? rawElectives.trim() : ''

  if (!importId || !filePath || !mimeType) {
    return jsonResponse({ error: 'import_id, file_path, and mime_type are required.' }, 400)
  }

  if (mimeType === 'application/pdf') {
    const pdfMessage =
      'Groq Vision accepts image files only. Please upload a clear PNG, JPG, or WEBP screenshot of your timetable instead of a PDF.'
    await supabase
      .from('timetable_imports')
      .update({ status: 'failed', error_message: pdfMessage })
      .eq('id', importId)
      .eq('user_id', user.id)
    return jsonResponse({ error: pdfMessage }, 400)
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return jsonResponse(
      { error: 'Unsupported file type. Please upload a PNG, JPG, or WEBP image.' },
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
    const slots = await callGroqVision(groqApiKey, base64Data, mimeType, section, electives)

    if (slots.length === 0) {
      throw new Error(
        'No readable class slots were detected. Try a clearer image, or add rows manually.',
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
