import "bootstrap";
import { Modal, Toast } from "bootstrap";
import { loadFingerprint } from "./musiq/update";
import { get, post, setCollapse, whenReady, getElement } from "./util";

const toastTimeout = 2000;
let currentToastId = 0;
const scrollingAnimations = new WeakMap<HTMLElement, Animation>();
const toastIds = [
  "info-toast",
  "success-toast",
  "warning-toast",
  "error-toast",
];

function getToast(id: string) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Toast element not found: ${id}`);
  }
  return Toast.getOrCreateInstance(element, { autohide: false });
}

function showToast(id: string, firstLine: string, secondLine?: string) {
  for (const toastId of toastIds) {
    if (toastId !== id) {
      getToast(toastId).hide();
    }
  }
  setToastContent(id, firstLine, secondLine);
  const toast = getToast(id);
  toast.show();
  currentToastId++;
  const showedToastId = currentToastId;
  setTimeout(function () {
    if (showedToastId == currentToastId) {
      toast.hide();
    }
  }, toastTimeout);
}

function setToastContent(id: string, firstLine: string, secondLine?: string) {
  const content = getElement(`#${id} .toast-content`);
  content.textContent = firstLine;
  if (secondLine != null) {
    content.append(document.createElement("br"), secondLine);
  }
}

/** Stores the given key value pair in local storage with an expiry date.
 * @param {string} key the key of the value to store
 * @param {string} value the value to store for the key
 * @param {number} [ttl] the number of days after which this entry expires
 */
export function localStorageSet(key: string, value: unknown, ttl?: number) {
  let expiryTime = null;
  if (ttl != null) {
    const date = new Date();
    date.setDate(date.getDate() + ttl);
    expiryTime = date.getTime();
  }

  const item = {
    value: value,
    expiry: expiryTime,
  };
  localStorage.setItem(key, JSON.stringify(item));
}
/** Retrieves the value for the given key from local storage,
 * respecting the expiration time.
 * @param {string} key the key of the value to retrieve
 * @return {?string} value value or null if expired or not stored
 */
export function localStorageGet(key: string): unknown {
  const itemStr = localStorage.getItem(key);
  // if the item doesn't exist, return null
  if (!itemStr) {
    return null;
  }
  try {
    const item = JSON.parse(itemStr);
    if (item.expiry) {
      const now = new Date();
      if (now.getTime() > item.expiry) {
        localStorage.removeItem(key);
        return null;
      }
    }
    return item.value;
  } catch {
    // the stored json might be in wrong format
    return null;
  }
}
/** Deletes the entry for the given key from local storage.
 * @param {string} key the key to remove
 */
export function localStorageRemove(key: string) {
  localStorage.removeItem(key);
}

/** Shows a toast to inform the user.
 * @param {string} firstLine the main content of the toast
 * @param {string} [secondLine] an optional second line to be shown
 */
export function infoToast(firstLine: string, secondLine?: string) {
  showToast("info-toast", firstLine, secondLine);
}

/** Shows a toast to inform the user that something happened successfully.
 * @param {string} firstLine the main content of the toast
 * @param {string} [secondLine] an optional second line to be shown
 */
export function successToast(firstLine: string, secondLine?: string) {
  showToast("success-toast", firstLine, secondLine);
}

/** Shows a toast to warn the user.
 * @param {string} firstLine the main content of the toast
 * @param {string} [secondLine] an optional second line to be shown
 * @param {boolean} [showBar] determines whether a time bar should be shown.
 */
export function warningToast(
  firstLine: string,
  secondLine?: string,
  showBar?: boolean,
) {
  getElement<HTMLElement>("#vote-timeout").style.display = showBar
    ? "flex"
    : "none";
  showToast("warning-toast", firstLine, secondLine);
}

/** Wrapper that shows a toast with a timeout bar.
 * @param {string} firstLine the main content of the toast
 * @param {string} [secondLine] an optional second line to be shown
 */
export function warningToastWithBar(firstLine: string, secondLine?: string) {
  warningToast(firstLine, secondLine, true);
}

/** Shows a toast to inform the user about an error.
 * @param {string} firstLine the main content of the toast
 * @param {string} [secondLine] an optional second line to be shown
 */
export function errorToast(firstLine: string, secondLine?: string) {
  showToast("error-toast", firstLine, secondLine);
}

