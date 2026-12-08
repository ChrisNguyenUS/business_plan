// Fields the AI may propose for a client. Deliberately no SSN and no passport
// number: those never leave the app. Pure data + a JSON schema builder.

export type AiFieldType = 'text' | 'date' | 'phone' | 'email' | 'a_number' | 'enum'

export interface AiField {
  key: string
  label: string
  hint: string
  type: AiFieldType
  options?: readonly string[]
}

export const CLIENT_AI_FIELDS: readonly AiField[] = [
  { key: 'first_name', label: 'First name', hint: 'Given name only', type: 'text' },
  { key: 'middle_name', label: 'Middle name', hint: 'Middle name only', type: 'text' },
  { key: 'last_name', label: 'Last name', hint: 'Family name only', type: 'text' },
  { key: 'date_of_birth', label: 'Date of birth', hint: 'YYYY-MM-DD; US notes use MM/DD/YYYY', type: 'date' },
  { key: 'country_of_birth', label: 'Country of birth', hint: 'Country name in English', type: 'text' },
  { key: 'citizenship_country', label: 'Citizenship', hint: 'Country name in English', type: 'text' },
  { key: 'a_number', label: 'A-Number', hint: 'A followed by 8-9 digits', type: 'a_number' },
  {
    key: 'marital_status',
    label: 'Marital status',
    hint: 'One of: single, married, divorced, widowed, separated',
    type: 'enum',
    options: ['single', 'married', 'divorced', 'widowed', 'separated'],
  },
  { key: 'phone', label: 'Phone', hint: 'As written in the note', type: 'phone' },
  { key: 'email', label: 'Email', hint: 'Email address', type: 'email' },
  {
    key: 'preferred_language',
    label: 'Preferred language',
    hint: 'vi for Vietnamese, en for English',
    type: 'enum',
    options: ['vi', 'en'],
  },
  { key: 'address_street', label: 'Street address', hint: 'Street and unit', type: 'text' },
  { key: 'address_city', label: 'City', hint: 'City', type: 'text' },
  { key: 'address_state', label: 'State / Province', hint: 'State or province', type: 'text' },
  { key: 'address_zip', label: 'ZIP / Postal code', hint: 'ZIP or postal code', type: 'text' },
  { key: 'address_country', label: 'Address country', hint: 'Only when the address is outside the U.S.', type: 'text' },
]

export function buildJsonSchema(fields: readonly AiField[]) {
  const properties: Record<string, { type: string[]; description: string }> = {}
  for (const f of fields) properties[f.key] = { type: ['string', 'null'], description: f.hint }
  return {
    type: 'object',
    properties,
    required: fields.map((f) => f.key),
    additionalProperties: false,
  }
}
