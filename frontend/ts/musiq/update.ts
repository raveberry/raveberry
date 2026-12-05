import {
  localStorageGet,
  localStorageSet,
  registerSpecificState,
} from "../base";
import { showPlayButton, showPauseButton } from "./buttons";
import { syncAudioStream } from "./audio";
import { whenReady, post, getElement } from "../util";

export let state: MusiqState | null = null;
export let loadFingerprint: Promise<string> | null = null;

let animationInProgress = false;

const downloadSvg = `
<svg version="1.1" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
 <g>
  <path d="m41.5 8v40h-16.5l25 25 25-25h-16.5v-40z"/>
  <rect x="17.5" y="86.5" width="65" height="8.5"/>
 </g>
</svg>`;

function assertColorIndication(
  song: Song,
): asserts song is Song &
  Required<
    Pick<Song, "requestedBy" | "requesterVote" | "upvotes" | "downvotes">
  > {
  if (
    song.requestedBy === undefined ||
    song.requesterVote === undefined ||
    song.upvotes === undefined ||
    song.downvotes === undefined
  ) {
    throw new Error("Song is missing color-indication data");
  }
}

/** Clear any stored state. */
export function clearState() {
  state = null;
}

/** Update the musiq state.
 * @param {Object} newState an object containing all state information */
