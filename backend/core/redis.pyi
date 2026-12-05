from typing import Literal, overload

from redis import Redis

connection: Redis

def start() -> None: ...

class Event:
    def __init__(self, name: str) -> None: ...
    def wait(self, timeout: float | None = None) -> bool: ...
    def set(self) -> None: ...
    def clear(self) -> None: ...

@overload
def get(
    key: Literal[
        "playing",
        "paused",
        "playback_error",
        "stop_playback_loop",
        "has_internet",
        "mopidy_available",
        "youtube_available",
        "spotify_available",
        "jamendo_available",
        "fraud_detected",
    ]
) -> bool: ...
@overload
def get(
    key: Literal["user_session_count", "user_ip_count", "user_fingerprint_count"]
) -> int: ...
@overload
def get(
    key: Literal["last_user_count_update"]
) -> float: ...
@overload
def get(key: Literal["active_player", "full_user_count", "library_scan_progress"]) -> str: ...
@overload
def put(
    key: Literal[
        "playing",
        "paused",
        "playback_error",
        "stop_playback_loop",
        "has_internet",
        "mopidy_available",
        "youtube_available",
        "spotify_available",
        "jamendo_available",
        "fraud_detected",
    ],
    value: bool,
) -> None: ...
@overload
def put(
    key: Literal["user_session_count", "user_ip_count", "user_fingerprint_count"],
    value: int,
) -> None: ...
@overload
def put(
    key: Literal["last_user_count_update"],
    value: float,
) -> None: ...
@overload
def put(key: Literal["active_player", "full_user_count", "library_scan_progress"], value: str) -> None: ...
