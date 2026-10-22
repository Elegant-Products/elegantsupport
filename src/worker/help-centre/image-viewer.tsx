import { buttonClasses } from "../../web/components/button-classes";
import { AlertTriangle, ChevronLeft, ChevronRight, Icon, X } from "./icons";
import type { PageContext } from "./page-context";

/**
 * The article's images, opened full screen: the markup of the dashboard's
 * MediaViewer, rendered here with its strings, and driven by
 * /help-centre/viewer.js. Escape closes; ← and →, the arrow buttons or a
 * swipe move between the images; a click on the dark space around the image
 * closes it. The <dialog> keeps focus inside, makes the page behind inert,
 * and gives focus back to the image that opened it.
 */
export function ImageViewer({ page }: { page: PageContext }) {
  const { t } = page;
  const arrowClasses = buttonClasses("secondary", "default", undefined);
  return (
    <>
      <dialog
        data-viewer=""
        data-untitled={t("viewer.image")}
        data-counter={t("viewer.counter")}
        aria-label={t("viewer.label")}
        class="m-0 size-full max-h-none max-w-none border-0 bg-viewer-backdrop p-0 text-text backdrop:bg-transparent"
      >
        <div class="@container flex size-full flex-col">
          <div class="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
            <div class="flex min-w-0 flex-1 flex-col">
              <p data-viewer-caption="" class="line-clamp-2 font-medium break-words text-ink" />
              <p data-viewer-counter="" aria-live="polite" class="text-xs text-muted" />
            </div>
            <button
              type="button"
              data-viewer-close=""
              aria-label={t("viewer.close")}
              title={t("viewer.close")}
              class="relative inline-flex size-control shrink-0 items-center justify-center rounded-control text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink active:bg-line"
            >
              <Icon icon={X} className="size-4" />
            </button>
          </div>
          <div data-viewer-stage="" class="relative flex min-h-0 flex-1 items-center justify-center p-8 @max-lg:p-4">
            <div data-viewer-loading="" class="absolute inset-0 flex items-center justify-center">
              <div class="rounded-full bg-surface p-3 text-muted shadow-modal">
                <svg class="animate-spin" width="24" height="24" viewBox="0 0 24 24" fill="none" role="status" aria-label={t("common:states.loading")}>
                  <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity="0.25" stroke-width="3" />
                  <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
                </svg>
              </div>
            </div>
            <img data-viewer-image="" alt="" class="max-h-full max-w-full rounded-control object-contain" />
            <div
              data-viewer-error=""
              hidden
              role="alert"
              class="flex max-w-sm flex-col items-center gap-3 rounded-panel border border-line bg-surface p-6 text-center"
            >
              <Icon icon={AlertTriangle} className="size-5 text-danger" />
              <div class="flex flex-col gap-1">
                <p class="font-medium text-ink">{t("viewer.failed")}</p>
                <p class="text-muted">{t("viewer.failedHint")}</p>
              </div>
            </div>
            <div data-viewer-arrows="" hidden>
              <div class="absolute top-1/2 left-3 -translate-y-1/2">
                <button type="button" data-viewer-previous="" aria-label={t("viewer.previous")} title={t("viewer.previous")} class={arrowClasses}>
                  <Icon icon={ChevronLeft} className="size-4" />
                </button>
              </div>
              <div class="absolute top-1/2 right-3 -translate-y-1/2">
                <button type="button" data-viewer-next="" aria-label={t("viewer.next")} title={t("viewer.next")} class={arrowClasses}>
                  <Icon icon={ChevronRight} className="size-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </dialog>
      <script src="/help-centre/viewer.js" defer />
    </>
  );
}