/** Updates the page's base content. Shared across all pages.
 * @param {Object} state the new state that is used
 */
export function updateBaseState(state: BaseState) {
  getElement("#users").textContent = String(state.users);
  getElement("#visitors").textContent = String(state.visitors);
  if (state.partymode) {
    getElement("#navbar-icon").classList.add("partymode");
  } else {
    getElement("#navbar-icon").classList.remove("partymode");
  }

  if (
    localStorageGet("platform") === null ||
    localStorageGet("platform") === undefined
  ) {
    localStorageSet("platform", state.defaultPlatform, 1);
  }

  updatePlatformClasses();

  if (ADMIN) {
    if (state.fraudDetected) {
      setCollapse(getElement("#fraud-banner"), true);
    } else {
      setCollapse(getElement("#fraud-banner"), false);
    }
  }
}

// this default behaviors can be overwritten by individual pages
const specificStates: ((state: AppState) => void)[] = [];

/** Adds a new function that is called with a received state update.
 * @param {callback} f function that should be called on every state update
 */
export function registerSpecificState(f: (state: AppState) => void) {
  specificStates.push(f);
}

/** This function is called everytime a new state is received from the server.
 * @param {Object} newState the state that was received
 */
export function updateState(newState: AppState) {
  updateBaseState(newState);

  for (const specificState of specificStates) {
    specificState(newState);
  }
}

/** Requests a state update from the server and applies it. */
export function getState() {
  if (!urls["state"]) return;
  get(urls["state"]).then(updateState);
}

/** Resync the state with the server. */
export function reconnect() {
  getState();
}

/** Applies autoscrolling for the given span if necessary.
 * @param {HTMLElement} span the span whose text content is checked.
 * @param {number} secondsPerPixel the scroll rate
 * @param {number} staticSeconds how long the text should rest between scrolls
 */
export function decideScrolling(
  span: HTMLElement,
  secondsPerPixel: number,
  staticSeconds: number,
) {
  scrollingAnimations.get(span)?.cancel();
  scrollingAnimations.delete(span);

  const spaceAvailable = span.parentElement?.clientWidth ?? 0;
  const spaceNeeded = span.scrollWidth;
  if (spaceAvailable < spaceNeeded - 1) {
    // an overflow is happening, start scrolling

    const spaceOverflowed = spaceNeeded - spaceAvailable;
    const ratio = spaceOverflowed / spaceNeeded;

    const movingSeconds = spaceOverflowed * secondsPerPixel;
    const duration = (staticSeconds + movingSeconds) * 2;

    span.classList.add("autoscrolling");
    const animation = span.animate(
      [
        { transform: "translate(0, 0)", offset: 0 },
        { transform: "translate(0, 0)", offset: staticSeconds / duration },
        {
          transform: "translate(-" + ratio * 100 + "%, 0)",
          offset: (staticSeconds + movingSeconds) / duration,
        },
        {
          transform: "translate(-" + ratio * 100 + "%, 0)",
          offset: (staticSeconds * 2 + movingSeconds) / duration,
        },
        { transform: "translate(0, 0)", offset: 1 },
      ],
      {
        duration: duration * 1000,
        easing: "linear",
        iterations: Infinity,
      },
    );
    scrollingAnimations.set(span, animation);
  } else {
    span.classList.remove("autoscrolling");
  }
}

/** Reads the preferred platform from local storage and updates the icons. */
function updatePlatformClasses() {
  for (const element of document.querySelectorAll(
    "#local, #youtube, #spotify, #jamendo",
  )) {
    element.classList.remove("icon-enabled");
    element.classList.add("icon-disabled");
  }
  if (localStorageGet("platform") == "local") {
    document
      .querySelector("#local")
      ?.classList.replace("icon-disabled", "icon-enabled");
  } else if (localStorageGet("platform") == "youtube") {
    document
      .querySelector("#youtube")
      ?.classList.replace("icon-disabled", "icon-enabled");
  } else if (localStorageGet("platform") == "spotify") {
    document
      .querySelector("#spotify")
      ?.classList.replace("icon-disabled", "icon-enabled");
  } else if (localStorageGet("platform") == "jamendo") {
    document
      .querySelector("#jamendo")
      ?.classList.replace("icon-disabled", "icon-enabled");
  }
}

