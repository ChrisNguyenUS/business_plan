// Manual model check for "Fill from note". NOT part of jest.
//   OPENROUTER_API_KEY=... OPENROUTER_MODEL=vendor/model npx tsx scripts/ai-note-eval.ts
// Sends ~25 fake notes (fixtures only, no real client data), prints per-field
// accuracy, invented values and token use. It calls the API directly instead of
// lib/ai/openrouter.ts because that module is `server-only`.
import { CLIENT_AI_FIELDS, buildJsonSchema } from '../src/lib/ai/fields'
import { NOTE_SYSTEM_PROMPT } from '../src/lib/ai/propose'
import { validateProposals } from '../src/lib/ai/validate'
import { CLIENT_NOTES } from '../src/lib/ai/__fixtures__/client-notes'

const key = process.env.OPENROUTER_API_KEY
const model = process.env.OPENROUTER_MODEL
if (!key || !model) {
  console.error('Set OPENROUTER_API_KEY and OPENROUTER_MODEL.')
  process.exit(1)
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

async function ask(note: string): Promise<{ data: unknown; tokens: number }> {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Internal CRM eval' },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: 'system', content: NOTE_SYSTEM_PROMPT },
        { role: 'user', content: `<note>\n${note}\n</note>` },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'fields', strict: true, schema: buildJsonSchema(CLIENT_AI_FIELDS) },
      },
      provider: { data_collection: 'deny' },
    }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = (await res.json()) as { choices: { message: { content: string } }[]; usage?: { total_tokens?: number } }
  const content = json.choices[0].message.content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  return { data: JSON.parse(content), tokens: json.usage?.total_tokens ?? 0 }
}

async function main() {
  const stat: Record<string, { expected: number; right: number }> = {}
  const invented: string[] = []
  let tokens = 0

  for (const [i, c] of CLIENT_NOTES.entries()) {
    let got: Record<string, string> = {}
    try {
      const r = await ask(c.note)
      tokens += r.tokens
      const v = validateProposals(CLIENT_AI_FIELDS, r.data, {})
      got = Object.fromEntries(v.proposals.map((p) => [p.field, p.value]))
    } catch (e) {
      console.error(`note ${i + 1}: ${(e as Error).message}`)
    }
    for (const [field, want] of Object.entries(c.expected)) {
      const s = (stat[field] ??= { expected: 0, right: 0 })
      s.expected++
      if (got[field] !== undefined && norm(got[field]) === norm(want)) s.right++
    }
    for (const field of Object.keys(got)) {
      if (!(field in c.expected)) invented.push(`note ${i + 1}: ${field}`)
    }
  }

  console.log('\nPer-field accuracy')
  for (const [field, s] of Object.entries(stat)) {
    console.log(`  ${field.padEnd(22)} ${s.right}/${s.expected}`)
  }
  console.log(`\nInvented values (not in expected): ${invented.length}`)
  for (const line of invented) console.log(`  ${line}`)
  console.log(`\nTokens used: ${tokens} (multiply by your model's price for cost)`)
}

void main()
