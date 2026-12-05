import { loadFingerprint, state } from "./update";
import {
  localStorageGet,
  localStorageSet,
  infoToast,
  successToast,
  warningToast,
  errorToast,
} from "../base";
import { get, getElement, post, whenReady } from "../util";
import { Modal } from "bootstrap";

/** Finds the song key to a given HTML element.
 * @param {HTMLElement} element an element that is part of a queue entry
 * @return {number} id of the song represented in the entry
 */
export function keyOfElement(element: Element) {
  const entry = element.closest(".queue-entry");
  if (!entry) return -1;
  const row = entry.parentElement;
  if (!row?.parentElement || state == null) return -1;
  const index = Array.from(row.parentElement.children).indexOf(row);
  return state.songQueue[index].id ?? -1;
}

/** Checks if playlist mode is enabled.
 * @return {boolean} whether playlist mode is currently enabled.
 */
export function playlistEnabled() {
  return getElement("#playlist-mode").classList.contains("icon-enabled");
}

/** Disable playlist mode by modifying the respective classes. */
export function disablePlaylistMode() {
  for (const selector of [
    "#playlist-mode",
    "#request-radio",
    "#shuffle-all",
    "#remove-all",
  ]) {
    const element = document.querySelector(selector);
    element?.classList.remove("icon-enabled");
    element?.classList.add("icon-disabled");
  }
}

/** Morph the pause button into the play button. */
export function showPlayButton() {
  getElement("#play").before(getElement("#pause"));
  setTimeout(function () {
    getElement("#play-button-container").classList.remove("morphed");
  }, 50);
}

/** Morph the play button into the pause button. */
export function showPauseButton() {
  getElement("#pause").before(getElement("#play"));
  setTimeout(function () {
    getElement("#play-button-container").classList.add("morphed");
  }, 50);
}

async function requestMusic(
  key: number | null,
  query: string,
  platform: string | unknown,
) {
  const body: Record<string, unknown> = {
    query: query,
    playlist: playlistEnabled(),
    platform: platform,
  };
  if (key !== null) {
    body["key"] = key;
  }

  if (loadFingerprint !== null) {
    body["fingerprint"] = await loadFingerprint;
  }

  infoToast("searching...", '"' + query + '"');
  const musicInput = getElement<HTMLInputElement>("#music-input");
  musicInput.value = "";
  musicInput.dispatchEvent(new Event("change", { bubbles: true }));
  disablePlaylistMode();
  post(urls["musiq"]["request-music"], body)
    .then(function (response) {
      successToast(response.message, '"' + query + '"');
      localStorageSet("vote-" + response.key, "1", 1);
    })
    .catch((error) => errorToast(error.message, '"' + query + '"'));
}

/** Request an archived music item.
 * @param {number} key the database key of the archived item
 * @param {string} query the query that lead to this entry
 * @param {string} platform the platform the music should be played from
 */
export function requestArchivedMusic(
  key: number,
  query: string,
  platform: string | unknown = localStorageGet("platform"),
) {
  if (key == -1) requestMusic(null, query, platform);
  else requestMusic(key, query, platform);
}

/** Request a new music item.
 * @param {string} query the query that is searched for
 * @param {string} platform the platform the music should be played from
 */
export function requestNewMusic(
  query: string,
  platform: string | unknown = localStorageGet("platform"),
) {
  if (query.trim() === "") return;
  requestMusic(null, query, platform);
}

/** Shows a modal with additional information for a song.
 * @param {HTMLElement} element the element that info should be shown about
 * @param {string} duration the duration of the song
 * @param {string} url the external url that will be linked in the modal
 */
function showTitleModal(element: HTMLElement, duration: string, url: string) {
  const contents = Array.from(element.childNodes);
  const modalText = getElement("#title-modal .modal-text");
  const modalContents = [];
  if (contents.length > 1) {
    const artist = document.createElement("strong");
    artist.textContent = contents[0].textContent;
    modalContents.push(artist);
    // cut the character that connects artist and title
    const title = document.createElement("span");
    title.textContent = (contents[1].textContent ?? "").substring(3);
    modalContents.push(title);
  } else {
    const title = document.createElement("span");
    title.textContent = contents[0].textContent;
    modalContents.push(title);
  }
  const songDuration = document.createElement("span");
  songDuration.textContent = duration;
  modalContents.push(songDuration);
  modalText.replaceChildren(...modalContents);
  getElement<HTMLAnchorElement>("#external-link").href = url;
  Modal.getOrCreateInstance(getElement("#title-modal")).show();
}