/** Toggles between light and dark mode. */
function toggleTheme() {
  const html = document.documentElement;
  if (html.classList.contains("light")) {
    html.classList.remove("light");
    localStorageSet("raveberry-theme", "dark");

    getElement("#dark-theme").before(getElement("#light-theme"));
    setTimeout(function () {
      getElement("#theme-container").classList.remove("morphed");
    }, 50);
  } else {
    html.classList.add("light");
    localStorageSet("raveberry-theme", "light");

    getElement("#light-theme").before(getElement("#dark-theme"));
    setTimeout(function () {
      getElement("#theme-container").classList.add("morphed");
    }, 50);
  }
}

/** Updates the height of the container so toasts always show at the bottom. */
function setToastHeight() {
  getElement<HTMLElement>("#toast-container").style.height =
    window.innerHeight + "px";
}

/** Adds an expanding ripple to a clicked icon. */
function ripple(element: HTMLElement) {
  const bounds = element.getBoundingClientRect();
  const diameter = Math.max(bounds.width, bounds.height);
  const rippleElement = document.createElement("span");
  rippleElement.classList.add("ripple");
  rippleElement.setAttribute("aria-hidden", "true");
  rippleElement.style.width = `${diameter}px`;
  rippleElement.style.height = `${diameter}px`;
  rippleElement.style.left = `${bounds.left + bounds.width / 2}px`;
  rippleElement.style.top = `${bounds.top + bounds.height / 2}px`;
  rippleElement.classList.add("rippleEffect");
  rippleElement.addEventListener("animationend", () => rippleElement.remove(), {
    once: true,
  });
  document.body.append(rippleElement);
}

/** Apply autoscrolling to the hashtag if necessary. */
function decideHashtagScrolling() {
  const container = getElement("#hashtag-text-container");
  if (getComputedStyle(container).maxWidth.startsWith("0")) {
    // On mobile, the keyboard causes a resize during hashtag input,
    // which leads to a scrolling decision with size 0,
    // causing a long scroll even for short hashtags.
    // Prevent this by not scrolling when the text is not visible
    // (=during input).
    return;
  }
  decideScrolling(getElement("#hashtag-text"), 0.03, 2);
}

/** Show the update banner if an update is available. */
export function handleUpdateBanner() {
  getElement("#goto-update").addEventListener("click", function () {
    location.href = "/settings/#show-changelog";
    if (location.pathname.endsWith("/settings/")) {
      location.reload();
    }
  });
  getElement("#remind-updates").addEventListener("click", function () {
    localStorageSet("ignore-updates", "", 1);
    setCollapse(getElement("#update-banner"), false);
  });
  getElement("#ignore-updates").addEventListener("click", function () {
    localStorageSet("ignore-updates", "", 365);
    setCollapse(getElement("#update-banner"), false);
  });
  if (ADMIN) {
    if (localStorageGet("ignore-updates") === null) {
      get(urls["upgrade-available"]).then(function (response) {
        if (response) {
          setCollapse(getElement("#update-banner"), true);
        }
      });
    }
  }
}

