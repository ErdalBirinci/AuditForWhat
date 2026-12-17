/**
 * Where a reader can check the instrument a finding cites.
 *
 * The report quotes an article; the link opens the official text of the
 * instrument so the quote can be checked without trusting this tool. The map
 * is deliberately partial: an instrument with no stable official address falls
 * back to a EUR-Lex search for its short name rather than to a guessed URL.
 */
const OFFICIAL: Record<string, string> = {
  gdpr: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
  eprivacy: "https://eur-lex.europa.eu/eli/dir/2002/58/oj",
  eaa: "https://eur-lex.europa.eu/eli/dir/2019/882/oj",
  dsa: "https://eur-lex.europa.eu/eli/reg/2022/2065/oj",
  aiact: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj",
  nis2: "https://eur-lex.europa.eu/eli/dir/2022/2555/oj",
  ddg: "https://www.gesetze-im-internet.de/ddg/",
  ccpa: "https://oag.ca.gov/privacy/ccpa",
  ukgdpr: "https://www.legislation.gov.uk/ukpga/2018/12/contents",
  pecr: "https://www.legislation.gov.uk/uksi/2003/2426/contents",
  lgpd: "https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm",
  kvkk: "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=7&MevzuatTertip=5",
  pipeda: "https://laws-lois.justice.gc.ca/eng/acts/P-8.6/",
  fadp: "https://www.fedlex.admin.ch/eli/cc/2022/491/en",
  popia: "https://www.gov.za/documents/protection-personal-information-act",
  coppa:
    "https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa",
  hipaa: "https://www.hhs.gov/hipaa/for-professionals/privacy/index.html",
  pci: "https://www.pcisecuritystandards.org/",
  cra: "https://eur-lex.europa.eu/eli/reg/2024/2847/oj",
  dma: "https://eur-lex.europa.eu/eli/reg/2022/1925/oj",
  dataact: "https://eur-lex.europa.eu/eli/reg/2023/2854/oj",
  gpsr: "https://eur-lex.europa.eu/eli/reg/2023/988/oj",
  crd: "https://eur-lex.europa.eu/eli/dir/2011/83/oj",
  pld: "https://eur-lex.europa.eu/eli/dir/2024/2853/oj",
};

export function lawLinkFor(framework: string, short: string): string {
  const direct = OFFICIAL[framework];
  if (direct) return direct;
  return `https://eur-lex.europa.eu/search.html?scope=EURLEX&text=${encodeURIComponent(short)}`;
}