export async function updateState(newState: AppState) {
  if (!newState.musiq) {
    // this state is not meant for a musiq update
    return;
  }
  const musiqState = newState.musiq;
  const oldState = state === null ? null : structuredClone(state);
  state = musiqState;

  if (
    musiqState.fraudPrevention &&
    musiqState.fraudPrevention != "None" &&
    musiqState.fraudPrevention != oldState?.fraudPrevention
  ) {
    if (
      musiqState.fraudPrevention.toLowerCase().includes("fingerprint") &&
      loadFingerprint == null
    ) {
      loadFingerprint = import("@fingerprintjs/fingerprintjs")
        .then((FingerprintJS) => FingerprintJS.load({ monitoring: false }))
        .then((fp) => fp.get())
        .then((result) => result.visitorId);
    }

    function syncVotes(fingerprint: string | null = null) {
      // get all cast votes from the local storage, honoring expiry
      const votes = Object.fromEntries(
        Object.keys({ ...localStorage })
          .filter((key) => key.startsWith("vote-"))
          .flatMap((key) => {
            const value = localStorageGet(key);
            return localStorage.getItem(key) === null
              ? []
              : [[key.substring("vote-".length), value]];
          }),
      );
      // send them to the server to sync client and server vote state
      const body = {
        votes: JSON.stringify(votes),
        color: localStorageGet("userColor"),
        ...(fingerprint ? { fingerprint } : {}),
      };
      post(urls["musiq"]["sync-votes"], body).then(function (response) {
        // overwrite client state with that from the server
        const currentState = state;
        if (!currentState) return;
        for (const [key, value] of Object.entries(response.votes)) {
          // only store positive integer keys and values in {-1, 0, 1}
          if (
            /^\d+$/.test(key) &&
            typeof value === "string" &&
            ["-1", "0", "1"].includes(value)
          ) {
            localStorageSet("vote-" + key, value, 1);
          }
          // only updating the keys sent from the server leads to a problem where
          // votes for songs not in the server list might still have client-side votes
          // but server side neutral state.
          // A solution would be to iterate through the queue/storage and delete the vote for every song
          // that is not in the server list.
          // This happens rarely enough(?) that I don't care.
        }
        // update button state due to changed localstorage
        const currentSong = currentState.currentSong;
        if (currentSong !== null) {
          updateButtonState(null, currentSong.queueKey);
        }
        document.querySelectorAll("#song-queue>li").forEach((li, index) => {
          updateButtonState(li, currentState.songQueue[index].id);
        });

        const userColor =
          document.querySelector<HTMLInputElement>("#user-color");
        if (userColor) userColor.value = response.color;
        localStorageSet("userColor", response.color, 1);
      });
    }

    if (loadFingerprint !== null) {
      syncVotes(await loadFingerprint);
    } else {
      syncVotes();
    }
  }

  if (newState.playbackError) {
    getElement<HTMLElement>("#current-song-title").style.color = "var(--red)";
  } else {
    getElement<HTMLElement>("#current-song-title").style.color =
      "var(--normal-text)";
  }

  const currentSong = newState.musiq.currentSong;
  if (currentSong == null) {
    const title = getElement("#current-song-title");
    const emptyTitle = document.createElement("em");
    emptyTitle.textContent = "Currently Empty";
    title.replaceChildren(emptyTitle);
    title.dispatchEvent(new Event("change", { bubbles: true }));
    const currentSongCard = getElement("#current-song");
    currentSongCard.classList.remove("present");
    currentSongCard.classList.add("empty");

    document
      .querySelectorAll("#song-votes .vote-down, #song-votes .vote-up")
      .forEach((button) => button.classList.remove("pressed"));
    getElement("#current-song-votes").textContent = "0";

    const progressBar = getElement<HTMLElement>("#progress-bar");
    progressBar.style.transition = "none";
    progressBar.style.width = "0%";
    // Trigger a reflow, flushing the CSS changes
    void progressBar.offsetHeight;

    showPlayButton();
  } else {
    if (
      oldState == null ||
      oldState.currentSong == null ||
      oldState.currentSong.id != currentSong.id
    ) {
      // only update the current song title if it changed,
      // so the marquee effect does not reset
      const title = getElement("#current-song-title");
      insertDisplayName(title, currentSong);
      title.dispatchEvent(new Event("change", { bubbles: true }));
    }

    updateButtonState(null, currentSong.queueKey);

    getElement("#current-song-votes").textContent = String(currentSong.votes);

    if (COLOR_INDICATION) {
      assertColorIndication(currentSong);
      const upvoteIndicators = getElement("#current-song-upvote-indicators");
      const downvoteIndicators = getElement(
        "#current-song-downvote-indicators",
      );
      upvoteIndicators.replaceChildren();
      downvoteIndicators.replaceChildren();
      if (currentSong.requestedBy !== null) {
        const requesterVoteIndicator = document.createElement("i");
        requesterVoteIndicator.classList.add("fas");
        requesterVoteIndicator.style.color = currentSong.requestedBy;
        requesterVoteIndicator.style.fontSize = "medium";
        if (currentSong.requesterVote >= 0) {
          if (currentSong.requesterVote > 0) {
            requesterVoteIndicator.classList.add("fa-chevron-circle-up");
          } else {
            requesterVoteIndicator.classList.add("fa-minus-circle");
          }
          upvoteIndicators.append(requesterVoteIndicator);
        } else {
          requesterVoteIndicator.classList.add("fa-chevron-circle-down");
          downvoteIndicators.append(requesterVoteIndicator);
        }
      }
      for (const color of currentSong.upvotes) {
        const indicator = document.createElement("i");
        indicator.classList.add("fas", "fa-chevron-circle-up");
        indicator.style.color = color;
        upvoteIndicators.append(indicator);
      }
      for (const color of currentSong.downvotes) {
        const indicator = document.createElement("i");
        indicator.classList.add("fas", "fa-chevron-circle-down");
        indicator.style.color = color;
        downvoteIndicators.append(indicator);
      }
    }

    const progressBar = getElement<HTMLElement>("#progress-bar");
    progressBar.style.transition = "none";
    progressBar.style.width = musiqState.progress + "%";
    // Trigger a reflow, flushing the CSS changes
    void progressBar.offsetHeight;

    if (musiqState.paused) {
      showPlayButton();
    } else {
      showPauseButton();

      const duration = currentSong.duration;

      const played = (musiqState.progress / 100) * duration;
      const left = duration - played;

      progressBar.style.transition = "width " + left + "s linear";
      progressBar.style.width = "100%";
    }
  }

  if (musiqState.shuffle) {
    document.querySelector("#set-shuffle")?.classList.add("icon-enabled");
    document.querySelector("#set-shuffle")?.classList.remove("icon-disabled");
  } else {
    document.querySelector("#set-shuffle")?.classList.remove("icon-enabled");
    document.querySelector("#set-shuffle")?.classList.add("icon-disabled");
  }
  if (musiqState.repeat) {
    getElement("#set-repeat").classList.add("icon-enabled");
    getElement("#set-repeat").classList.remove("icon-disabled");
  } else {
    getElement("#set-repeat").classList.remove("icon-enabled");
    getElement("#set-repeat").classList.add("icon-disabled");
  }
  if (musiqState.autoplay) {
    getElement("#set-autoplay").classList.add("icon-enabled");
    getElement("#set-autoplay").classList.remove("icon-disabled");
  } else {
    getElement("#set-autoplay").classList.remove("icon-enabled");
    getElement("#set-autoplay").classList.add("icon-disabled");
  }

  getElement<HTMLInputElement>("#volume-slider").value = String(
    musiqState.volume,
  );
  if (musiqState.volume == 0) {
    getElement("#volume-indicator").classList.add("fa-volume-off");
    getElement("#volume-indicator").classList.remove(
      "fa-volume-down",
      "fa-volume-up",
    );
  } else if (musiqState.volume <= 0.5) {
    getElement("#volume-indicator").classList.remove(
      "fa-volume-off",
      "fa-volume-up",
    );
    getElement("#volume-indicator").classList.add("fa-volume-down");
  } else {
    getElement("#volume-indicator").classList.remove(
      "fa-volume-off",
      "fa-volume-down",
    );
    getElement("#volume-indicator").classList.add("fa-volume-up");
  }

  getElement("#total-time").textContent = musiqState.totalTimeFormatted;

  /*
  <li class="list-group-item">
    <div class="queue-entry">
      <div class="download-icon queue-handle">
        <div class="download-overlay"></div>
        <svg>
          <!-- downloadSvg -->
        </svg>
      </div>
      <div class="queue-index queue-handle"><fa-sort>{{ forloop.counter }}</div>
      <div class="queue-title">{{ song.artist }} - {{ song.title }}</div>
      <div class="queue-info">
        <span class="queue-info-time">{{ song.duration-formatted }}</span>
        <span class="vote-indicators">
          <!-- 0-n <i class="fas fa-chevron-circle-up vote-indicator-0"><i/> -->
        </span>
        <span class="queue-info-controls">
          {% if voting-system %}
          <i class="fas fa-chevron-circle-up vote-up"></i>
          <i class="fas fa-chevron-circle-down vote-down"></i>
          {% else %}
          <i class="fas level-up-alt prioritize"></i>
          <i class="fas fa-trash-alt remove"></i>
          {% endif %}
        </span>
      </div>
    </div>
  </li>
  */

  // don't start a new animation when an old one is still in progress
  // the running animation will end in the (then) current state
  applyQueueChange(oldState, state);

  syncAudioStream();
}

