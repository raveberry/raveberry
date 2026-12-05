import ReconnectingWebSocket from "reconnecting-websocket";
import { updateState, reconnect } from "./base.js";
import { getElement, setCollapse } from "./util.js";

let socketUrl = window.location.host + "/state/";
if (window.location.protocol == "https:") {
  socketUrl = "wss://" + socketUrl;
} else {
  socketUrl = "ws://" + socketUrl;
}
const stateSocket = new ReconnectingWebSocket(socketUrl, [], {});
let unloading = false;

stateSocket.addEventListener("message", (e) => {
  const newState = JSON.parse(e.data);
  updateState(newState);
});

let firstConnect = true;
stateSocket.addEventListener("open", () => {
  if (!firstConnect) {
    reconnect();
    setCollapse(getElement("#disconnected-banner"), false);
    setCollapse(getElement("#reconnected-banner"), true);
    setTimeout(function () {
      setCollapse(getElement("#reconnected-banner"), false);
    }, 2200);
  }
  firstConnect = false;
});

stateSocket.addEventListener("close", () => {
  if (unloading) {
    return;
  }
  setCollapse(getElement("#disconnected-banner"), true);
});

addEventListener(
  "beforeunload",
  () => {
    unloading = true;
  },
  { capture: true },
);
