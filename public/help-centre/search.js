/*
 * The help centre's live search: matching articles drop down under the search
 * box while someone types. The Worker finds and renders them
 * (src/worker/help-centre/search-suggestions.tsx); this script fetches them
 * and handles the keys. Arrow keys move through the matches, Enter opens one,
 * Escape clears the box. Without JavaScript, or with no match chosen, Enter
 * opens the results page.
 */
(function startLiveSearch() {
  "use strict";

  /** How long to wait after a key press before searching. */
  var TYPING_PAUSE_MS = 150;

  function wireSearch(form) {
    var input = form.querySelector("[data-search-input]");
    var clearButton = form.querySelector("[data-search-clear]");
    var panel = form.querySelector("[data-search-panel]");
    var status = form.querySelector("[data-search-status]");
    var list = form.querySelector("[data-search-list]");
    var minLength = Number(form.getAttribute("data-min-length"));

    var timer = 0;
    var request = null;
    var activeIndex = -1;

    function options() {
      return Array.from(list.querySelectorAll("[role=option]"));
    }

    function showPanel(open) {
      panel.hidden = !open;
      input.setAttribute("aria-expanded", String(open));
    }

    function setActive(index) {
      var all = options();
      all.forEach(function mark(option, optionIndex) {
        option.setAttribute("aria-selected", String(optionIndex === index));
      });
      activeIndex = index;
      if (index === -1) {
        input.removeAttribute("aria-activedescendant");
        return;
      }
      input.setAttribute("aria-activedescendant", all[index].id);
      all[index].scrollIntoView({ block: "nearest" });
    }

    function stopSearching() {
      window.clearTimeout(timer);
      if (request) {
        request.abort();
        request = null;
      }
    }

    function showSuggestions(html) {
      list.innerHTML = html;
      options().forEach(function giveId(option, index) {
        option.id = list.id + "-" + index;
      });
      status.textContent = list.firstElementChild.getAttribute("data-search-status-text");
    }

    async function search(query) {
      var thisRequest = new AbortController();
      request = thisRequest;
      try {
        var url = form.getAttribute("data-suggestions-url") + "?q=" + encodeURIComponent(query);
        var response = await fetch(url, { signal: thisRequest.signal });
        if (!response.ok) {
          throw new Error("Search answered " + response.status);
        }
        var html = await response.text();
        if (request === thisRequest) {
          showSuggestions(html);
        }
      } catch {
        // A newer key press stopped this search: its own answer is on the way.
        if (request === thisRequest) {
          status.textContent = form.getAttribute("data-failed");
        }
      }
    }

    function update() {
      var query = input.value.trim();
      stopSearching();
      clearButton.hidden = input.value === "";
      list.replaceChildren();
      setActive(-1);
      if (query.length < minLength) {
        showPanel(false);
        return;
      }
      status.textContent = form.getAttribute("data-searching");
      showPanel(true);
      timer = window.setTimeout(search, TYPING_PAUSE_MS, query);
    }

    function clear() {
      input.value = "";
      update();
      input.focus();
    }

    input.addEventListener("input", update);
    input.addEventListener("focus", function reopen() {
      if (list.childElementCount > 0) {
        showPanel(true);
      }
    });
    input.addEventListener("keydown", function onKey(event) {
      // Enter, arrows and Escape while composing (Japanese, Chinese…) belong to the keyboard.
      if (event.isComposing) {
        return;
      }
      var all = options();
      if (event.key === "ArrowDown" && all.length > 0) {
        event.preventDefault();
        setActive((activeIndex + 1) % all.length);
      } else if (event.key === "ArrowUp" && all.length > 0) {
        event.preventDefault();
        setActive(activeIndex <= 0 ? all.length - 1 : activeIndex - 1);
      } else if (event.key === "Enter" && activeIndex !== -1) {
        event.preventDefault();
        all[activeIndex].click();
      } else if (event.key === "Escape") {
        event.preventDefault();
        clear();
      }
    });
    clearButton.addEventListener("click", clear);
    clearButton.hidden = input.value === "";

    // Leaving the box closes the matches and keeps what was typed.
    document.addEventListener("click", function closeOnClickOutside(event) {
      if (!form.contains(event.target)) {
        showPanel(false);
      }
    });
    form.addEventListener("focusout", function closeOnTabAway(event) {
      if (event.relatedTarget && !form.contains(event.relatedTarget)) {
        showPanel(false);
      }
    });
  }

  document.querySelectorAll("[data-live-search]").forEach(wireSearch);
})();
