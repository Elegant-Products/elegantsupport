import { useEffect, type RefObject } from "react";
import { useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { MenuIcon, X } from "lucide-react";
import { IconButton } from "../components/button";
import { useModalDialog } from "../components/modal";
import { mobileApp } from "../lib/native-app";
import { createOpenState } from "../lib/open-state";
import { SidebarContent } from "./sidebar";

/**
 * Below md the main sidebar would take a fifth of a phone screen, so the
 * navigation moves into a drawer that slides over the page from the left.
 * It shows the same SidebarContent as the sidebar, always at full width with
 * each page's title. The menu button at the left of the top bar opens it;
 * picking a page, Escape, or a tap outside closes it.
 */

const navDrawer = createOpenState();

/** Tailwind's md: from here the sidebar is back, so an open drawer closes. */
const SIDEBAR_SHOWN_QUERY = "(min-width: 48rem)";

export function NavDrawer() {
  const { t } = useTranslation();
  const isOpen = navDrawer.useIsOpen();
  const dialogProps = useModalDialog(isOpen, navDrawer.close);
  useCloseOnNavigation();
  useCloseWhenSidebarShows();
  useMenuInMobileApp(isOpen, dialogProps.ref);

  return (
    <dialog
      {...dialogProps}
      aria-label={t("nav.mainNavigation")}
      className="m-0 h-dvh max-h-none w-72 max-w-[calc(100vw-3rem)] flex-col bg-deep p-0 text-side-text backdrop:bg-backdrop open:flex md:hidden"
    >
      {isOpen ? <SidebarContent headerAction={<CloseDrawerButton />} /> : null}
    </dialog>
  );
}

function CloseDrawerButton() {
  const { t } = useTranslation();
  return (
    <IconButton label={t("nav.closeMenu")} onSidebar onClick={navDrawer.close}>
      <X className="size-4" aria-hidden="true" />
    </IconButton>
  );
}

/** Opens the drawer. Only below md, where the sidebar is hidden. */
export function NavDrawerButton() {
  const { t } = useTranslation();
  const isOpen = navDrawer.useIsOpen();

  return (
    <IconButton label={t("nav.openMenu")} size="small" aria-haspopup="dialog" aria-expanded={isOpen} className="md:hidden" onClick={navDrawer.open}>
      <MenuIcon className="size-5" aria-hidden="true" />
    </IconButton>
  );
}

/** Picking a page in the drawer takes you there and closes it. */
function useCloseOnNavigation() {
  const location = useLocation();
  useEffect(() => {
    navDrawer.close();
  }, [location.key]);
}

/** The mobile app draws the strips behind the phone's clock and home bar, so it needs to know how the open drawer looks. */
function useMenuInMobileApp(isOpen: boolean, drawer: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    if (!isOpen || !drawer.current) {
      mobileApp?.setOpenMenu(null);
      return;
    }
    mobileApp?.setOpenMenu({
      color: asRgb(getComputedStyle(drawer.current).backgroundColor),
      width: drawer.current.offsetWidth,
      backdrop: getComputedStyle(drawer.current, "::backdrop").backgroundColor,
    });
  }, [isOpen, drawer]);
}

/** The drawer's colour is mixed in oklab, which the app can't read. Painting one pixel gives it as rgb. */
function asRgb(color: string): string {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    return color;
  }
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
}

function useCloseWhenSidebarShows() {
  useEffect(() => {
    const query = window.matchMedia(SIDEBAR_SHOWN_QUERY);
    function closeIfShown() {
      if (query.matches) {
        navDrawer.close();
      }
    }
    query.addEventListener("change", closeIfShown);
    return () => query.removeEventListener("change", closeIfShown);
  }, []);
}
