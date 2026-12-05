import {
  requestNewMusic,
  requestArchivedMusic,
  playlistEnabled,
} from "./buttons";
import { getElement, whenReady } from "../util";

// core.musiq.suggestions.SuggestionResult
interface Suggestion {
  key: number | string;
  value: string;
  type: string;
  counter?: number;
  durationFormatted?: string;
  confusable?: boolean;
}

/** Add autocomplete handler. */
export function onReady() {
  const input = getElement<HTMLInputElement>(".autocomplete");
  const card = getElement<HTMLElement>("#music-input-card");
  const currentSongCard = getElement<HTMLElement>("#current-song-card");
  if (input.dataset.autocompleteReady) {
    return;
  }
  input.dataset.autocompleteReady = "true";

  const menu = document.createElement("ul");
  menu.className = "autocomplete-dropdown";
  menu.hidden = true;
  card.appendChild(menu);

  let timer: number;
  let requestId = 0;
  const items = new WeakMap<HTMLLIElement, Suggestion>();

  function closeMenu() {
    menu.hidden = true;
  }

  function renderItem(item: Suggestion) {
    const li = document.createElement("li");
    li.className = "autocomplete-item";
    items.set(li, item);

    if (item.type == "search") {
      const div = document.createElement("div");
      const term = document.createElement("span");
      term.textContent = item.value;
      const additional = document.createElement("span");
      additional.className = "additional-keywords";
      additional.textContent = ADDITIONAL_KEYWORDS;
      const forbidden = document.createElement("span");
      forbidden.className = "forbidden-keywords";
      forbidden.textContent = FORBIDDEN_KEYWORDS.split(/[\s,]+/).join(" ");
      div.append(
        icon("fas fa-search suggestion-type"),
        term,
        additional,
        forbidden,
      );
      li.appendChild(div);
      return li;
    }

    if (item.type == "error") {
      const div = document.createElement("div");
      const text = document.createElement("em");
      text.textContent = "nothing found";
      div.append(icon("fas fa-question suggestion-type"), text);
      li.appendChild(div);
      return li;
    }

    const suggestionIcon = icon("suggestion-type " + item.type);
    if (item.type.startsWith("local")) {
      suggestionIcon.classList.add("fas", "fa-hdd");
    } else if (item.type.startsWith("youtube")) {
      suggestionIcon.classList.add("fab", "fa-youtube");
    } else if (item.type.startsWith("spotify")) {
      suggestionIcon.classList.add("fab", "fa-spotify");
    } else if (item.type.startsWith("jamendo")) {
      suggestionIcon.classList.add("fas", "fa-jamendo");
    } else if (item.type.startsWith("playlog")) {
      suggestionIcon.classList.add("fas", "fa-wrench");
    }

    const div = document.createElement("div");
    if (item.type.endsWith("placeholder")) {
      const placeholder = document.createElement("span");
      placeholder.className = "placeholder";
      placeholder.style.width = 30 + Math.random() * 50 + "%";
      placeholder.style.animationDelay = Math.random() * -10 - 60 + "s";
      div.style.width = "100%";
      div.append(suggestionIcon, placeholder);
    } else {
      div.textContent = item.value;
      div.prepend(suggestionIcon);
    }
    li.appendChild(div);

    let infoText = "";
    if (item.confusable && item.durationFormatted !== undefined) {
      infoText += "[" + item.durationFormatted + "] ";
    }
    if (item.counter !== undefined) {
      infoText += "(" + item.counter + ")";
    }
    const info = document.createElement("div");
    info.className = "autocomplete-info";
    info.textContent = infoText;
    if (item.type.endsWith("online")) {
      info.classList.add("suggestion-inserter");
      info.appendChild(icon("fas fa-reply insert-icon"));
    }
    li.appendChild(info);
    return li;
  }

  function icon(className: string) {
    const element = document.createElement("i");
    element.className = className;
    return element;
  }

  function show(suggestions: Suggestion[]) {
    menu.replaceChildren(...suggestions.map(renderItem));
    menu.hidden = false;
    positionMenu();
  }

  function positionMenu() {
    if (!input || !card || !currentSongCard) return;
    const inputRect = input.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    menu.style.width = currentSongCard.getBoundingClientRect().width + "px";
    menu.style.left = "0px";
    menu.style.top = inputRect.bottom - cardRect.top - card.clientTop + "px";
  }

  function search(query: string) {
    if (!query.trim()) {
      ++requestId;
      closeMenu();
      return;
    }

    const id = ++requestId;
    const searchEntry: Suggestion = {
      key: -1,
      value: query,
      type: "search",
    };
    const placeholders: Suggestion[] = [];
    let count = 0;
    const counts = {
      youtube: YOUTUBE_SUGGESTIONS,
      spotify: SPOTIFY_SUGGESTIONS,
      jamendo: JAMENDO_SUGGESTIONS,
    } as const;
    for (const [platform, platformCount] of Object.entries(counts)) {
      count += platformCount;
      for (let i = 0; i < platformCount; i++) {
        placeholders.push({
          key: -1,
          value: "...",
          type: platform + "-placeholder",
        });
      }
    }

    let firstResponse = true;
    let offline: Suggestion[] = [];
    let online: Suggestion[] = [];
    show([searchEntry, ...placeholders]);

    function fetchSuggestions(endpoint: string) {
      const url = new URL(endpoint, window.location.href);
      url.searchParams.set("term", query);
      url.searchParams.set("playlist", String(playlistEnabled()));
      return fetch(url.toString()).then((response) => {
        if (!response.ok) {
          throw new Error("Suggestion request failed: " + response.status);
        }
        return response.json();
      });
    }

    fetchSuggestions(urls["musiq"]["offline-suggestions"])
      .then((suggestions: Suggestion[]) => {
        if (id != requestId) return;
        if (firstResponse) {
          firstResponse = false;
          offline = suggestions;
          show([searchEntry, ...placeholders, ...offline]);
        } else {
          show([...online, ...suggestions]);
        }
      })
      .catch((error) => console.error(error));

    fetchSuggestions(urls["musiq"]["online-suggestions"])
      .then((suggestions: Suggestion[]) => {
        if (id != requestId) return;
        // Ensure that the suggestion contains as many entries
        // as there were placeholders.
        // This prevents content changes before user input.
        while (suggestions.length < count) {
          suggestions.push({ key: -1, value: "...", type: "error" });
        }
        if (firstResponse) {
          firstResponse = false;
          online = [searchEntry, ...suggestions];
          show(online);
        } else {
          show([searchEntry, ...suggestions, ...offline]);
        }
      })
      .catch((error) => console.error(error));
  }

  function select(item: Suggestion) {
    if (item.type == "search") {
      requestNewMusic(item.value);
    } else if (item.type == "error") {
      return;
    } else if (item.type == "youtube-online") {
      requestNewMusic(item.value, "youtube");
    } else if (item.type == "spotify-online") {
      if (typeof item.key !== "string") {
        throw new Error(`key not a url for spotify online suggestion: ${item}`);
      }
      requestNewMusic(item.key, "spotify");
    } else if (item.type == "jamendo-online") {
      requestNewMusic(item.value, "jamendo");
    } else {
      if (typeof item.key !== "number") {
        throw new Error(`key not a number for offline suggestion: ${item}`);
      }
      requestArchivedMusic(item.key, item.value);
    }
  }

  input.addEventListener("input", () => {
    window.clearTimeout(timer);
    if (!input.value.trim()) {
      ++requestId;
      closeMenu();
    } else {
      timer = window.setTimeout(() => search(input.value), 300);
    }
  });

  input.addEventListener("blur", () => window.setTimeout(closeMenu, 0));
  menu.addEventListener("mousedown", (event) => {
    if ((event.target as Element).closest("li")) event.preventDefault();
  });
  menu.addEventListener("click", (event) => {
    const li = (event.target as Element).closest<HTMLLIElement>("li");
    const item = li && items.get(li);
    if (!item || item.type.endsWith("placeholder")) return;
    if (
      (event.target as Element).parentElement?.closest(".suggestion-inserter")
    ) {
      input.value = item.value;
    } else {
      select(item);
    }
    closeMenu();
  });

  document.addEventListener("mousedown", (event) => {
    if (!card.contains(event.target as Node)) closeMenu();
  });
}

function initialize() {
  if (window.location.pathname.endsWith("musiq/")) onReady();
}

whenReady(initialize);
