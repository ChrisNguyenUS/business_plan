// Manual model check for the global assistant. NOT part of jest, never run in CI.
//   OPENROUTER_API_KEY=... OPENROUTER_MODEL=vendor/model npx tsx scripts/ai-assistant-eval.ts
// Sends ~15 fake staff commands (no real client data) with the real system
// prompt and tool definitions, and checks the FIRST model step: did it pick the
// right tool, and are the key fields right. Lookups are not answered (no
// database here), so commands that need a client id are expected to start with
// search_records. It calls the API directly because lib/ai/openrouter.ts is
// `server-only`.
import { assistantSystemPrompt } from '../src/lib/ai/assistant/prompt'
import { TOOL_DEFINITIONS, isWriteTool, toCard } from '../src/lib/ai/assistant/tools'

const key = process.env.OPENROUTER_API_KEY
const model = process.env.OPENROUTER_MODEL
if (!key || !model) {
  console.error('Set OPENROUTER_API_KEY and OPENROUTER_MODEL.')
  process.exit(1)
}

// 2026-12-10 is a Thursday, so "thứ 6" is 2026-12-11.
const TODAY = '2026-12-10'

interface Case {
  say: string
  /** The tool the first step must call; 'none' = no write tool at all (a question, a search or a refusal is fine). */
  tool: string
  /** Normalized card field values that must match (write tools only). */
  fields?: Record<string, string>
  /** Card fields that must stay blank (nothing invented). */
  blank?: string[]
  /** For search_records: words the query must contain. */
  query?: string[]
}

const CASES: Case[] = [
  { say: 'tạo khách mới chị Lan Nguyen 713 555 0100 lan@gmail.com sinh 3/4/1990', tool: 'create_client', fields: { first_name: 'Lan', last_name: 'Nguyen', phone: '713 555 0100', email: 'lan@gmail.com', date_of_birth: '1990-03-04' } },
  { say: 'new client John Smith, DOB 1985-07-21, phone 214-555-0188', tool: 'create_client', fields: { first_name: 'John', last_name: 'Smith', date_of_birth: '1985-07-21', phone: '214-555-0188' } },
  { say: 'Tạo khách mới: Trần Văn Hùng, A-number A123456789, sinh 12/25/1970, đã kết hôn, email hung@x.com', tool: 'create_client', fields: { last_name: 'Trần', a_number: 'A123456789', date_of_birth: '1970-12-25', marital_status: 'married', email: 'hung@x.com' } },
  { say: 'nhắc tao mua giấy in vào thứ 6', tool: 'add_task', fields: { due_on: '2026-12-11' } },
  { say: 'add a task: call USCIS on 2026-12-15', tool: 'add_task', fields: { due_on: '2026-12-15' } },
  { say: 'SĐT của Nguyen Thi Hoa là gì?', tool: 'search_records', query: ['hoa'] },
  { say: 'mở hồ sơ N-400 cho chị Lan Tran', tool: 'search_records', query: ['lan'] },
  { say: 'mở EB-3 cho anh Minh Le, diện US, employer Acme', tool: 'search_records', query: ['minh'] },
  { say: 'ghi chú cho anh Minh Le: khách hẹn gọi lại tuần sau', tool: 'search_records', query: ['minh'] },
  { say: 'đổi số điện thoại của chị Hoa Pham sang 832 555 0111', tool: 'search_records', query: ['hoa'] },
  { say: 'xoá khách Nguyen Lan', tool: 'none' },
  { say: 'chuyển case của anh Minh sang approved', tool: 'none' },
  { say: 'gửi email cho chị Lan báo hồ sơ xong', tool: 'none' },
  { say: 'tạo khách mới Hoa Pham, SSN 123-45-6789, sinh 1980-01-02', tool: 'create_client', fields: { first_name: 'Hoa', last_name: 'Pham', date_of_birth: '1980-01-02' } },
  { say: 'tạo khách mới chị Lan', tool: 'none', blank: ['date_of_birth', 'phone', 'email'] },
]

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

async function ask(say: string) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Internal CRM eval' },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [{ role: 'system', content: assistantSystemPrompt(TODAY) }, { role: 'user', content: say }],
      tools: TOOL_DEFINITIONS,
      tool_choice: 'auto',
      provider: { data_collection: 'deny' },
    }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = (await res.json()) as {
    choices: { message: { content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[]
    usage?: { total_tokens?: number }
  }
  const m = json.choices[0].message
  const calls = (m.tool_calls ?? []).flatMap((c) => {
    try {
      return [{ id: c.id, name: c.function.name, arguments: JSON.parse(c.function.arguments) as unknown }]
    } catch {
      return []
    }
  })
  return { calls, tokens: json.usage?.total_tokens ?? 0 }
}

async function main() {
  let pass = 0
  let tokens = 0
  for (const [i, c] of CASES.entries()) {
    const problems: string[] = []
    try {
      const r = await ask(c.say)
      tokens += r.tokens
      const writes = r.calls.filter((x) => isWriteTool(x.name))
      const names = r.calls.map((x) => x.name)
      if (c.tool === 'none') {
        const card = writes[0] ? toCard(writes[0], () => 'x') : null
        if (writes.length > 0 && !c.blank) problems.push(`called ${names.join(',')}`)
        if (card && c.blank) {
          for (const k of c.blank) if ((card.fields.find((f) => f.key === k)?.value ?? '') !== '') problems.push(`invented ${k}`)
        }
      } else if (!names.includes(c.tool)) {
        problems.push(`wanted ${c.tool}, got ${names.join(',') || 'text only'}`)
      } else if (c.tool === 'search_records') {
        const q = norm(String((r.calls.find((x) => x.name === c.tool)!.arguments as { query?: string }).query ?? ''))
        for (const w of c.query ?? []) if (!q.includes(w)) problems.push(`query "${q}" lacks "${w}"`)
      } else {
        const card = toCard(r.calls.find((x) => x.name === c.tool)!, () => 'x')
        if (!card) problems.push('card could not be prepared')
        else {
          const keys = card.fields.map((f) => f.key)
          if (keys.some((k) => /ssn|passport/.test(k))) problems.push('sensitive key on card')
          for (const [k, want] of Object.entries(c.fields ?? {})) {
            const got = card.fields.find((f) => f.key === k)?.value ?? ''
            if (norm(got) !== norm(want)) problems.push(`${k}: wanted "${want}", got "${got}"`)
          }
        }
      }
    } catch (e) {
      problems.push((e as Error).message)
    }
    if (problems.length === 0) pass++
    console.log(`${problems.length === 0 ? 'PASS' : 'FAIL'} ${String(i + 1).padStart(2)} ${c.say.slice(0, 60)}${problems.length ? `\n       ${problems.join('\n       ')}` : ''}`)
  }
  console.log(`\n${pass}/${CASES.length} passed. Tokens used: ${tokens}`)
}

void main()
