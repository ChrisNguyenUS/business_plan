# Civics PDFs (128 questions, 65/20)

Printable bilingual sheets served from `apps/website/public/downloads/`. They are built from the blog sources, so edit the posts first (`docs/content/blog/vi/128-cau-hoi-thi-quoc-tich-my.md`, `.../thi-quoc-tich-my-cho-nguoi-tren-65-tuoi.md`), then rebuild:

```bash
python3 -I docs/content/civics-pdf/build.py "$PWD" /tmp/civics
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-pdf-header-footer --print-to-pdf=apps/website/public/downloads/128-cau-hoi-thi-quoc-tich-my-2025.pdf file:///tmp/civics/128.html
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-pdf-header-footer --print-to-pdf=apps/website/public/downloads/20-cau-hoi-65-20-thi-quoc-tich-2025.pdf file:///tmp/civics/65-20.html
```

The header logo is `logo-180.png` (a 180px copy of `apps/website/public/images/logo-transparent.png`, kept small so the PDFs stay light).

Rebuild when USCIS changes an answer for a current official (questions 30, 38, 39, 57; see uscis.gov/citizenship/testupdates). Keep the file names: posts link to them.
