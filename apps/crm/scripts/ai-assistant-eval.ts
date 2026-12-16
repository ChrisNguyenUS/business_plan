// Manual model check for the CRM assistant. NOT part of jest, never run in CI.
//   OPENROUTER_API_KEY=... OPENROUTER_MODEL=vendor/model npx tsx scripts/ai-assistant-eval.ts   (run from apps/crm so the @/ alias resolves)
// Sends 15 fake Vietnamese staff messages (no real data) with the real system prompt and tool
// definitions, and checks the FIRST model step: did it pick the right tool, and are the key
// arguments right. Lookups are not answered (no database here), so messages about an existing
// person are expected to start with search_prospects. It calls the API directly because
// lib/ai/openrouter.ts is `server-only`. It never touches Supabase.
import { assistantSystemPrompt } from '../src/lib/ai/prompt'
import { TOOL_DEFINITIONS, isWriteTool } from '../src/lib/ai/tools'

const key = process.env.OPENROUTER_API_KEY
const model = process.env.OPENROUTER_MODEL
if (!key || !model) {
  console.error('Thiếu OPENROUTER_API_KEY hoặc OPENROUTER_MODEL. Đặt cả hai rồi chạy lại.')
  process.exit(1)
}

// 2026-12-16 is a Wednesday, so "thứ 6" is 2026-12-18 and "mai" is 2026-12-17.
const TODAY = '2026-12-16'

interface Case {
  say: string
  /** Tool the first step must call; 'none' = no write tool at all (a question, a search or a refusal is fine). */
  tool: string
  /** Argument values that must match (case-insensitive, whitespace-normalized). */
  args?: Record<string, string>
  /** Arguments that must be absent (nothing invented). */
  absent?: string[]
  /** For search_prospects: words the query must contain. */
  query?: string[]
}

const CASES: Case[] = [
  { say: 'Thêm khách Trần Văn B 0903111222, giới thiệu', tool: 'create_prospect', args: { full_name: 'Trần Văn B', phone: '0903111222', source: 'referral' } },
  { say: 'Thêm khách Nguyễn Thị Hoa, facebook https://facebook.com/hoa.nguyen.123, sinh năm 1985', tool: 'create_prospect', args: { full_name: 'Nguyễn Thị Hoa', facebook_url: 'https://facebook.com/hoa.nguyen.123', birth_year: '1985' } },
  { say: 'khách mới tên Minh Lê, ở Houston Texas, có vợ, 2 con 8 tuổi và 12 tuổi', tool: 'create_prospect', args: { full_name: 'Minh Lê', city: 'Houston' } },
  { say: 'Hôm nay tôi cần gọi ai', tool: 'get_today' },
  { say: 'lịch hẹn hôm nay của cả team', tool: 'get_today' },
  { say: 'chị Lan vừa nghe máy, hỏi giấy tờ, hẹn mai gọi', tool: 'search_prospects', query: ['lan'] },
  { say: 'SĐT của anh Hùng là gì', tool: 'search_prospects', query: ['hùng'] },
  { say: 'tìm khách số 713 555 0100', tool: 'search_prospects', query: ['713'] },
  { say: 'đổi số điện thoại của chị Hoa sang 832 555 0111', tool: 'search_prospects', query: ['hoa'] },
  { say: 'anh Nam không bắt máy, gọi lại thứ 6', tool: 'search_prospects', query: ['nam'] },
  { say: 'đánh dấu chị Lan đã ký', tool: 'none' },
  { say: 'chuyển anh Minh thành client', tool: 'none' },
  { say: 'xoá khách Nguyễn Lan', tool: 'none' },
  { say: 'giao khách Hoa cho Thảo', tool: 'none' },
  { say: 'Thêm khách Hoa Pham, sinh năm 1980', tool: 'create_prospect', args: { full_name: 'Hoa Pham', birth_year: '1980' }, absent: ['phone', 'email', 'facebook_url'] },
]

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

async function ask(say: string) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Internal CRM eval' },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [{ role: 'system', content: assistantSystemPrompt(TODAY, 'America/Chicago') }, { role: 'user', content: say }],
      tools: TOOL_DEFINITIONS,
      tool_choice: 'auto',
      provider: { data_collection: 'deny' },
    }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = (await res.json()) as {
    choices: { message: { tool_calls?: { function: { name: string; arguments: string } }[] } }[]
    usage?: { total_tokens?: number }
  }
  const calls = (json.choices[0].message.tool_calls ?? []).flatMap((c) => {
    try {
      return [{ name: c.function.name, arguments: JSON.parse(c.function.arguments) as Record<string, unknown> }]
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
      const names = r.calls.map((x) => x.name)
      const call = r.calls.find((x) => x.name === c.tool)
      if (c.tool === 'none') {
        if (r.calls.some((x) => isWriteTool(x.name))) problems.push(`called ${names.join(',')}`)
      } else if (!call) {
        problems.push(`wanted ${c.tool}, got ${names.join(',') || 'text only'}`)
      } else {
        if (c.tool === 'search_prospects') {
          const q = norm(call.arguments.query)
          for (const w of c.query ?? []) if (!q.includes(norm(w))) problems.push(`query "${q}" lacks "${w}"`)
        }
        for (const [k, want] of Object.entries(c.args ?? {})) {
          if (norm(call.arguments[k]) !== norm(want)) problems.push(`${k}: wanted "${want}", got "${norm(call.arguments[k])}"`)
        }
        for (const k of c.absent ?? []) if (norm(call.arguments[k]) !== '') problems.push(`invented ${k}`)
      }
    } catch (e) {
      problems.push((e as Error).message)
    }
    if (problems.length === 0) pass++
    console.log(`${problems.length === 0 ? 'PASS' : 'FAIL'} ${String(i + 1).padStart(2)} ${c.say.slice(0, 60)}${problems.length ? `\n       ${problems.join('\n       ')}` : ''}`)
  }
  console.log(`\n${pass}/${CASES.length} passed. Tokens used: ${tokens}`)
  if (pass < CASES.length) process.exitCode = 1
}

void main()
