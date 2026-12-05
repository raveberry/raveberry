"""This module provides functionality to interface with Redis."""

import time
from ast import literal_eval
from typing import Any

from django.conf import settings as conf
from redis import Redis

from core.util import strtobool

# locks:
# mopidy_lock:  controlling mopidy api accesses

# values:
# maps key to default and type of value
defaults = {
    # playback
    "active_player": "fake",
    "playing": False,
    "paused": False,
    "playback_error": False,
    "stop_playback_loop": False,
    # settings
    "has_internet": False,
    "mopidy_available": False,
    "youtube_available": False,
    "spotify_available": False,
    "jamendo_available": False,
    "library_scan_progress": "0 / 0 / 0",
    # user manager
    "last_user_count_update": 0.0,
    "user_session_count": 0,
    "user_ip_count": 0,
    "user_fingerprint_count": 0,
    "full_user_count": "? / ? / ?",
    "fraud_detected": False,
    "last_requests": {},
}

connection = Redis(host=conf.REDIS_HOST, port=conf.REDIS_PORT, decode_responses=True)


def start() -> None:
    connection.delete("stop_playback_loop")
    connection.delete("playback_error")
    connection.delete("mopidy_lock")
    connection.delete("queue_changed:set")
    connection.delete("reconnect_now:set")


def get(key: str) -> bool | int | float | str | list | dict | tuple:
    """This method returns the value for the given :param key: from redis.
    Vaules of non-existing keys are set to their respective default value."""
    # values are stored as string in redis
    # cast the value to its respective type, defined by the default value, before returning it
    default = defaults[key]
    value = connection.get(key)
    if value is None:
        return default
    if isinstance(default, bool):
        return strtobool(value)
    if isinstance(default, (list, dict, tuple)):
        # evaluate the stored literal
        return literal_eval(value)
    return type(default)(value)


def put(key: str, value: Any, expire: float | None = None) -> None:
    """This method sets the value for the given :param key: to the given :param value:.
    If set, the key will expire after :param ex: seconds."""
    connection.set(key, str(value), ex=expire)


class Event:
    """A class that provides basic functionality similar to threading.Event using redis."""

    def __init__(self, name: str) -> None:
        self.key = f"{name}:set"
        self.channel = name

    def is_set(self) -> bool:
        return connection.exists(self.key) > 0

    def wait(self, timeout: float | None = None) -> bool:
        deadline = None if timeout is None else time.monotonic() + max(0, timeout)
        pubsub = connection.pubsub(ignore_subscribe_messages=True)
        try:
            pubsub.subscribe(self.channel)

            while True:
                if self.is_set():
                    return True

                remaining = None if deadline is None else deadline - time.monotonic()
                if remaining is not None and remaining <= 0:
                    return self.is_set()  # Catch a set at the timeout boundary.

                message = pubsub.get_message(
                    ignore_subscribe_messages=True, timeout=remaining
                )
                if message is None:
                    continue
        finally:
            pubsub.close()

    def set(self) -> None:
        """Set the event and wake up all waiting threads."""
        connection.set(self.key, "1")
        connection.publish(self.channel, "")

    def clear(self) -> None:
        """Clear this Event, making threads wait for it."""
        connection.delete(self.key)
