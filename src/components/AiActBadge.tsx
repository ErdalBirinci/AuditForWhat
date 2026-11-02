import { Bot } from "lucide-react";
import type { T } from "../i18n";
import { StatusChip } from "./ui";

/**
 * Article 50 transparency marker, set as a proper mark rather than a label.
 *
 * The flag is drawn rather than shipped as an image: it is twelve stars, the
 * geometry is public, and a vector built here stays sharp at any size and
 * costs nothing to download. The stars are all upright — on the real flag they
 * are not rotated toward the centre, which is the detail everyone gets wrong.
 */

const CX = 30;
const CY = 20;
const RING = 11.6;
const OUTER = 2.75;
const INNER = 1.15;

function starAt(cx: number, cy: number): string {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? OUTER : INNER;
    const angle = ((i * 36 - 90) * Math.PI) / 180;
    points.push(
      `${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`,
    );
  }
  return points.join(" ");
}

const STARS = Array.from({ length: 12 }, (_, index) => {
  const angle = ((index * 30 - 90) * Math.PI) / 180;
  return starAt(CX + RING * Math.cos(angle), CY + RING * Math.sin(angle));
});

export function AiActBadge({
  disclosurePresent,
  surfaceCount,
  t,
}: {
  disclosurePresent: boolean;
  surfaceCount: number;
  t: T;
}) {
  return (
    <div className="flex items-start gap-3.5 rounded-[var(--r-control)] border border-line-soft bg-surface-2 px-4 py-3.5">
      <svg
        viewBox="0 0 60 40"
        width={44}
        height={29.4}
        aria-hidden
        focusable="false"
        className="mt-0.5 shrink-0 rounded-[4px] shadow-[inset_0_0_0_1px_rgba(255,255,255,.14)]"
      >
        <rect width="60" height="40" fill="#003399" />
        {STARS.map((points) => (
          <polygon key={points} points={points} fill="#FFCC00" />
        ))}
      </svg>

      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold tracking-[0.01em] text-ink">
          <Bot size={13} strokeWidth={1.9} aria-hidden />
          {t("aiact.badgeTitle")}
        </p>
        <p className="mt-0.5 text-[12px] leading-snug text-ink-2">
          {t("aiact.badgeArticle")}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StatusChip
            ok={disclosurePresent}
            yes={t("aiact.disclosurePresent")}
            no={t("aiact.disclosureAbsent")}
          />
          <span className="text-[11.5px] text-ink-3">
            {surfaceCount} {t("aiact.surfaces")}
          </span>
        </div>
      </div>
    </div>
  );
}
