/*
 * The help centre's image viewer: an article's images open full screen, like
 * the dashboard's MediaViewer. The Worker renders the viewer's markup and
 * strings (src/worker/help-centre/image-viewer.tsx); this script only opens
 * it, moves between the images and closes it. Without JavaScript, the images
 * simply stay in the article.
 */
(function startImageViewer() {
  "use strict";

  /** How far a finger must travel sideways before a swipe moves to the next image. */
  var SWIPE_DISTANCE_PX = 50;

  var viewer = document.querySelector("[data-viewer]");
  var gallery = document.querySelector("[data-viewer-gallery]");
  if (!viewer || !gallery) {
    return;
  }
  var openers = gallery.querySelectorAll("[data-viewer-index]");
  if (openers.length === 0) {
    return;
  }

  var caption = viewer.querySelector("[data-viewer-caption]");
  var counter = viewer.querySelector("[data-viewer-counter]");
  var image = viewer.querySelector("[data-viewer-image]");
  var error = viewer.querySelector("[data-viewer-error]");
  var loading = viewer.querySelector("[data-viewer-loading]");
  var arrows = viewer.querySelector("[data-viewer-arrows]");
  var stage = viewer.querySelector("[data-viewer-stage]");
  var closeButton = viewer.querySelector("[data-viewer-close]");
  var current = 0;
  var swipeStartX = null;

  /** The article's image inside an opener. */
  function imageOf(index) {
    return openers[index].querySelector("img");
  }

  /** An image's alt text is its caption; without one it is just "Image". */
  function captionOf(index) {
    var alt = imageOf(index).getAttribute("alt") || "";
    if (alt.trim() === "") {
      return viewer.getAttribute("data-untitled");
    }
    return alt;
  }

  /** "2 of 3", only when there is more than one image. */
  function counterText(index) {
    if (openers.length < 2) {
      return "";
    }
    return viewer
      .getAttribute("data-counter")
      .replace("{{current}}", String(index + 1))
      .replace("{{total}}", String(openers.length));
  }

  function show(index) {
    current = index;
    var source = imageOf(index);
    caption.textContent = captionOf(index);
    counter.textContent = counterText(index);
    viewer.setAttribute("aria-label", captionOf(index));
    error.hidden = true;
    loading.hidden = false;
    image.hidden = false;
    image.alt = source.getAttribute("alt") || "";
    image.src = source.getAttribute("src") || "";
  }

  /** The previous or next image, going round from the last to the first and back. */
  function move(step) {
    if (openers.length < 2) {
      return;
    }
    show((current + step + openers.length) % openers.length);
  }

  function open(index) {
    arrows.hidden = openers.length < 2;
    show(index);
    viewer.showModal();
    closeButton.focus();
  }

  image.addEventListener("load", function hideLoading() {
    loading.hidden = true;
  });
  image.addEventListener("error", function showError() {
    loading.hidden = true;
    image.hidden = true;
    error.hidden = false;
  });

  for (var index = 0; index < openers.length; index += 1) {
    openers[index].addEventListener("click", open.bind(null, index));
  }

  closeButton.addEventListener("click", function close() {
    viewer.close();
  });
  viewer.querySelector("[data-viewer-previous]").addEventListener("click", move.bind(null, -1));
  viewer.querySelector("[data-viewer-next]").addEventListener("click", move.bind(null, 1));

  viewer.addEventListener("keydown", function moveWithArrows(event) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      move(1);
    }
  });

  /** A click on the dark space around the image closes the viewer, like a modal's backdrop. */
  stage.addEventListener("click", function closeOnBackdrop(event) {
    if (event.target === stage) {
      viewer.close();
    }
  });

  stage.addEventListener("touchstart", function startSwipe(event) {
    swipeStartX = event.touches[0].clientX;
  });
  stage.addEventListener("touchend", function endSwipe(event) {
    if (swipeStartX === null) {
      return;
    }
    var distance = event.changedTouches[0].clientX - swipeStartX;
    swipeStartX = null;
    if (distance > SWIPE_DISTANCE_PX) {
      move(-1);
    }
    if (distance < -SWIPE_DISTANCE_PX) {
      move(1);
    }
  });
})();