/** Inserts the displayname of a song into an element.
 * @param {HTMLElement} element the div the displayname should be inserted into
 * @param {Object} song the song the info is taken from
 */
function insertDisplayName(element: HTMLElement, song: Song) {
  if (song.artist == "") {
    element.textContent = song.title;
  } else {
    element.textContent = " – " + song.title;
    const artist = document.createElement("strong");
    artist.textContent = song.artist;
    element.prepend(artist);
  }
}

/** Create an empty queue entry.
 * @return {Object} the created queue item
 */
function createQueueItem(): HTMLLIElement {
  const create = (tag: string, ...classes: string[]): HTMLElement => {
    const element = document.createElement(tag);
    element.classList.add(...classes);
    return element;
  };
  const li = document.createElement("li");
  li.classList.add("list-group-item");
  const entryDiv = create("div", "queue-entry");
  li.append(entryDiv);
  const downloadIcon = create("div", "download-icon", "queue-handle");
  entryDiv.append(downloadIcon);
  downloadIcon.append(create("div", "download-overlay"));
  downloadIcon.insertAdjacentHTML("beforeend", downloadSvg);

  const index = create("div", "queue-index", "queue-handle");
  index.style.display = "none";
  entryDiv.append(index, create("div", "queue-title"));
  const info = create("div", "queue-info");
  entryDiv.append(info);
  info.append(
    create("span", "queue-info-time"),
    create("span", "vote-indicators"),
  );
  const controls = create("span", "queue-info-controls");
  info.append(controls);
  if (
    INTERACTIVITY === INTERACTIVITIES.fullVoting ||
    INTERACTIVITY === INTERACTIVITIES.upvotesOnly
  ) {
    controls.append(create("i", "fas", "fa-chevron-circle-up", "vote-up"));
  }
  if (INTERACTIVITY === INTERACTIVITIES.fullVoting) {
    controls.append(create("i", "fas", "fa-chevron-circle-down", "vote-down"));
  }
  if (CONTROLS_ENABLED) {
    controls.append(
      create("i", "fas", "fa-level-up-alt", "prioritize"),
      create("i", "fas", "fa-trash-alt", "remove"),
    );
  }
  return li;
}

