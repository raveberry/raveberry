import {
  localStorageGet,
  localStorageSet,
  localStorageRemove,
  registerSpecificState,
  infoToast,
  successToast,
  errorToast,
} from "./base.js";
import { getElement, kebabize, post, whenReady } from "./util.js";
import snarkdown from "snarkdown";
import { Modal } from "bootstrap";

/** Update the settings state.
 * @param {Object} state an object containing all state information */
function updateState(state: AppState) {
  if (!state.settings) {
    // this state is not meant for a settings update
    return;
  }

  for (const key in state.settings) {
    // Almost all keys in the state dictionary have a corresponding html element
    // Iterate through all of the keys and update the respective element.
    // Keys with no corresponding element are updated afterwards.
    const value = state.settings[key];
    const element = document.querySelector("#" + kebabize(key));
    if (element instanceof HTMLInputElement && element.type == "checkbox") {
      element.checked = Boolean(value);
    } else if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement
    ) {
      element.value = String(value);
    } else if (
      element instanceof HTMLDivElement ||
      element instanceof HTMLSpanElement
    ) {
      element.textContent = String(value);
    }
  }

  const output = getElement<HTMLSelectElement>("#output");
  const placeholderValue = "__placeholder__";
  let option = Array.from(output.options).find(
    (o) => o.value === placeholderValue,
  );
  if (!option) {
    option = new Option(String(state.settings["output"]), placeholderValue);
    output.add(option);
  }
  option.label = String(state.settings["output"]);
  option.hidden = true;
  output.value = option.value;

  // this field is not included in the generic values,
  // because the error is stored in the base state
  // and the settings state is not updated when the error changes
  if (state.playbackError) {
    getElement("#player-status").textContent = "error";
  } else {
    getElement("#player-status").textContent = "seems fine";
  }

  if (localStorageGet("ignore-updates") === null) {
    getElement("#update-information-policy option[value=yes]").setAttribute(
      "selected",
      "selected",
    );
  } else {
    getElement("#update-information-policy option[value=no]").setAttribute(
      "selected",
      "selected",
    );
  }
}

