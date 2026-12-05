import { keyOfElement } from "./buttons";
import { loadFingerprint, state } from "./update";
import { localStorageSet, warningToastWithBar, errorToast } from "../base";
import { getElement, post, whenReady } from "../util";

/** Adds handlers to buttons that are visible when voting is enabled. */
export function onReady() {
  // Use a token bucket implementation to allow 10 Votes per minute.
  const maxTokens = 10;
  let currentTokens = maxTokens;
  const bucketLifetime = 30000; // half a minute
  let currentBucket = Date.now();

  /** Makes sure that voting does not occur too often.
   * @return {boolean} whether voting is allowed. */
  function canVote() {
    const now = Date.now();
    const timePassed = now - currentBucket;
    if (timePassed > bucketLifetime) {
      currentBucket = now;
      currentTokens = maxTokens - 1;
      return true;
    }

    if (currentTokens > 0) {
      currentTokens--;
      return true;
    }

    const ratio = (bucketLifetime - timePassed) / bucketLifetime;
    warningToastWithBar("You're doing that too often");
    const timeoutBar = getElement<HTMLElement>("#vote-timeout-bar");
    timeoutBar.style.transition = "none";
    timeoutBar.style.width = ratio * 100 + "%";
    // force a CSS reflow by reading the browser layout property
    void timeoutBar.offsetHeight;
    timeoutBar.style.transition =
      "width " + (ratio * bucketLifetime) / 1000 + "s linear";
    timeoutBar.style.width = "0%";
    return false;
  }

  /** Vote for a song.
   * @param {HTMLElement} button the button that was pressed to vote
   * @param {number} key the key of the voted song
   * @param {number} amount the amount of votes, from -2 to +2. */
  async function vote(button: HTMLElement, key: number, amount: number) {
    const body: Record<string, number | string> = {
      key: key,
      amount: amount,
    };
    if (loadFingerprint !== null) {
      body["fingerprint"] = await loadFingerprint;
    }
    return post(urls["musiq"]["vote"], body);
  }

  getElement("#content").addEventListener("click", async (event) => {
    const button = (event.target as Element).closest<HTMLElement>(
      ".vote-up, .vote-down",
    );
    if (!button) return;
    if (!canVote()) return;

    const parent = button.parentElement;
    if (!parent) return;
    const upvote = getElement(".vote-up", parent);
    const downvote = getElement(".vote-down", parent);
    const upvoteClicked = button.classList.contains("vote-up");
    const queueEntry = button.closest(".queue-entry");
    const votes = queueEntry
      ? getElement(".queue-index", queueEntry)
      : getElement("#current-song-votes", parent);

    let key;
    if (button.closest("#current-song-card")) {
      if (state?.currentSong == null) return;
      key = state.currentSong.queueKey;
    } else {
      key = keyOfElement(button);
    }
    if (key == -1) return;
    const voteKey = `vote-${key}`;

    // states buttons
    // +1     ^ -
    //  0     - -
    // -1     - v
    // transition table
    //     ^  v
    // +1  0 -1
    //  0 +1 -1
    // -1 +1  0

    let stateBefore: number, stateAfter: number;
    if (upvote.classList.contains("pressed")) {
      stateBefore = 1;
      stateAfter = upvoteClicked ? 0 : -1;
    } else if (downvote.classList.contains("pressed")) {
      stateBefore = -1;
      stateAfter = upvoteClicked ? 1 : 0;
    } else {
      stateBefore = 0;
      stateAfter = upvoteClicked ? 1 : -1;
    }

    const amount = stateAfter - stateBefore;

    function applyState(voteState: number) {
      if (voteState == 1) {
        upvote.classList.add("pressed");
        downvote.classList.remove("pressed");
      } else if (voteState == 0) {
        upvote.classList.remove("pressed");
        downvote.classList.remove("pressed");
      } else if (voteState == -1) {
        upvote.classList.remove("pressed");
        downvote.classList.add("pressed");
      }
    }

    // update state optimistically and undo change in failure case
    applyState(stateAfter);
    votes.textContent = String(parseInt(votes.textContent) + amount);
    // localStorage *needs* to be set before the vote request is sent
    // so a state update does not use a wrong local storage
    localStorageSet(voteKey, stateAfter.toString(), 1);
    try {
      await vote(button, key, amount);
    } catch (error) {
      errorToast(error instanceof Error ? error.message : String(error));
      applyState(stateBefore);
      localStorageSet(voteKey, stateBefore.toString(), 1);
      votes.textContent = String(parseInt(votes.textContent) - amount);
    }
  });
}

whenReady(() => {
  if (!window.location.pathname.endsWith("musiq/")) {
    return;
  }
  onReady();
});
