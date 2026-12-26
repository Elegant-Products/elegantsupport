/*
 * The help centre's video player: a video in an article opens in a dialog and
 * plays there. The Worker renders the dialog and its strings
 * (src/worker/help-centre/video-player.tsx); this script opens it, and removes
 * the player when it closes, so the video stops. Without JavaScript, a video
 * is a link to YouTube.
 */
(function startVideoPlayer() {
  "use strict";

  var dialog = document.querySelector("[data-video-player]");
  var videos = document.querySelectorAll("[data-video-player-url]");
  if (!dialog || videos.length === 0) {
    return;
  }

  var titleLine = dialog.querySelector("[data-video-title]");
  var stage = dialog.querySelector("[data-video-stage]");
  var closeButton = dialog.querySelector("[data-video-close]");

  function play(video) {
    var title = video.getAttribute("data-video-title-text") || dialog.getAttribute("data-untitled");
    var player = document.createElement("iframe");
    player.src = video.getAttribute("data-video-player-url");
    player.title = title;
    player.allow = "autoplay; encrypted-media; picture-in-picture";
    player.referrerPolicy = "strict-origin-when-cross-origin";
    player.allowFullscreen = true;
    titleLine.textContent = title;
    stage.replaceChildren(player);
    dialog.showModal();
    closeButton.focus();
  }

  videos.forEach(function openOnClick(video) {
    video.addEventListener("click", function open(event) {
      // A click that asks for a new tab or window still gets the YouTube page.
      if (event.metaKey || event.ctrlKey || event.shiftKey) {
        return;
      }
      event.preventDefault();
      play(video);
    });
  });

  closeButton.addEventListener("click", function close() {
    dialog.close();
  });
  dialog.addEventListener("click", function closeOnBackdrop(event) {
    if (event.target === dialog) {
      dialog.close();
    }
  });
  dialog.addEventListener("close", function stopVideo() {
    stage.replaceChildren();
  });
})();
