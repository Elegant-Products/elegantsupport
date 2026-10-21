import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router";

/**
 * Opens a screen's create dialog when the URL ends in ?new=1 (the command
 * palette's "New tag", "Invite teammate"…), then takes the parameter out of
 * the URL so a reload or Back doesn't open it again.
 */
export function useOpenOnNewParam(open: () => void): void {
  const [searchParams, setSearchParams] = useSearchParams();
  const wantsNew = searchParams.get("new") === "1";
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  });

  useEffect(() => {
    if (!wantsNew) {
      return;
    }
    openRef.current();
    setSearchParams(
      (params) => {
        params.delete("new");
        return params;
      },
      { replace: true },
    );
  }, [wantsNew, setSearchParams]);
}
