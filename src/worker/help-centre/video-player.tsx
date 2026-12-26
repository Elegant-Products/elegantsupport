import { Icon, X } from "./icons";
import type { PageContext } from "./page-context";

/**
 * Plays an article's videos in a dialog, driven by /help-centre/video.js. The
 * player only exists while the dialog is open, so closing it (the button,
 * Escape or a click outside) stops the video.
 */
export function VideoPlayer({ page }: { page: PageContext }) {
  const { t } = page;
  return (
    <>
      <dialog
        data-video-player=""
        data-untitled={t("video.untitled")}
        aria-label={t("video.label")}
        class="m-auto w-[min(60rem,calc(100vw-2rem))] max-w-none overflow-hidden rounded-panel border border-line bg-surface p-0 text-text shadow-modal backdrop:bg-viewer-backdrop"
      >
        <div class="flex items-center gap-3 px-4 py-2.5">
          <p data-video-title="" class="min-w-0 flex-1 font-medium break-words text-ink" />
          <button
            type="button"
            data-video-close=""
            aria-label={t("video.close")}
            title={t("video.close")}
            class="relative inline-flex size-control shrink-0 items-center justify-center rounded-control text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink active:bg-line"
          >
            <Icon icon={X} className="size-4" />
          </button>
        </div>
        <div data-video-stage="" class="aspect-video w-full bg-black [&>iframe]:size-full [&>iframe]:border-0" />
      </dialog>
      <script src="/help-centre/video.js" defer />
    </>
  );
}
