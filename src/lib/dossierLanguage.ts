import { translate } from "../i18n";

/**
 * The languages a dossier's own chrome can be printed in.
 *
 * Separate from the interface locale and from `ReportLanguage` on purpose. The
 * interface is one dictionary and one language; the dossier is a document a
 * client files in their own jurisdiction, and a German client reading an
 * English console still wants the cover, the section headings and the verdict
 * words in German.
 *
 * What is translated is the *document's* language: its cover, its headings, its
 * labels, its verdicts and severity words. The findings, the quoted legal
 * reasoning and the remediation paragraphs are reproduced in English, because
 * they quote instruments and observations verbatim and a paraphrase would be a
 * weaker record. A note on the closing page says exactly that, in the language
 * of the edition, so a reader is never left to discover the boundary.
 */
export type DossierLanguage = "en" | "de" | "tr";

export const DOSSIER_LANGUAGES: { id: DossierLanguage; native: string }[] = [
  { id: "en", native: "English" },
  { id: "de", native: "Deutsch" },
  { id: "tr", native: "Türkçe" },
];

const de: Record<string, string> = {
  "pdf.letterhead": "AuditForWhat – Dossier zur Regulierungskonformität",
  "pdf.findings": "Befunde",
  "pdf.blocking": "Blockierende Befunde",
  "pdf.applicability": "Anwendbarkeit",
  "pdf.bindingInstruments": "Bindende Instrumente",
  "pdf.manualReview": "Manuelle Prüfung",
  "pdf.maxExposure": "Maximale Exposition",
  "pdf.controls": "Kontrolle(n)",
  "pdf.footer": "AuditForWhat – {id} – Seite {page} von {pages}",
  "pdf.footer.brand": "{brand} – {id} – Seite {page} von {pages}",
  "pdf.continued": "(Fortsetzung)",
  "pdf.tableContinued": "Fortsetzung von der vorherigen Seite",
  "pdf.unknown": "unbekannt",
  "pdf.detected": "erkannt",
  "pdf.notFound": "nicht gefunden",
  "pdf.engine": "Bewertungsengine",
  "pdf.regulator": "Aufsichtsbehörde",
  "pdf.conducted": "Durchgeführt",
  "pdf.preparedBy": "Erstellt von {provider}",
  "pdf.signature": "Signatur",
  "pdf.custom": "eigene",
  "pdf.hosting": "Hosting",
  "pdf.declaredRegion": "Erklärte Rechtsordnung",

  "section.evidence": "Beweiskette",
  "section.consent": "Einwilligungslage",
  "section.trackers": "Telemetrie Dritter",
  "section.captures": "Gerenderte Aufnahmen",
  "section.territoriality": "Souveräne Territorialität",
  "section.limitations": "Was dieser Audit nicht sehen kann",
  "section.timing": "Zeitverlauf",
  "section.inspection": "Tiefenprüfung",
  "section.attestation": "Manuelle Bestätigung",
  "section.deletionHistory": "Löschverlauf",
  "section.recordIntegrity": "Integrität des Datensatzes",

  "verdict.pass": "Konform",
  "verdict.fail": "Nicht konform",
  "verdict.warn": "Handlungsbedarf",
  "verdict.unknown": "Nicht feststellbar",
  "verdict.na": "Nicht im Anwendungsbereich",

  "severity.critical": "Kritisch",
  "severity.high": "Hoch",
  "severity.medium": "Mittel",
  "severity.low": "Niedrig",
  "severity.info": "Information",

  "common.yes": "Ja",
  "common.no": "Nein",
  "common.none": "Keine",

  "dossier.contents": "Inhalt",
  "dossier.summary": "Zusammenfassung",
  "dossier.scope": "Umfang und Abdeckung",
  "dossier.priorities": "Was zuerst zu beheben ist",
  "dossier.method": "Methode und Reproduzierbarkeit",
  "dossier.verify": "Dieses Dossier prüfen",
  "dossier.qrCaption": "Scannen, um die Prüfseite zu öffnen",
  "findings.remediation": "Behebung",
  "findings.manual": "Manuell",
  "overview.byVerdict": "Befunde nach Ergebnis",
  "overview.bySeverity": "Offen nach Schweregrad",
  "masthead.auditId": "Audit-ID",
  "masthead.finished": "Abgeschlossen",
  "masthead.duration": "Dauer",
  "score.outOf": "von 100",
  "dossier.languageNoteTitle": "Hinweis zur Sprache dieser Ausgabe",
  "dossier.languageNote":
    "Titel, Abschnittsüberschriften, Ergebnisse und Schweregrade dieser Ausgabe sind auf Deutsch. Die Befunde, die zitierten Rechtsgründe und die Behebungstexte sind im englischen Wortlaut der geprüften Quellen und der Engine wiedergegeben; eine Übersetzung würde Zitate verändern und den Nachweis schwächen. Für eine sprachliche Prüfung der Befunde ist die englische Ausgabe maßgeblich.",
};

