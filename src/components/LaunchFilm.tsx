import { useRef, useState } from "react";
import { Play } from "lucide-react";
import type { T } from "../i18n";

/**
 * The launch film, played back.
 *
 * The 120-second film sits on the dark stage the rest of the page's film
 * sections already use, framed the way the hero frames the dossier. It is not
 * preloaded: the poster is the only byte a reader pays before pressing play,
 * because a sales page must not fetch 30 MB of video for a visitor who never
 * asks for it.
 *
 * The film has no captions track of its own — it was delivered without
 * subtitles — so the play control carries its own accessible name instead of
 * pretending a caption menu exists. Nothing autoplays and nothing moves before
 * the reader presses play.
 */
const BASE = String(import.meta.env.BASE_URL);

export function LaunchFilm({ t }: { t: T }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [started, setStarted] = useState(false);

  const start = () => {
    const node = video.current;
    if (!node) return;
    setStarted(true);
    void node.play().catch(() => undefined);
  };

  return (
    <div className="pl-cinema">
      <div className="pl-cinema-stage">
        <div className="pl-cinema-frame">
          <video
            ref={video}
            className="pl-cinema-video"
            poster={`${BASE}film/auditforwhat-launch-film-poster.jpg`}
            preload="none"
            playsInline
            controls={started}
            aria-label={t("landing.launch.label")}
            onPlay={() => setStarted(true)}
          >
            <source
              src={`${BASE}film/auditforwhat-launch-film.mp4`}
              type="video/mp4"
            />
          </video>
          {!started ? (
            <button
              type="button"
              className="pl-cinema-play"
              onClick={start}
              aria-label={t("landing.launch.play")}
            >
              <span className="pl-cinema-play-pill">
                <span className="pl-cinema-play-icon" aria-hidden="true">
                  <Play size={18} fill="currentColor" />
                </span>
                {t("landing.launch.play")}
              </span>
            </button>
          ) : null}
        </div>
        <div className="pl-cinema-meta">
          <span>{t("landing.launch.metaLeft")}</span>
          <span>{t("landing.launch.metaRight")}</span>
        </div>
      </div>
    </div>
  );
}
