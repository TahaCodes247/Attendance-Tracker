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
    ? `11. SECTION FILTER (user's section is "${section}"):
    - EXCLUDE any class, lab, or tutorial explicitly labeled for a DIFFERENT section (e.g., "Section - B", "Sec. B", "SEC B" if the user is in Section A).
    - KEEP shared lectures that have NO section label, AND classes matching "${section}" (including combined labels like "Section A & B" or "Sec A/B").
    - Strip the section label (like "Sec. A", "Section - A", "SEC A") from subject_name.
    - Set section_tag to the clean short label (e.g. "A", "B"), or null if shared / no section tag.`
    : `11. SECTION LABELS:
    - If a class/lab/tutorial has a section label (e.g. "Section - A", "Sec. B", "SEC A"), extract it cleanly into section_tag (e.g. "A", "B") and strip the section label from subject_name.
    - If a class has no section label or applies to all sections, set section_tag to null.`

  const electiveRule = electives
    ? `12. ELECTIVE OPTIONS (user's selected elective(s): "${electives}"):
    - When a cell lists multiple "Any One" elective options (e.g. "NCC, NSS, CA, PT & Games, Entrepreneurship"), include ONLY the option(s) matching "${electives}".
    - Map the exact course code / full title from the bottom legend table if one is present on the timetable.
    - Mark matched elective slot(s) with is_elective: true.`
    : `12. ELECTIVE OPTIONS (user did not specify electives):
    - When a cell lists multiple "Any One" elective options (e.g. "NCC, NSS, CA, PT & Games, Entrepreneurship"), emit EACH option as a separate slot object in the array with the same day_of_week, start_time, and end_time.
    - Map each option's course code / full title from the bottom legend table if visible.
    - Mark every emitted option with is_elective: true so the student can keep theirs and delete the others.`

  return `You are a college timetable parser.
Extract every recurring weekly class slot visible in the uploaded timetable image.

Rules:
1. Return ONLY a valid JSON object in this exact shape:
   {
     "slots": [
       {
         "day_of_week": 1,
         "start_time": "09:00",
         "end_time": "10:00",
         "subject_name": "Data Structures",
         "short_code": "DSA",
         "subject_type": "theory",
         "room": "Room 204",
         "weight": 1,
         "section_tag": null,
         "is_elective": false
       }
     ]
   }
2. day_of_week must be an ISO integer: 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday, 7=Sunday.
3. start_time and end_time must be 24-hour "HH:MM" strings (e.g., "09:00", "14:30"). Always ensure end_time > start_time.
4. subject_name: full readable subject name if visible; otherwise a clean expanded title. Use any legend table at the bottom/side of the sheet to expand abbreviations cleanly.
5. short_code: concise uppercase abbreviation (e.g., "CS201", "DBMS", "PHY-L"). Use distinct codes for theory vs. practical lab when possible.
6. subject_type: "practical" if labeled Lab, Practical, Workshop, Studio, or clearly a multi-hour laboratory block (>= 2 hours); otherwise "theory".
7. room: room/lab number or name if visible, otherwise null.
8. weight: integer, default to 1 (session-based attendance by default).
9. Ignore breaks, lunch, free periods, and blank cells.
10. If a multi-hour lab spans consecutive time slots for the same subject/room, return it as a single slot spanning the full start_time to end_time.
${sectionRule}
${electiveRule}`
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
  section_tag?: unknown
  is_elective?: unknown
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
      section_tag: normalizeSectionTag(item.section_tag),
      is_elective: Boolean(item.is_elective),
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

  const response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.1,
      response_format: { type: 'json_object' },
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
    }),
  })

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
