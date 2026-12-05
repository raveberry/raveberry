import { state } from "./update";
import { getState } from "../base";
import { getElement, whenReady } from "../util";

/** Syncs the output stream with the newest state from the server.
 * @param {boolean} userClicked whether the user initiated this sync
 */
export function syncAudioStream(userClicked = false) {
  const currentState = state;
  if (!streamAvailable || !currentState) {
    return;
  }
  const audio = getElement<HTMLAudioElement>("audio");
  if (CLIENT_STREAMING) {
    if (currentState.currentSong && !currentState.currentSong.streamUrl) {
      // a song is playing but it provided no stream url
      getElement<HTMLElement>("#stream-control").style.color = "var(--red)";
    } else {
      getElement<HTMLElement>("#stream-control").style.color =
        "var(--normal-text)";
    }
    if (
      !currentState.currentSong ||
      !currentState.currentSong.streamUrl ||
      currentState.paused ||
      !streamActive
    ) {
      audio.pause();
      return;
    }
    const src = currentState.currentSong.streamUrl;
    if (audio.src != src) {
      audio.src = src;
      audio.load();
    }
    const targetTime =
      (currentState.progress / 100) * currentState.currentSong.duration;
    const currentTime = audio.currentTime;
    if (Math.abs(targetTime - currentTime) > 1) {
      // only seek if the deviation is too big to avoid unnecessary cuts
      audio.currentTime = targetTime;
    }
    // loading pauses the audio element, play if streaming is active
    audio.play();
  } else {
    // non-dynamic stream
    // do not update the stream endpoint on every sync,
    // as this would pause and refresh the stream almost every new state
    // we can't compare progress in the stream like in dynamic mode,
    // as /stream is continuous
    // instead, only update on user refresh
    if (!userClicked) {
      return;
    }
    // https://bugzilla.mozilla.org/show_bug.cgi?id=1129121
    // firefox has issues with caching old media data
    // add a varying parameter to ensure an up to date stream by reloading
    const src = "/stream?cache-buster=" + Date.now();

    if (audio.src != src) {
      audio.src = src;
      audio.load();
    }
    if (streamActive) {
      audio.play();
    } else {
      audio.pause();
    }
  }
}

let streamAvailable = false;
let streamActive = false;

/** Adds handlers for the audio element. */
export function onReady() {
  const audio = document.querySelector("audio");
  if (audio) {
    streamAvailable = true;
    getElement("#stream-control").addEventListener("click", function () {
      if (streamActive) {
        streamActive = false;
        this.classList.remove("fa-volume-up");
        this.classList.add("fa-volume-mute");
      } else {
        streamActive = true;
        this.classList.remove("fa-volume-mute");
        this.classList.add("fa-volume-up");
        getState();
      }
      syncAudioStream(true);
    });
  }
}

function initialize() {
  if (!window.location.pathname.endsWith("musiq/")) {
    return;
  }
  onReady();
}

whenReady(initialize);
