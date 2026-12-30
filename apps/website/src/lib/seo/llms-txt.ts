import { SITE_URL } from "./site";

// /llms.txt (llmstxt.org): a plain-markdown map of the site for AI tools.
// Google Search ignores it; ChatGPT/Perplexity-style agents may read it.
// Keep it factual and in step with the pages it links: no prices (they are
// hidden on the site), and never name the EB-3 white-label partner.
export function buildLlmsTxt(): string {
  const en = (path: string) => `${SITE_URL}/en${path}`;
  const vi = (path: string) => `${SITE_URL}/vi${path}`;

  return `# Manna One Solution

> Manna One Solution (MannaOS) is a bilingual Vietnamese–English service business based in Houston, Texas. It works with clients online across the United States on USCIS immigration forms, taxes and small-business setup, and AI automation, and offers insurance to Texas residents. It also runs N400 Ready, a practice app for the U.S. citizenship interview.

- Languages: Vietnamese and English.
- Office: Bellaire Blvd, Houston, TX 77036. Phone: +1 346-852-4454. Email: Chris@mannaos.com.
- Service area: online, nationwide. Insurance is for Texas residents only (Texas-licensed agent, NPN 21024561).
- Manna One Solution is not a law firm and its staff are not attorneys. It prepares USCIS forms at the client's direction and does not give legal advice. Some states require non-attorney immigration document preparers to register with the state, so MannaOS confirms the client's state before accepting an immigration case. Cases with prior denials, criminal history or removal proceedings belong with a licensed immigration attorney.

## Services

- [Immigration document preparation](${en("/services/immigration")}): USCIS forms such as the N-400 citizenship application and green card forms, prepared online with help in Vietnamese or English.
- [EB-3 Other Workers green card](${en("/services/immigration/eb3")}): free eligibility check for the EB-3 unskilled-worker path, for applicants in Vietnam or already in the U.S.; legal filings are handled by licensed U.S. immigration attorneys.
- [Single status paperwork for marriage in Vietnam](${en("/services/personal-documents/single-status-certificate")}): help listing and preparing the U.S. papers (No Marriage Record, affidavit, state apostille) that a commune in Vietnam asks for before registering a marriage.
- [Personal documents](${en("/services/personal-documents")}): help with everyday U.S. paperwork such as Social Security, driver license and school forms.
- [Tax & business](${en("/services/tax")}): tax preparation, extension filing, LLC setup and business registration.
- [AI & automation](${en("/services/ai")}): workflow automation and AI tools for small businesses.
- [Insurance & finance](${en("/services/insurance")}): health insurance, life insurance, annuities and retirement planning for Texas residents.

## Tools

- [N400 Ready](${en("/n400ready")}): bilingual practice for the U.S. naturalization interview: the 2025 civics test (128 questions), speaking and writing practice, and full mock interviews.
- [Visa Bulletin](${en("/visa-bulletin")}): the U.S. Department of State's monthly priority dates for family and employment green card categories, with month-over-month changes and an archive back to November 2015.
- [DOL processing times](${en("/dol-processing-times")}): the U.S. Department of Labor's monthly PERM and prevailing wage (PWD) processing times, with a filing-month estimator and how to check a case on FLAG.

## Tiếng Việt

- [Trang chủ](${vi("")})
- [Dịch vụ di trú](${vi("/services/immigration")})
- [Định cư Mỹ diện EB-3](${vi("/services/immigration/eb3")})
- [Làm công hàm độc thân để về Việt Nam kết hôn](${vi("/services/personal-documents/single-status-certificate")})
- [Giấy tờ & thủ tục cá nhân](${vi("/services/personal-documents")})
- [Thuế & doanh nghiệp](${vi("/services/tax")})
- [Bài viết: quốc tịch, di trú, thuế](${vi("/blog")})
- [N400 Ready: luyện thi quốc tịch Mỹ miễn phí](${vi("/n400ready")})
- [Visa Bulletin tiếng Việt: lịch ngày ưu tiên hằng tháng](${vi("/visa-bulletin")})
- [Thời gian xử lý PERM và PWD của Bộ Lao động Mỹ](${vi("/dol-processing-times")})
- [Liên hệ](${vi("/contact")})

## Optional

- [About](${en("/about")})
- [Contact](${en("/contact")})
- [Privacy policy](${en("/privacy-policy")})
`;
}
