"""Build printable HTML for the bilingual civics PDFs from the blog sources.

usage: civics_pdf.py <repo_root> <out_dir>
Writes 128.html and 65-20.html into out_dir.
"""
import base64, html, re, sys

root, out = sys.argv[1], sys.argv[2]
blog = f"{root}/docs/content/blog/vi"
LOGO = base64.b64encode(open(f"{root}/docs/content/civics-pdf/logo-180.png", "rb").read()).decode()

def inline(s):
    s = html.escape(s, quote=False)
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1", s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<i>\1</i>", s)
    return s

def body(path):
    return open(path).read().split("---\n", 2)[2]

def questions(text):
    """Yield (num, vi_question, en_question, answer) from '**n. VI**  / *EN*  / Đáp án...: A' blocks."""
    pat = re.compile(r"^\*\*(\d+)\. (.+?)\*\*\s*\n\*(.+?)\*\s*\n(?:Đáp án chính thức|Đáp án)( \([^)]*\))?: (.+?)$", re.M)
    for m in pat.finditer(text):
        qual = (m.group(4) or "").strip()
        yield int(m.group(1)), m.group(2).strip(), m.group(3).strip(), (qual + " " if qual else "") + m.group(5).strip()

CSS = """
@page { size: Letter; margin: 0.55in 0.6in; }
* { box-sizing: border-box; }
body { font-family: "Helvetica Neue", Arial, sans-serif; color: #1f2a30; font-size: 10.5pt; line-height: 1.38; margin: 0; }
header { border-bottom: 3px solid #1F7A70; padding-bottom: 10px; margin-bottom: 12px; display: flex; gap: 14px; align-items: center; }
header img { width: 62px; height: auto; flex: none; }
.brand { color: #1F7A70; font-weight: 700; font-size: 10pt; letter-spacing: .04em; text-transform: uppercase; }
h1 { font-size: 16pt; margin: 4px 0 2px; color: #123b36; }
.sub { color: #4b5a60; font-size: 10pt; margin: 0; }
.note { background: #eef7f5; border-left: 4px solid #2A9D8F; padding: 8px 10px; margin: 10px 0 14px; font-size: 9.5pt; }
.note p { margin: 3px 0; }
h2 { font-size: 12pt; color: #1F7A70; margin: 16px 0 6px; break-after: avoid; }
.q { break-inside: avoid; padding: 6px 0 7px; border-bottom: 1px solid #e3e8e7; }
.en { font-weight: 700; }
.vi { font-style: italic; color: #3d4b50; }
.a { margin-top: 2px; }
.a span { color: #1F7A70; font-weight: 700; }
.star { color: #b9831e; font-weight: 700; }
footer { margin-top: 16px; font-size: 8.5pt; color: #5d6b70; border-top: 1px solid #cfd8d6; padding-top: 8px; }
"""

def page(title, sub, notes, sections, foot):
    parts = [f"<!doctype html><html lang='vi'><head><meta charset='utf-8'><title>{html.escape(title)}</title><style>{CSS}</style></head><body>",
             f"<header><img src='data:image/png;base64,{LOGO}' alt='Manna One Solution'><div><div class='brand'>Manna One Solution · N400 Ready · mannaos.com</div><h1>{title}</h1><p class='sub'>{sub}</p></div></header>",
             "<div class='note'>" + "".join(f"<p>{n}</p>" for n in notes) + "</div>"]
    for heading, qs in sections:
        if heading:
            parts.append(f"<h2>{inline(heading)}</h2>")
        for num, vi, en, ans in qs:
            star = " <span class='star'>★</span>" if "★" in vi else ""
            vi = vi.replace("★", "").strip()
            parts.append(f"<div class='q'><div class='en'>{num}. {inline(en)}{star}</div>"
                         f"<div class='vi'>{inline(vi)}</div><div class='a'><span>Answer / Đáp án:</span> {inline(ans)}</div></div>")
    parts.append(f"<footer>{foot}</footer></body></html>")
    return "".join(parts)

FOOT = ("Source / Nguồn: USCIS, 128 Civics Questions and Answers (2025 version), M-1778 (09/25), uscis.gov. "
        "Vietnamese translation by Manna One Solution, checked December 1, 2026. Answers for officials who change "
        "(questions 30, 38, 39, 57) and answers that depend on where you live (questions 23, 29, 61, 62) must be current on "
        "your interview day: uscis.gov/citizenship/testupdates. If this sheet and uscis.gov differ, uscis.gov is correct. "
        "Free practice with Vietnamese explanations: mannaos.com/n400ready")

# 128 questions, grouped by the post's "## Phần ..." headings.
text = body(f"{blog}/128-cau-hoi-thi-quoc-tich-my.md")
sections = []
for chunk in re.split(r"^## ", text, flags=re.M)[1:]:
    head, rest = chunk.split("\n", 1)
    qs = list(questions(rest))
    if qs:
        sections.append((head.strip(), qs))
n128 = sum(len(q) for _, q in sections)
assert n128 == 128, n128
open(f"{out}/128.html", "w").write(page(
    "128 Civics Questions (2025 test) · 128 câu hỏi thi quốc tịch Mỹ",
    "English questions and official answers, with Vietnamese translation · Câu hỏi và đáp án chính thức tiếng Anh, kèm bản dịch tiếng Việt",
    ["For Form N-400 filed on or after October 20, 2025: the officer asks up to 20 questions and you need 12 correct. "
     "Give one answer unless the question asks for more. · Nộp N-400 từ 20/10/2025: hỏi tối đa 20 câu, cần đúng 12 câu. "
     "Chỉ cần nói một đáp án, trừ khi câu hỏi yêu cầu nhiều hơn.",
     "<span class='star'>★</span> = one of the 20 questions for the 65/20 exemption · câu dành cho diện 65/20 (từ 65 tuổi, có thẻ xanh từ 20 năm)."],
    sections, FOOT))

# 20 questions for 65/20, from the over-65 post.
text = body(f"{blog}/thi-quoc-tich-my-cho-nguoi-tren-65-tuoi.md")
sec = text.split("## 20 câu hỏi 65/20 của bài thi 2025", 1)[1].split("\n## ", 1)[0]
qs = [(n, re.sub(r"\s*\(câu \d+\)$", "", vi), en, a) for n, vi, en, a in questions(sec)]
assert len(qs) == 20, len(qs)
open(f"{out}/65-20.html", "w").write(page(
    "65/20: 20 Civics Questions (2025 test) · 20 câu hỏi thi quốc tịch diện 65/20",
    "For applicants 65 or older with a green card for at least 20 years · Cho người từ 65 tuổi có thẻ xanh từ 20 năm trở lên",
    ["65/20 applicants skip the English test and may take the civics test in Vietnamese with an interpreter. "
     "The officer asks 10 of these 20 questions; you need 6 correct. · Diện 65/20 được miễn thi tiếng Anh, thi công dân bằng tiếng Việt "
     "qua thông dịch viên. Nhân viên hỏi 10 trong 20 câu này, cần đúng 6 câu.",
     "These are the starred questions of the 2025 test (Form N-400 filed on or after October 20, 2025). "
     "Filed earlier? Use the 2008 65/20 list on uscis.gov. · Bộ này dành cho bài thi 2025 (nộp N-400 từ 20/10/2025); "
     "nộp trước ngày đó thì học bộ 65/20 của bài 2008 trên uscis.gov."],
    [("", qs)], FOOT))
print("ok", n128, len(qs))