/** Adds handlers for all buttons. */
export function onReady() {
  getElement("#playlist-mode").addEventListener("click", function () {
    if (this.classList.contains("icon-disabled")) {
      this.classList.remove("icon-disabled");
      this.classList.add("icon-enabled");
      for (const selector of [
        "#request-radio",
        "#shuffle-all",
        "#remove-all",
      ]) {
        const element = document.querySelector(selector);
        element?.classList.remove("icon-disabled");
        element?.classList.add("icon-enabled");
      }
      warningToast("Use this power wisely");
    } else {
      disablePlaylistMode();
    }
  });
  // the key of the song that was suggested via random suggest
  let randomKey = -1;
  getElement("#random-suggestion").addEventListener("click", function () {
    get(urls["musiq"]["random-suggestion"], {
      playlist: playlistEnabled(),
    })
      .then(function (response) {
        const input = getElement<HTMLInputElement>("#music-input");
        input.value = response.suggestion;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        randomKey = response.key;
        // morph search icon into go icon to indicate the absence of search
        getElement("#request-archived-music").before(
          getElement("#request-new-music"),
        );
        // wait until the change was applied, then initiate the animation
        setTimeout(function () {
          getElement("#request-button-container").classList.add("morphed");
        }, 50);
      })
      .catch((error) => errorToast(error.message));
  });

  /** Morph the go icon into the search icon. */
  function showSearchIcon() {
    // change back to the search icon when the user focuses the input field
    getElement("#request-new-music").before(
      getElement("#request-archived-music"),
    );
    // wait until the change was applied, then initiate the animation
    setTimeout(function () {
      getElement("#request-button-container").classList.remove("morphed");
    }, 50);
  }

  getElement("#request-new-music").addEventListener("click", function () {
    requestNewMusic(getElement<HTMLInputElement>("#music-input").value);
  });
  getElement("#request-archived-music").addEventListener("click", function () {
    requestArchivedMusic(
      randomKey,
      getElement<HTMLInputElement>("#music-input").value,
    );
    showSearchIcon();
  });
  getElement<HTMLInputElement>("#music-input").addEventListener(
    "focus",
    function () {
      showSearchIcon();
      const contentLength = this.value.length;
      this.setSelectionRange(contentLength, contentLength);
    },
  );
  getElement("#clearbutton").addEventListener("click", function () {
    // prevent scroll on focus, otherwise the page
    // "overscrolls" to the right afterwards.
    const input = this.previousElementSibling as HTMLInputElement;
    input.value = "";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.focus({ preventScroll: true });
  });
  const musicInput = getElement<HTMLInputElement>("#music-input");
  for (const event of ["change", "input", "copy", "paste", "cut"]) {
    musicInput.addEventListener(event, function (this: HTMLInputElement) {
      const icon = this.nextElementSibling as HTMLElement;
      if (!this.value) {
        icon.style.opacity = "0";
      } else {
        icon.style.opacity = "1";
      }
    });
  }
  musicInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      requestArchivedMusic(randomKey, musicInput.value);
    } else {
      // another key was pressed -> the input changed,
      // clear the stored key from random suggestion
      randomKey = -1;
    }
  });

  // info popup for the current song
  getElement("#current-song-title").addEventListener("click", function () {
    if (!state || state.currentSong == null) {
      return;
    }
    const url = state.currentSong.externalUrl;
    const duration = state.currentSong.durationFormatted;
    showTitleModal(this, duration, url);
  });

  getElement<HTMLInputElement>("#volume-slider").addEventListener(
    "change",
    function () {
      post(urls["musiq"]["set-volume"], {
        value: this.value,
      }).catch((error) => errorToast(error.message));
    },
  );
  document
    .querySelector("#shuffle-all")
    ?.addEventListener("click", function () {
      if (!playlistEnabled()) {
        warningToast("Please enable playlists to use this");
        return;
      }
      post(urls["musiq"]["shuffle-all"])
        .then(function (response) {
          successToast(response);
        })
        .catch((error) => errorToast(error.message));
      disablePlaylistMode();
    });
  document.querySelector("#remove-all")?.addEventListener("click", function () {
    if (!playlistEnabled()) {
      warningToast("Please enable playlists to use this");
      return;
    }
    post(urls["musiq"]["remove-all"])
      .then(function (response) {
        successToast(response);
      })
      .catch((error) => errorToast(error.message));
    disablePlaylistMode();
  });

  // info popups for songs with long text
  getElement("#song-queue").addEventListener("click", function (e) {
    const target = (e.target as Element).closest<HTMLElement>(".queue-title");
    if (!target) return;
    const row = target.closest(".queue-entry")?.parentElement;
    if (!row?.parentElement || !state) return;
    const index = Array.from(row.parentElement.children).indexOf(row);
    const url = state.songQueue[index].externalUrl ?? "";
    const duration = state.songQueue[index].durationFormatted ?? "";
    showTitleModal(target, duration, url);
  });
  // close modals on click
  getElement("#title-modal .modal-content").addEventListener(
    "click",
    function () {
      Modal.getOrCreateInstance(getElement("#title-modal")).hide();
    },
  );
}

whenReady(() => {
  if (!window.location.pathname.endsWith("musiq/")) {
    return;
  }
  onReady();
});
