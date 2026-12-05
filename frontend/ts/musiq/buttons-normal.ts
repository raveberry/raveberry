import { state } from "./update";
import {
  keyOfElement,
  showPlayButton,
  showPauseButton,
  playlistEnabled,
  disablePlaylistMode,
} from "./buttons";
import { infoToast, successToast, warningToast, errorToast } from "../base";
import { getElement, post, whenReady } from "../util";

/** Adds handlers to buttons that are visible when voting is disabled. */
export function onReady() {
  getElement("#restart-song").addEventListener("click", function () {
    post(urls["musiq"]["restart"]);
  });
  getElement("#seek-backward").addEventListener("click", function () {
    post(urls["musiq"]["seek-backward"]);
  });
  getElement("#play").addEventListener("click", function () {
    // don't allow play command without a song
    if (state == null || state.currentSong == null) return;
    showPauseButton();
    post(urls["musiq"]["play"]);
  });
  getElement("#pause").addEventListener("click", function () {
    showPlayButton();
    post(urls["musiq"]["pause"]);
  });
  getElement("#seek-forward").addEventListener("click", function () {
    post(urls["musiq"]["seek-forward"]);
  });
  getElement("#skip-song").addEventListener("click", function () {
    post(urls["musiq"]["skip"]);
  });
  document
    .querySelector("#set-shuffle")
    ?.addEventListener("click", function (this: HTMLElement) {
      // send True if it is currently disabled to enable it and vice versa
      post(urls["musiq"]["set-shuffle"], {
        value: this.classList.contains("icon-disabled"),
      });
    });
  getElement("#set-repeat").addEventListener("click", function () {
    post(urls["musiq"]["set-repeat"], {
      value: this.classList.contains("icon-disabled"),
    });
  });
  getElement("#set-autoplay").addEventListener("click", function () {
    post(urls["musiq"]["set-autoplay"], {
      value: this.classList.contains("icon-disabled"),
    });
  });
  getElement("#request-radio").addEventListener("click", function () {
    if (!playlistEnabled()) {
      warningToast("Please enable playlists to use this");
      return;
    }
    post(urls["musiq"]["request-radio"])
      .then(function (response) {
        successToast(response);
      })
      .catch(function (error) {
        errorToast(error.message);
      });
    infoToast("Getting radio info", "This could take some time");
    disablePlaylistMode();
  });
  getElement("#song-queue").addEventListener("click", function (e) {
    const target = (e.target as Element).closest(".prioritize");
    if (target) {
      post(urls["musiq"]["prioritize"], {
        key: keyOfElement(target),
      });
    }
  });
  getElement("#song-queue").addEventListener("click", function (e) {
    const target = (e.target as Element).closest(".remove");
    if (target) {
      post(urls["musiq"]["remove"], {
        key: keyOfElement(target),
      });
    }
  });
}

whenReady(() => {
  if (!window.location.pathname.endsWith("musiq/")) {
    return;
  }
  onReady();
});