function updateButtonState(entry: Element | null, song_id: number) {
  const previousVote = localStorageGet("vote-" + song_id);
  if (entry == null) {
    // current song
    const up = getElement("#song-votes .vote-up");
    const down = getElement("#song-votes .vote-down");
    if (previousVote == "1") {
      up.classList.add("pressed");
      down.classList.remove("pressed");
    } else if (previousVote == "-1") {
      down.classList.add("pressed");
      up.classList.remove("pressed");
    } else {
      down.classList.remove("pressed");
      up.classList.remove("pressed");
    }
  } else {
    const up = entry.querySelector(".vote-up");
    const down = entry.querySelector(".vote-down");
    if (!up || !down) return;
    up.classList.remove("pressed");
    down.classList.remove("pressed");
    if (previousVote == "1") {
      up.classList.add("pressed");
    }
    if (previousVote == "-1") {
      down.classList.add("pressed");
    }
  }
}

/** Update a given queue entry with the information from a given song.
 * @param {Object} entry the list item to be updated
 * @param {Object} song the song containing all information
 */
function updateInformation(entry: HTMLElement, song: QueuedSong) {
  const index = getElement(".queue-index", entry);
  if (
    INTERACTIVITY === INTERACTIVITIES.upvotesOnly ||
    INTERACTIVITY === INTERACTIVITIES.fullVoting
  ) {
    index.textContent = String(song.votes);
  } else {
    index.textContent = String(song.index);
  }
  const downloadIcon = getElement<HTMLElement>(".download-icon", entry);
  if (song.internalUrl) {
    downloadIcon.style.display = "none";
    index.style.display = "";
  } else {
    downloadIcon.style.display = "";
    index.style.display = "none";
  }

  const title = getElement<HTMLElement>(".queue-title", entry);
  insertDisplayName(title, song);

  const time = getElement(".queue-info-time", entry);
  time.textContent = song.durationFormatted;

  if (COLOR_INDICATION) {
    assertColorIndication(song);
    const voteIndicators = getElement(".vote-indicators", entry);
    voteIndicators.replaceChildren();
    if (song.requestedBy !== null) {
      const requesterVoteIndicator = document.createElement("i");
      requesterVoteIndicator.classList.add("fas");
      requesterVoteIndicator.style.color = song.requestedBy;
      requesterVoteIndicator.style.fontSize = "small";
      if (song.requesterVote < 0) {
        requesterVoteIndicator.classList.add("fa-chevron-circle-down");
      } else if (song.requesterVote == 0) {
        requesterVoteIndicator.classList.add("fa-minus-circle");
      } else {
        requesterVoteIndicator.classList.add("fa-chevron-circle-up");
      }
      voteIndicators.append(requesterVoteIndicator);
    }
    for (const color of song.upvotes) {
      const indicator = document.createElement("i");
      indicator.classList.add("fas", "fa-chevron-circle-up");
      indicator.style.color = color;
      voteIndicators.append(indicator);
    }
    for (const color of song.downvotes) {
      const indicator = document.createElement("i");
      indicator.classList.add("fas", "fa-chevron-circle-down");
      indicator.style.color = color;
      voteIndicators.append(indicator);
    }
  }

  updateButtonState(entry, song.id);
}

