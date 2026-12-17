import { FileCode2, Link2, Plus } from "lucide-react";
import type { T } from "../i18n";

/**
 * The report's actions on a phone.
 *
 * The desktop action row sits near the top of a long document; on a phone a
 * reader who has scrolled to a finding should not have to scroll back to
 * export or share it. This bar stays at the bottom of the viewport below the
 * desktop breakpoint and is hidden when printing.
 */
export function MobileActionBar({
  onExport,
  onShare,
  onNewAudit,
  exporting,
  shareActive,
  showExport = true,
  showShare = true,
  t,
}: {
  onExport: () => void;
  onShare: () => void;
  onNewAudit?: () => void;
  exporting: boolean;
  shareActive: boolean;
  showExport?: boolean;
  showShare?: boolean;
  t: T;
}) {
  return (
    <div className="mobile-action-bar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-3 pt-2 backdrop-blur md:hidden print:hidden">
      <div className="mx-auto flex max-w-[1180px] items-center gap-2">
        {showExport && (
          <button
            type="button"
            className="btn btn-primary min-h-[42px] flex-1 !px-3 text-[13px]"
            disabled={exporting}
            onClick={onExport}
          >
            <FileCode2 size={15} aria-hidden />
            {exporting ? t("action.exporting") : t("mobile.export")}
          </button>
        )}
        {showShare && (
          <button
            type="button"
            className="btn btn-secondary min-h-[42px] flex-1 !px-3 text-[13px]"
            onClick={onShare}
          >
            <Link2 size={15} aria-hidden />
            {shareActive ? t("share.revoke") : t("mobile.share")}
          </button>
        )}
        {onNewAudit && (
          <button
            type="button"
            className="btn btn-quiet min-h-[42px] !px-3 text-[13px]"
            onClick={onNewAudit}
            aria-label={t("mobile.new")}
          >
            <Plus size={16} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
