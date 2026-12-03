// flag.dol.gov/processingtimes text (Cmd+A, Cmd+C in a browser) -> PWD + PERM numbers.
// Reads only the monthly PWD and PERM parts; the weekly H-2A/H-2B/CW-1 parts are ignored.
// Never guesses: anything missing or unreadable returns Vietnamese errors for the admin.
import { MONTH_NAMES, parseUsDate } from './format';
import { PWD_QUEUES, type BacklogRow, type DolSnapshot, type ParseResult, type PwdQueue, type Ym } from './types';

const MONTH_WORD = `(?:${MONTH_NAMES.join('|')})\\s+\\d{4}`;
const MONTH_OR_DASH = `(${MONTH_WORD}|--)`;
const QUEUE_ALT = PWD_QUEUES.map((q) => q.replace('-', '\\-')).join('|');

/** One line: tabs, newlines, NBSP and repeated spaces all become one space. */
function flatten(text: string): string {
  return text.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
}

function toYm(word: string): Ym | null {
  const m = new RegExp(`^(${MONTH_NAMES.join('|')})\\s+(\\d{4})$`, 'i').exec(word.trim());
  if (!m) return null;
  return `${m[2]}-${String(MONTH_NAMES.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}`;
}

const toInt = (s: string) => Number(s.replace(/,/g, ''));

function reviewPairs(segment: string): Partial<Record<PwdQueue, Ym>> {
  const out: Partial<Record<PwdQueue, Ym>> = {};
  const re = new RegExp(`(${QUEUE_ALT}):\\s*(${MONTH_WORD})`, 'gi');
  for (let m = re.exec(segment); m; m = re.exec(segment)) {
    const ym = toYm(m[2]);
    if (ym) out[m[1].toUpperCase() as PwdQueue] = ym;
  }
  return out;
}

export function parseDolTimes(text: string): ParseResult {
  const s = flatten(text);
  if (!s) return { ok: false, errors: ['Chưa có nội dung.'] };
  const errors: string[] = [];

  const pwdHead = /Prevailing Wage Determination Processing Times \(as of (\d{1,2}\/\d{1,2}\/\d{4})\)/i.exec(s);
  const permHead = /PERM Processing Times \(as of (\d{1,2}\/\d{1,2}\/\d{4})\)/i.exec(s);
  if (!pwdHead) errors.push('Không thấy tiêu đề "Prevailing Wage Determination Processing Times (as of …)". Hãy chép toàn bộ trang.');
  if (!permHead) errors.push('Không thấy tiêu đề "PERM Processing Times (as of …)". Hãy chép toàn bộ trang.');
  if (!pwdHead || !permHead) return { ok: false, errors };

  const pwdAsOf = parseUsDate(pwdHead[1]);
  const permAsOf = parseUsDate(permHead[1]);
  if (!pwdAsOf) errors.push(`Ngày "as of" của PWD không đọc được: ${pwdHead[1]}`);
  if (!permAsOf) errors.push(`Ngày "as of" của PERM không đọc được: ${permHead[1]}`);

  // ----- PWD -----
  const pwdStart = pwdHead.index + pwdHead[0].length;
  const pwdEnd = permHead.index > pwdStart ? permHead.index : s.length;
  const pwd = s.slice(pwdStart, pwdEnd);
  const redetIdx = pwd.search(/Redeterminations/i);
  const cdrIdx = pwd.search(/Center Director Reviews/i);
  const firstBacklog = pwd.search(new RegExp(`(?:${QUEUE_ALT}) Receipt Month`, 'i'));
  const table = pwd.slice(0, redetIdx >= 0 ? redetIdx : firstBacklog >= 0 ? firstBacklog : pwd.length);

  const pwdQueues: DolSnapshot['pwdQueues'] = [];
  for (const queue of PWD_QUEUES) {
    const re = new RegExp(`(?:^|\\s)${queue.replace('-', '\\-')}\\s+${MONTH_OR_DASH}\\s+${MONTH_OR_DASH}(?=\\s|$)`, 'i');
    const m = re.exec(table);
    if (!m) {
      if (queue === 'PERM') errors.push('Bảng PWD không có hàng PERM (hoặc tháng trong hàng đó không đọc được).');
      continue;
    }
    const oews = m[1] === '--' ? null : toYm(m[1]);
    const nonOews = m[2] === '--' ? null : toYm(m[2]);
    pwdQueues.push({ queue, oews, nonOews });
  }

  const pwdReviews = {
    redeterminations: redetIdx >= 0 ? reviewPairs(pwd.slice(redetIdx, cdrIdx >= 0 ? cdrIdx : undefined)) : {},
    centerDirector: cdrIdx >= 0 ? reviewPairs(pwd.slice(cdrIdx, firstBacklog >= 0 ? firstBacklog : undefined)) : {},
  };

  const pwdBacklog: DolSnapshot['pwdBacklog'] = {};
  const blockRe = new RegExp(`(${QUEUE_ALT}) Receipt Month\\w* Remaining Requests\\w*((?:\\s+${MONTH_WORD}\\s+[\\d,]+)+)`, 'gi');
  for (let m = blockRe.exec(pwd); m; m = blockRe.exec(pwd)) {
    const rows: BacklogRow[] = [];
    const rowRe = new RegExp(`(${MONTH_WORD})\\s+([\\d,]+)`, 'gi');
    for (let r = rowRe.exec(m[2]); r; r = rowRe.exec(m[2])) {
      const ym = toYm(r[1]);
      if (ym) rows.push({ month: ym, remaining: toInt(r[2]) });
    }
    pwdBacklog[m[1].toUpperCase() as PwdQueue] = rows;
  }
  if (!pwdBacklog.PERM?.length) errors.push('Không thấy bảng hồ sơ PWD loại PERM còn tồn ("PERM Receipt Month … Remaining Requests").');

  // ----- PERM -----
  const permEnd = s.slice(permHead.index).search(/H-2A Processing Times/i);
  const perm = s.slice(permHead.index, permEnd > 0 ? permHead.index + permEnd : undefined);
  const days = (n: 30 | 90 | 180): number | null => {
    const m = new RegExp(`Last ${n} Days\\s+([\\d,]+)`, 'i').exec(perm);
    const v = m ? toInt(m[1]) : NaN;
    if (!Number.isInteger(v) || v <= 0) {
      errors.push(`Thiếu hoặc sai số ngày PERM "Last ${n} Days" — có thể DOL đã đổi dạng bảng, kiểm tra trang gốc.`);
      return null;
    }
    return v;
  };
  const d30 = days(30); const d90 = days(90); const d180 = days(180);

  if (errors.length || !pwdAsOf || !permAsOf || d30 === null || d90 === null || d180 === null) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    snapshot: { pwdAsOf, permAsOf, permDays: { d30, d90, d180 }, pwdQueues, pwdReviews, pwdBacklog },
  };
}