/** Apply the given state without any animation from scratch.
 * @param {Object} newState the new state object
 */
function rebuildSongQueue(newState: MusiqState) {
  animationInProgress = false;
  const queue = getElement("#song-queue");
  queue.replaceChildren();
  newState.songQueue.forEach((song) => {
    const queueEntry = createQueueItem();
    updateInformation(queueEntry, song);
    queue.append(queueEntry);
  });
}

/** Find the differences between the old and the new state, initiate animations.
 * @param {Object} oldState the current state from which the animations start
 * @param {Object} newState the new state to which it should be animated
 */
function applyQueueChange(oldState: MusiqState | null, newState: MusiqState) {
  if (animationInProgress) return;

  if (oldState == null) {
    rebuildSongQueue(newState);
  } else {
    const queue = getElement("#song-queue");
    // find mapping from old to new indices
    const newIndices: number[] = [];
    oldState.songQueue.forEach((song) => {
      const newIndex = newState.songQueue.findIndex((other) => {
        return other.id == song.id;
      });
      newIndices.push(newIndex);
    });

    // add new songs
    newState.songQueue.forEach((song, newIndex) => {
      if (!newIndices.includes(newIndex)) {
        // song was not present in old indices -> append new song to the end
        const queueEntry = createQueueItem();
        queueEntry.style.opacity = "0";
        queue.append(queueEntry);

        // store its target index in our array
        newIndices.push(newIndex);
      }
    });

    // initiate transition to their new positions
    let animationNeeded = false;
    const transitionDuration = 0.5;
    const rows = queue.querySelectorAll(":scope > li");
    rows.forEach((li) => {
      (li as HTMLElement).style.top = "0px";
      (li as HTMLElement).style.transition =
        "top " +
        transitionDuration +
        "s ease, " +
        "opacity " +
        transitionDuration +
        "s ease";
    });

    const firstRow = rows[0] as HTMLElement;
    const liHeight = firstRow
      ? firstRow.getBoundingClientRect().height -
        parseFloat(getComputedStyle(firstRow).borderBottomWidth)
      : 0;

    rows.forEach((li, index) => {
      const row = li as HTMLElement;
      if (newIndices[index] == -1) {
        // item was deleted
        animationNeeded = true;
        row.style.opacity = "0";
      } else if (index >= oldState.songQueue.length) {
        // item was added just now
        // make new songs visible
        animationNeeded = true;
        row.style.opacity = "1";
        const delta = (newIndices[index] - index) * liHeight;
        row.style.top = delta + "px";
      } else {
        // update information of existing songs directly
        // instead of after the animation.
        // -> faster updates and updates for cases where no animation is started
        // (e.g. placeholder updates)
        const song = newState.songQueue[newIndices[index]];
        updateInformation(row, song);

        // skip items that don't move at all
        if (newIndices[index] == index) {
          return;
        }
        // item was moved
        animationNeeded = true;
        const delta = (newIndices[index] - index) * liHeight;
        row.style.top = delta + "px";
      }
    });

    if (animationNeeded) {
      animationInProgress = true;
      // update queue after animations
      setTimeout(function () {
        queue.querySelectorAll(":scope > li").forEach((li) => {
          (li as HTMLElement).style.transition = "none";
        });
        // update the queue to the now current state
        if (state) rebuildSongQueue(state);
      }, transitionDuration * 1000);
    } else {
      rows.forEach((li) => {
        (li as HTMLElement).style.transition = "none";
      });
    }
  }
}

whenReady(() => {
  if (!window.location.pathname.endsWith("musiq/")) {
    return;
  }
  registerSpecificState(updateState);
});
