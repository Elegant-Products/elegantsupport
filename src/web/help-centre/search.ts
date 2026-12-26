import { searchHelpArticles, searchWords, type SearchIndexArticle, type SearchResult } from "../../shared/help-centre-search";
import { matchRanges } from "../../shared/highlight";

/**
 * The help centre's live search: matching articles drop down under the search
 * box while someone types. The articles are fetched once, as the page opens,
 * and searched here, so matches show without waiting for the server. Arrow keys
 * move through them, Enter opens one, Escape clears the box. Without JavaScript,
 * or with no match chosen, Enter opens the results page.
 *
 * The Worker renders the box, its strings and the templates for a match
 * (SearchBox in src/worker/help-centre/parts.tsx). This file is built into
 * /help-centre/search.js by scripts/help-centre-search-script.ts.
 */

const MAX_MATCHES = 8;

function find<Found extends HTMLElement>(parent: ParentNode, selector: string): Found {
  const element = parent.querySelector<Found>(selector);
  if (!element) {
    throw new Error(`The search box has no ${selector}`);
  }
  return element;
}

/** Fills in a string from the Worker, like "{count} results". */
function fillIn(text: string, name: string, value: string): string {
  return text.split(`{${name}}`).join(value);
}

function wireSearch(form: HTMLFormElement): void {
  const input = find<HTMLInputElement>(form, "[data-search-input]");
  const clearButton = find<HTMLButtonElement>(form, "[data-search-clear]");
  const panel = find(form, "[data-search-panel]");
  const status = find(form, "[data-search-status]");
  const list = find(form, "[data-search-list]");
  const matchTemplate = find<HTMLTemplateElement>(form, "[data-search-match]");
  const markTemplate = find<HTMLTemplateElement>(form, "[data-search-mark]");
  const seeAllTemplate = find<HTMLTemplateElement>(form, "[data-search-see-all]");

  let indexRequest: Promise<SearchIndexArticle[]> | null = null;
  let activeIndex = -1;

  function textFor(name: string): string {
    return form.getAttribute(`data-${name}`) ?? "";
  }

  async function fetchIndex(): Promise<SearchIndexArticle[]> {
    const response = await fetch(textFor("index-url"));
    if (!response.ok) {
      throw new Error(`The search index answered ${response.status}`);
    }
    return response.json();
  }

  /** The articles, fetched once for the page. A failed fetch is tried again on the next key press. */
  function loadIndex(): Promise<SearchIndexArticle[]> {
    if (!indexRequest) {
      indexRequest = fetchIndex();
      indexRequest.catch(() => {
        indexRequest = null;
      });
    }
    return indexRequest;
  }

  function options(): HTMLElement[] {
    return Array.from(list.querySelectorAll<HTMLElement>("[role=option]"));
  }

  function showPanel(open: boolean): void {
    panel.hidden = !open;
    input.setAttribute("aria-expanded", String(open));
  }

  function setActive(index: number): void {
    const all = options();
    all.forEach((option, optionIndex) => option.setAttribute("aria-selected", String(optionIndex === index)));
    activeIndex = index;
    if (index === -1) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    input.setAttribute("aria-activedescendant", all[index].id);
    all[index].scrollIntoView({ block: "nearest" });
  }

  function copyOf(template: HTMLTemplateElement): HTMLElement {
    return template.content.firstElementChild!.cloneNode(true) as HTMLElement;
  }

  /** Puts the text in the element, with each searched word marked. */
  function setMarkedText(element: HTMLElement, text: string, query: string): void {
    let position = 0;
    for (const [start, end] of matchRanges(text, query)) {
      const mark = copyOf(markTemplate);
      mark.textContent = text.slice(start, end);
      element.append(text.slice(position, start), mark);
      position = end;
    }
    element.append(text.slice(position));
  }

  function addOption(option: HTMLElement, href: string): void {
    option.id = `${list.id}-${list.childElementCount}`;
    option.setAttribute("href", href);
    list.append(option);
  }

  function showMatches(results: SearchResult<SearchIndexArticle>[], query: string): void {
    for (const { article, excerpt } of results.slice(0, MAX_MATCHES)) {
      const option = copyOf(matchTemplate);
      setMarkedText(find(option, "[data-match-title]"), article.title, query);
      find(option, "[data-match-collection]").textContent = article.collection;
      setMarkedText(find(option, "[data-match-excerpt]"), excerpt, query);
      addOption(option, article.url);
    }
    if (results.length > MAX_MATCHES) {
      const seeAll = copyOf(seeAllTemplate);
      seeAll.textContent = fillIn(seeAll.textContent ?? "", "count", String(results.length));
      addOption(seeAll, `${form.action}?q=${encodeURIComponent(query)}`);
    }
  }

  function statusText(count: number, query: string): string {
    if (count === 0) {
      return fillIn(textFor("no-results"), "query", query);
    }
    if (count === 1) {
      return textFor("one-result");
    }
    return fillIn(textFor("many-results"), "count", String(count));
  }

  async function update(): Promise<void> {
    const typed = input.value;
    const query = typed.trim();
    clearButton.hidden = typed === "";
    list.replaceChildren();
    setActive(-1);
    if (searchWords(query).length === 0) {
      showPanel(false);
      return;
    }
    status.textContent = textFor("searching");
    showPanel(true);

    let articles: SearchIndexArticle[];
    try {
      articles = await loadIndex();
    } catch {
      status.textContent = textFor("failed");
      return;
    }
    // Something else was typed while the articles loaded: that key press shows its own matches.
    if (input.value !== typed) {
      return;
    }
    const results = searchHelpArticles(articles, query);
    list.replaceChildren();
    status.textContent = statusText(results.length, query);
    showMatches(results, query);
  }

  function clear(): void {
    input.value = "";
    void update();
    input.focus();
  }

  input.addEventListener("input", () => void update());
  input.addEventListener("focus", () => {
    if (list.childElementCount > 0) {
      showPanel(true);
    }
  });
  input.addEventListener("keydown", (event) => {
    // Enter, arrows and Escape while composing (Japanese, Chinese…) belong to the keyboard.
    if (event.isComposing) {
      return;
    }
    const all = options();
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
  document.addEventListener("click", (event) => {
    if (!form.contains(event.target as Node)) {
      showPanel(false);
    }
  });
  form.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !form.contains(event.relatedTarget as Node)) {
      showPanel(false);
    }
  });

  // Ready before anyone types. A failure here shows only if they search.
  loadIndex().catch(() => {});
}

document.querySelectorAll<HTMLFormElement>("[data-live-search]").forEach(wireSearch);