const tr: Record<string, string> = {
  "pdf.letterhead": "AuditForWhat – Uyum denetimi dosyası",
  "pdf.findings": "bulgular",
  "pdf.blocking": "Engelleyici bulgular",
  "pdf.applicability": "Uygulanabilirlik",
  "pdf.bindingInstruments": "Bağlayıcı düzenlemeler",
  "pdf.manualReview": "Manuel inceleme",
  "pdf.maxExposure": "Azami maruziyet",
  "pdf.controls": "kontrol",
  "pdf.footer": "AuditForWhat – {id} – sayfa {page} / {pages}",
  "pdf.footer.brand": "{brand} – {id} – sayfa {page} / {pages}",
  "pdf.continued": "(devam)",
  "pdf.tableContinued": "Önceki sayfadan devam",
  "pdf.unknown": "bilinmiyor",
  "pdf.detected": "algılandı",
  "pdf.notFound": "bulunamadı",
  "pdf.engine": "Değerlendirme motoru",
  "pdf.regulator": "Düzenleyici",
  "pdf.conducted": "Gerçekleştirildi",
  "pdf.preparedBy": "{provider} tarafından hazırlandı",
  "pdf.signature": "İmza",
  "pdf.custom": "özel",
  "pdf.hosting": "Barındırma",
  "pdf.declaredRegion": "Beyan edilen yargı alanı",

  "section.evidence": "Kanıt zinciri",
  "section.consent": "Rıza durumu",
  "section.trackers": "Üçüncü taraf telemetrisi",
  "section.captures": "Görüntülenen ekran görüntüleri",
  "section.territoriality": "Egemenlik ve ülke kapsamı",
  "section.limitations": "Bu denetimin göremedikleri",
  "section.timing": "Zaman dağılımı",
  "section.inspection": "Derin inceleme",
  "section.attestation": "Manuel beyan",
  "section.deletionHistory": "Silme geçmişi",
  "section.recordIntegrity": "Kayıt bütünlüğü",

  "verdict.pass": "Uyumlu",
  "verdict.fail": "Uyumsuz",
  "verdict.warn": "Dikkat gerekli",
  "verdict.unknown": "Belirlenemez",
  "verdict.na": "Kapsam dışı",

  "severity.critical": "Kritik",
  "severity.high": "Yüksek",
  "severity.medium": "Orta",
  "severity.low": "Düşük",
  "severity.info": "Bilgi",

  "common.yes": "Evet",
  "common.no": "Hayır",
  "common.none": "Yok",

  "dossier.contents": "İçindekiler",
  "dossier.summary": "Yönetici özeti",
  "dossier.scope": "Kapsam ve kapsama",
  "dossier.priorities": "Önce ne düzeltilmeli",
  "dossier.method": "Yöntem ve yeniden üretilebilirlik",
  "dossier.verify": "Bu dosyayı doğrula",
  "dossier.qrCaption": "Doğrulama sayfasını açmak için tarayın",
  "findings.remediation": "Düzeltme",
  "findings.manual": "Manuel",
  "overview.byVerdict": "Sonuca göre bulgular",
  "overview.bySeverity": "Önem derecesine göre açık",
  "masthead.auditId": "Denetim no",
  "masthead.finished": "Tamamlandı",
  "masthead.duration": "Süre",
  "score.outOf": "/ 100",
  "dossier.languageNoteTitle": "Bu baskının dili hakkında",
  "dossier.languageNote":
    "Bu baskıda kapak, bölüm başlıkları, sonuçlar ve önem dereceleri Türkçedir. Bulgular, alıntılanan hukuki gerekçeler ve düzeltme metinleri, denetlenen kaynakların ve motorun İngilizce ifadesiyle verilmiştir; bir çeviri alıntıları değiştirir ve kanıtı zayıflatır. Bulguların dilsel incelemesi için İngilizce baskı esastır.",
};

const DICTS: Record<DossierLanguage, Record<string, string>> = {
  en: {},
  de,
  tr,
};

/** Unknown labels fall back to English rather than printing `key` on a cover. */
export function normalizeDossierLanguage(value: unknown): DossierLanguage {
  return value === "de" || value === "tr" ? value : "en";
}

/**
 * One string in the dossier's language.
 *
 * English is the source of truth: a key this module has not translated is
 * looked up in the interface dictionary (which is English today) rather than
 * rendered as its own identifier on a document a client paid for.
 */
export function dossierText(language: DossierLanguage, key: string): string {
  return DICTS[language][key] ?? translate("en", key);
}

export function dossierLanguageLabel(language: DossierLanguage): string {
  return (
    DOSSIER_LANGUAGES.find((entry) => entry.id === language)?.native ??
    "English"
  );
}
