import { state } from "./update";
import { getElement, whenReady } from "../util";

/** Allows reordering of the queue when not voting. */
export function onReady() {
  // enable drag and drop for the song queue
  if (INTERACTIVITY !== INTERACTIVITIES.fullControl) {
    return;
  }

  const queue = getElement<HTMLUListElement>("#song-queue");
  if (queue.dataset.dragReorderReady) {
    return;
  }
  queue.dataset.dragReorderReady = "true";

  interface Drag {
    item: HTMLLIElement;
    handle: HTMLElement;
    pointerId: number;
    startY: number;
    oldIndex: number;
    originalNext: Element | null;
    moved: boolean;
  }

  let drag: Drag | null = null;
  queue.addEventListener("pointerdown", (event) => {
    const currentState = state;
    if (event.button !== 0 || !currentState) {
      return;
    }
    const target = event.target as Element;
    const handle = target.closest<HTMLElement>(".queue-handle");
    const item = handle?.closest<HTMLLIElement>("#song-queue > li");
    if (!handle || !item) {
      return;
    }

    const index = Number(item.querySelector(".queue-index")?.textContent) - 1;
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= currentState.songQueue.length
    ) {
      return;
    }
    drag = {
      item,
      handle,
      pointerId: event.pointerId,
      startY: event.clientY,
      oldIndex: index,
      originalNext: item.nextElementSibling,
      moved: false,
    };
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
  });

  queue.addEventListener("pointermove", (event) => {
    const currentDrag = drag;
    if (
      !currentDrag ||
      event.pointerId !== currentDrag.pointerId ||
      Math.abs(event.clientY - currentDrag.startY) < 5
    ) {
      return;
    }
    currentDrag.moved = true;
    currentDrag.item.classList.add("queue-reordering");

    let target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLLIElement>("#song-queue > li");
    if (!target) {
      const bounds = queue.getBoundingClientRect();
      const rows = Array.from(queue.children) as HTMLLIElement[];
      if (event.clientX < bounds.left || event.clientX > bounds.right) {
        return;
      }
      if (event.clientY < rows[0]?.getBoundingClientRect().top) {
        target = rows.find((row) => row !== currentDrag.item);
        if (target) queue.insertBefore(currentDrag.item, target);
      } else if (
        event.clientY > rows[rows.length - 1]?.getBoundingClientRect().bottom
      ) {
        queue.appendChild(currentDrag.item);
      }
      return;
    }
    if (target === currentDrag.item) {
      return;
    }
    const midpoint =
      target.getBoundingClientRect().top +
      target.getBoundingClientRect().height / 2;
    queue.insertBefore(
      currentDrag.item,
      event.clientY < midpoint ? target : target.nextElementSibling,
    );
  });

  queue.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    const currentDrag = drag;
    drag = null;
    currentDrag.item.classList.remove("queue-reordering");
    if (!currentDrag.moved) {
      return;
    }
    const queueState = state;
    if (!queueState) return;

    const rows = Array.from(queue.children) as HTMLLIElement[];
    const newIndex = rows.indexOf(currentDrag.item);
    if (newIndex < 0 || newIndex === currentDrag.oldIndex) {
      return;
    }

    function keyAt(row: HTMLLIElement, songs: QueuedSong[]) {
      const index = Number(row.querySelector(".queue-index")?.textContent) - 1;
      return songs[index].id;
    }

    const key = queueState.songQueue[currentDrag.oldIndex].id;
    const prevKey =
      newIndex > 0 ? keyAt(rows[newIndex - 1], queueState.songQueue) : null;
    const nextKey =
      newIndex < rows.length - 1
        ? keyAt(rows[newIndex + 1], queueState.songQueue)
        : null;

    const [queueEntry] = queueState.songQueue.splice(currentDrag.oldIndex, 1);
    queueState.songQueue.splice(newIndex, 0, queueEntry);
    rows.forEach((row, index) => {
      const queueIndex = row.querySelector(".queue-index");
      if (queueIndex) {
        queueIndex.textContent = String(index + 1);
      }
    });

    const body = new URLSearchParams({
      prev: prevKey == null ? "" : String(prevKey),
      element: String(key),
      next: nextKey == null ? "" : String(nextKey),
      csrfmiddlewaretoken: CSRF_TOKEN,
    });
    fetch(urls["musiq"]["reorder"], {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error("Queue reorder failed: " + response.status);
        }
      })
      .catch((error) => console.error(error));
  });

  queue.addEventListener("pointercancel", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    const currentDrag = drag;
    drag = null;
    currentDrag.item.classList.remove("queue-reordering");
    if (!currentDrag.moved) {
      return;
    }
    if (currentDrag.originalNext?.parentElement === queue) {
      queue.insertBefore(currentDrag.item, currentDrag.originalNext);
    } else {
      queue.appendChild(currentDrag.item);
    }
  });
}

function initialize() {
  if (window.location.pathname.endsWith("musiq/")) {
    onReady();
  }
}

whenReady(initialize);