/** Add input handlers. */
export function onReady() {
  if (!window.location.pathname.endsWith("settings/")) {
    return;
  }
  registerSpecificState(updateState);

  /** Post the given data to the given url
   * @param {string} url the endpoint for the post
   * @param {Object} data the data that is sent
   * @param {function=} onSuccess a function that is called on success. */
  function postSetting(
    url: string,
    data: Record<string, unknown> = {},
    onSuccess: () => void = () => undefined,
  ) {
    post(url, data)
      .then((response) => {
        onSuccess();
        successToast(response);
      })
      .catch((error) => errorToast(error.message));
    infoToast("");
  }

  /** Register a handler for the given element that posts data on click
   * @param {string} key the id of the button and the key of the url
   * @param {function=} prePost a function that is called before the request.
   *                           needs to return the data that is transferred.
   * @param {function=} onSuccess a function that is called on success. */
  function registerPostOnClick(
    key: string,
    prePost: () => Record<string, string> = () => {
      return {};
    },
    onSuccess: () => void = () => undefined,
  ) {
    getElement("#" + key).addEventListener("click", function () {
      const data = prePost();
      postSetting(urls["settings"][key], data, onSuccess);
    });
  }

  for (const key in urls["settings"]) {
    const url = urls["settings"][key];

    // all set-x urls post some data and show a toast with the result.
    // most of them are inputs or checkboxes with a simple 'value' field.
    // add this behavior to each of these elements
    if (key.startsWith("set-")) {
      const id = key.substr("set-".length);
      const element = document.getElementById(id);
      if (element instanceof HTMLInputElement) {
        element.addEventListener("change", function () {
          let data;
          if (element.type == "checkbox") {
            data = { value: element.checked };
          } else {
            data = { value: element.value };
          }
          postSetting(url, data);
        });
      }
    }

    // all enable-x and disable-x urls send an empty post.
    // add this behavior to each of the corresponding buttons
    if (key.startsWith("enable-") || key.startsWith("disable-")) {
      registerPostOnClick(key);
    }
  }

  getElement("#interactivity").addEventListener("change", function () {
    postSetting(urls["settings"]["set-interactivity"], {
      value: (this as HTMLInputElement).value,
    });
  });

  getElement("#color-indication").addEventListener("change", function () {
    postSetting(urls["settings"]["set-color-indication"], {
      value: (this as HTMLInputElement).value,
    });
  });

  getElement("#fraud-prevention").addEventListener("change", function () {
    postSetting(urls["settings"]["set-fraud-prevention"], {
      value: (this as HTMLInputElement).value,
    });
  });

  registerPostOnClick("check-internet");
  registerPostOnClick("update-user-count");

  function update_authorize_url() {
    const client_id = getElement<HTMLInputElement>("#spotify-client-id").value;
    const redirect_uri = getElement<HTMLInputElement>(
      "#spotify-redirect-uri",
    ).value;

    if (!client_id || !redirect_uri) {
      getElement("#spotify-authorize-url").textContent =
        "Fill out previous fields";
      return;
    }

    const parameters: Record<string, string> = {
      client_id: client_id,
      response_type: "code",
      redirect_uri: redirect_uri,
      scope: SPOTIFY_SCOPE,
    };
    let url = SPOTIFY_OAUTH_AUTHORIZE_URL + "?";
    let first = true;
    for (const key in parameters) {
      if (first) {
        first = false;
      } else {
        url += "&";
      }
      url += key + "=" + encodeURIComponent(parameters[key]);
    }

    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "click me";
    getElement("#spotify-authorize-url").replaceChildren(link);
  }
  getElement("#spotify-client-id").addEventListener(
    "change",
    update_authorize_url,
  );
  getElement("#spotify-redirect-uri").addEventListener(
    "change",
    update_authorize_url,
  );
  update_authorize_url();

  registerPostOnClick("set-spotify-credentials", () => {
    return {
      client_id: getElement<HTMLInputElement>("#spotify-client-id").value,
      client_secret: getElement<HTMLInputElement>("#spotify-client-secret")
        .value,
      redirect_uri: getElement<HTMLInputElement>("#spotify-redirect-uri").value,
      authorized_url: getElement<HTMLInputElement>("#spotify-authorized-url")
        .value,
    };
  });

  registerPostOnClick("set-jamendo-credentials", () => {
    return {
      client_id: getElement<HTMLInputElement>("#jamendo-client-id").value,
    };
  });

  getElement("#output").addEventListener("focus", function () {
    fetch(urls["settings"]["list-outputs"])
      .then((response) => {
        if (!response.ok) {
          throw new Error("Failed to list outputs: " + response.status);
        }
        return response.json();
      })
      .then((devices: { id: string; name: string }[]) => {
        const output = getElement("#output");
        output.replaceChildren(
          ...devices.map((device) => {
            const option = document.createElement("option");
            option.dataset.id = device.id;
            option.textContent = device.name;
            return option;
          }),
        );
      });
  });
  getElement("#output").addEventListener("change", function () {
    const selected = getElement<HTMLOptionElement>("#output option:checked");
    postSetting(urls["settings"]["set-output"], { value: selected.dataset.id });
  });

  registerPostOnClick("delete-current-song");
  registerPostOnClick("reconnect-player");

  function attachDatalist(
    input: HTMLInputElement,
    datalist: HTMLDataListElement,
    source: (term: string) => Promise<string[]>,
  ) {
    let requestId = 0;
    input.addEventListener("input", () => {
      const id = ++requestId;
      const term = input.value;
      datalist.replaceChildren();
      source(term)
        .then((values) => {
          if (id != requestId || term != input.value) return;
          datalist.replaceChildren(
            ...values.map((value) => {
              const option = document.createElement("option");
              option.value = value;
              return option;
            }),
          );
        })
        .catch((error) => {
          console.error("Failed to load autocomplete suggestions", error);
        });
    });
  }

  const libraryPath = getElement<HTMLInputElement>("#library-path");
  const libraryPathOptions = getElement<HTMLDataListElement>(
    "#library-path-options",
  );
  attachDatalist(libraryPath, libraryPathOptions, (path) => {
    const url = new URL(
      urls["settings"]["list-subdirectories"],
      window.location.href,
    );
    url.searchParams.set("path", path);
    return fetch(url.toString()).then((response) => {
      if (!response.ok) {
        throw new Error(
          "Failed to list library subdirectories: " + response.status,
        );
      }
      return response.json() as Promise<string[]>;
    });
  });
  registerPostOnClick("scan-library", () => {
    return {
      library_path: getElement<HTMLInputElement>("#library-path").value,
    };
  });
  registerPostOnClick("create-playlists");

  const today = new Date();
  const yesterday = new Date();
  // https://stackoverflow.com/a/13052187
  const toDateInputValue = function (date: Date) {
    const local = new Date(date);
    local.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return local.toJSON().slice(0, 10);
  };
  yesterday.setDate(today.getDate() - 1);
  getElement<HTMLInputElement>("#startdate").value =
    toDateInputValue(yesterday);
  getElement<HTMLInputElement>("#starttime").value = "12:00";
  getElement<HTMLInputElement>("#enddate").value = toDateInputValue(today);
  getElement<HTMLInputElement>("#endtime").value = today.toLocaleTimeString(
    "en-GB",
    {
      hour: "numeric",
      minute: "numeric",
    },
  );
  getElement("#analyse").addEventListener("click", function () {
    const parameters = new URLSearchParams({
      startdate: getElement<HTMLInputElement>("#startdate").value,
      starttime: getElement<HTMLInputElement>("#starttime").value,
      enddate: getElement<HTMLInputElement>("#enddate").value,
      endtime: getElement<HTMLInputElement>("#endtime").value,
    });
    fetch(urls["settings"]["analyse"] + "?" + parameters.toString())
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json();
      })
      .then((data) => {
        getElement("#songs-played").textContent = data["songsPlayed"];
        getElement("#most-played-song").textContent = data["mostPlayedSong"];
        getElement("#votes-cast").textContent = data["votesCast"];
        getElement("#highest-voted-song").textContent =
          data["highestVotedSong"];
        getElement("#most-active-device").textContent =
          data["mostActiveDevice"];
        getElement("#request-activity").textContent = data["requestActivity"];
        getElement("#playlist").textContent = data["playlist"];
        successToast("");
      })
      .catch((error) => errorToast(error.message));
  });
  getElement("#copy-playlist").addEventListener("click", function () {
    const temp = document.createElement("textarea");
    document.body.append(temp);
    temp.value = getElement("#playlist").textContent;
    temp.select();
    document.execCommand("copy");
    temp.remove();
  });
  registerPostOnClick("save-as-playlist", () => {
    return {
      startdate: getElement<HTMLInputElement>("#startdate").value,
      starttime: getElement<HTMLInputElement>("#starttime").value,
      enddate: getElement<HTMLInputElement>("#enddate").value,
      endtime: getElement<HTMLInputElement>("#endtime").value,
      name: getElement<HTMLInputElement>("#saved-playlist-name").value,
    };
  });

  getElement("#get-latest-version").addEventListener("click", function () {
    fetch(urls["settings"]["get-latest-version"])
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.text();
      })
      .then((version) => {
        getElement("#latest-version").textContent = version;
      })
      .catch((error) => errorToast(error.message));
  });
  getElement("#update-information-policy").addEventListener(
    "change",
    function () {
      if ((this as HTMLInputElement).value == "yes") {
        localStorageRemove("ignore-updates");
      } else {
        localStorageSet("ignore-updates", "", 365);
      }
    },
  );
  getElement("#open-changelog").addEventListener("click", function () {
    fetch(urls["settings"]["get-changelog"])
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.text();
      })
      .then((response) => {
        getElement("#changelog").innerHTML = snarkdown(response);
      })
      .catch((error) => errorToast(error.message));
    Modal.getOrCreateInstance(getElement("#changelog-modal")).show();
  });
  getElement("#changelog-ok").addEventListener("click", function () {
    Modal.getOrCreateInstance(getElement("#changelog-modal")).hide();
  });

  // show basic settings by default
  if (localStorageGet("Basic Settings:collapsed") === null) {
    localStorageSet("Basic Settings:collapsed", false);
  }

  document.querySelectorAll(".list-header").forEach((li) => {
    const storageKey = getElement("span", li).textContent + ":collapsed";
    const show = localStorageGet(storageKey) === false;
    const rows = li.parentElement
      ? Array.from(li.parentElement.children).filter(
          (child) => child !== li && child.matches(".list-item"),
        )
      : [];
    rows.forEach((row) => row.classList.add("collapse"));
    if (show) {
      rows.forEach((row) => row.classList.add("show"));
      getElement(".settings-collapser", li).classList.toggle("collapsed");
    }
  });

  document.querySelectorAll(".list-header").forEach((header) => {
    const rows = header.parentElement
      ? Array.from(header.parentElement.children).filter(
          (child) => child !== header && child.matches(".list-item"),
        )
      : [];

    header.addEventListener("click", () => {
      const collapser = getElement(".settings-collapser", header);
      const collapsed = collapser.classList.toggle("collapsed");
      rows.forEach((row) => row.classList.toggle("show", !collapsed));

      const storageKey = getElement("span", header).textContent + ":collapsed";
      localStorageSet(storageKey, collapsed);
    });
  });

  const fragment = window.location.hash.substr(1);
  if (fragment == "show-changelog") {
    const about = getElement("#about");
    if (about.parentElement) {
      Array.from(about.parentElement.children)
        .filter((child) => child !== about && child.matches(".list-item"))
        .forEach((child) => child.classList.add("show"));
    }
    getElement(".settings-collapser", about).classList.remove("collapsed");
    getElement("#update-banner").remove();
    fetch(urls["settings"]["get-changelog"])
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.text();
      })
      .then((response) => {
        getElement("#changelog").innerHTML = snarkdown(response);
        for (const line of response.split("\n")) {
          const tokens = line.split(/\s+/);
          if (tokens[0] == "##") {
            const version = tokens[1];
            getElement("#latest-version").textContent = version;
            break;
          }
        }
      })
      .catch((error) => errorToast(error.message));
    const scrollDuration = 1000;
    window.scrollTo({
      top: about.getBoundingClientRect().top + window.scrollY,
      behavior: "smooth",
    });
    setTimeout(function () {
      Modal.getOrCreateInstance(getElement("#changelog-modal")).show();
    }, scrollDuration);
  }
}

whenReady(onReady);