/** General setup of the page. */
export function onReady() {
  if (localStorageGet("raveberry-theme") == "light") {
    toggleTheme();
  }

  window.addEventListener("resize", setToastHeight);
  setToastHeight();

  document.addEventListener("click", (event) => {
    const target = (event.target as Element).closest<HTMLElement>(".fas, .fab");
    if (target) ripple(target);
  });

  // Hashtag transition animation
  const text = getElement<HTMLElement>("#hashtag-text-container");
  const input = getElement<HTMLInputElement>("#hashtag-input");

  // toggles the view between the hashtags text and the input form
  const hashtagToggler = function () {
    if (getComputedStyle(input).maxWidth.startsWith("0")) {
      // if the input is invisible, initiate the texts removal transition
      text.classList.remove("shown");
      text.classList.add("hidden");
    } else {
      // if the text is invisible, the input is visible. remove it
      input.classList.remove("shown");
      input.classList.add("hidden");
    }
  };

  text.addEventListener("click", hashtagToggler);
  // bind input enter

  text.addEventListener("transitionend", function () {
    // if the text finished its removal transition,
    // initiate the input's appearance
    if (getComputedStyle(text).maxWidth.startsWith("0")) {
      input.style.visibility = "visible";
      input.classList.remove("hidden");
      input.classList.add("shown");
    }
  });
  input.addEventListener("transitionend", function () {
    // if the input finished its removal transition,
    // initiate the text's appearance
    if (getComputedStyle(input).maxWidth.startsWith("0")) {
      input.style.visibility = "hidden";
      text.classList.remove("hidden");
      text.classList.add("shown");
    } else {
      // if it is now visible, give it focus
      input.focus();
    }
  });
  window.addEventListener("resize", decideHashtagScrolling);
  decideHashtagScrolling();

  // submit hashtags
  const submitHashtag = function () {
    post(urls["submit-hashtag"], {
      hashtag: input.value,
    });
    input.value = "";
    hashtagToggler();
  };
  getElement("#hashtag-plus").addEventListener("click", function () {
    if (getComputedStyle(text).maxWidth.startsWith("0")) {
      submitHashtag();
    } else {
      hashtagToggler();
    }
  });
  input.addEventListener("keypress", function (e) {
    if (e.which === 13) {
      submitHashtag();
    }
  });

  getElement("#theme-container").addEventListener("click", function () {
    toggleTheme();
  });

  const userColor = document.querySelector<HTMLInputElement>("#user-color");
  // use attr instead of value so initially unset colors can be discerned from black
  if (userColor)
    localStorageSet("userColor", userColor.getAttribute("value"), 1);
  userColor?.addEventListener("change", async function () {
    const newColor = userColor.value;
    const body: Record<string, string> = {
      value: newColor,
    };
    if (loadFingerprint !== null) {
      body["fingerprint"] = await loadFingerprint;
    }
    infoToast("");
    await post(urls["set-user-color"], body)
      .then(function (response) {
        successToast(response);
        localStorageSet("userColor", newColor, 1);
      })
      .catch(function (error) {
        errorToast(error.message);
      });
  });

  document
    .querySelector("#local")
    ?.addEventListener("click", function (this: HTMLElement) {
      if (this.classList.contains("icon-enabled")) {
        return;
      }
      localStorageSet("platform", "local", 1);
      updatePlatformClasses();
    });
  document
    .querySelector("#youtube")
    ?.addEventListener("click", function (this: HTMLElement) {
      if (this.classList.contains("icon-enabled")) {
        return;
      }
      localStorageSet("platform", "youtube", 1);
      updatePlatformClasses();
    });
  document
    .querySelector("#spotify")
    ?.addEventListener("click", function (this: HTMLElement) {
      if (this.classList.contains("icon-enabled")) {
        return;
      }
      localStorageSet("platform", "spotify", 1);
      updatePlatformClasses();
    });
  document
    .querySelector("#jamendo")
    ?.addEventListener("click", function (this: HTMLElement) {
      if (this.classList.contains("icon-enabled")) {
        return;
      }
      localStorageSet("platform", "jamendo", 1);
      updatePlatformClasses();
    });

  getElement("#open-feedback-dialog").addEventListener("click", function () {
    Modal.getOrCreateInstance(getElement("#feedback-modal")).show();
  });

  document.querySelectorAll("#feedback-emoji i").forEach((emoji) => {
    emoji.addEventListener("click", function (this: HTMLElement) {
      document.querySelectorAll("#feedback-emoji i").forEach((emoji) => {
        emoji.classList.remove("icon-enabled");
        emoji.classList.add("icon-disabled");
      });
      this.classList.remove("icon-disabled");
      this.classList.add("icon-enabled");
    });
  });

  getElement("#submit-feedback").addEventListener("click", function () {
    const message = getElement<HTMLTextAreaElement>("#feedback-message").value;
    const selectedEmoji = document.querySelector(
      "#feedback-emoji > .icon-enabled",
    );
    const score = selectedEmoji
      ? Array.from(selectedEmoji.parentElement?.children ?? []).indexOf(
          selectedEmoji,
        )
      : -1;
    post("https://feedback.raveberry.party/v1/submit", {
      score: score,
      message: message,
    })
      .then(() => {
        getElement<HTMLTextAreaElement>("#feedback-message").value = "";
        successToast("Thank you!");
      })
      .catch(() => {
        errorToast("Submit failed");
      });
    Modal.getOrCreateInstance(getElement("#feedback-modal")).hide();
  });

  // request initial state update
  getState();

  handleUpdateBanner();
}

whenReady(onReady);
