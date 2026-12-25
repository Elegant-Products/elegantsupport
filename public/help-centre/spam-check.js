/*
 * Contact us's spam check: Cloudflare Turnstile runs in a frame on the helpdesk's own
 * address (src/worker/routes/turnstile-frame.ts), which posts each token to this page.
 * This puts the newest token in the form's hidden field, and shows the frame only while the
 * reader has something to do in it, taking messages only from that
 * frame's window at its own origin. The Worker renders the empty frame with its address,
 * the field and the message kind (src/worker/help-centre/contact-page.tsx); the frame is
 * loaded here, once this listens, so no token can arrive before. Without JavaScript the
 * field stays empty, and the form is refused as not checked.
 */
(function startSpamCheck() {
  "use strict";

  var check = document.querySelector("[data-spam-check]");
  if (!check) {
    return;
  }
  var frame = check.querySelector("iframe");
  var field = check.querySelector("input[type=hidden]");
  var messageKind = check.getAttribute("data-message-kind");
  var frameUrl = check.getAttribute("data-frame-url");
  var frameOrigin = new URL(frameUrl).origin;

  /** Out of sight, the frame takes no space in the form (the classes the page starts with). */
  var hiddenClasses = check.className;
  function setVisible(visible) {
    if (visible) {
      check.className = "";
      frame.removeAttribute("tabindex");
    } else {
      check.className = hiddenClasses;
      frame.setAttribute("tabindex", "-1");
    }
  }

  /** { kind, token, visible, errorCode }: a fresh token, or null when there is none, and whether the check has something to show. */
  function isTokenMessage(data) {
    if (typeof data !== "object" || data === null) {
      return false;
    }
    var hasToken = typeof data.token === "string" || data.token === null;
    return data.kind === messageKind && hasToken;
  }

  window.addEventListener("message", function receiveToken(event) {
    var fromOurFrame = event.origin === frameOrigin && event.source === frame.contentWindow;
    if (!fromOurFrame || !isTokenMessage(event.data)) {
      return;
    }
    if (event.data.token === null) {
      field.value = "";
    } else {
      field.value = event.data.token;
    }
    setVisible(event.data.visible === true);
  });
  frame.src = frameUrl;
})();
