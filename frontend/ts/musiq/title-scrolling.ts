import { decideScrolling } from "../base";
import { getElement, whenReady } from "../util";

/** Apply title scrolling. */
export function onReady() {
  /** rotate the currently playing song if its title is too long. */
  function decideTitleScrolling() {
    decideScrolling(getElement("#current-song-title"), 0.03, 2);
  }

  getElement("#current-song-title").addEventListener(
    "change",
    decideTitleScrolling,
  );
  window.addEventListener("resize", decideTitleScrolling);
}

function initialize() {
  if (!window.location.pathname.endsWith("musiq/")) {
    return;
  }
  onReady();
}

whenReady(initialize);
