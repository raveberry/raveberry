"""This module defines the abstract interface to interface with playback software."""

from core import redis
from core.musiq import musiq
from core.settings import settings


def set_playback_error(error: bool) -> None:
    """Sets the playback error. Updates client state when the value changes."""
    if redis.get("playback_error") != error:
        redis.put("playback_error", error)
        musiq.update_state()
        settings.update_state()


class Player:
    """Class containing methods to interface with playback software."""

    def reconnect(self) -> bool:
        """Try to reconnect to the depended-on service.
        Returns True on success, False otherwise."""
        return True

    def start_song(self, song, catch_up: float | None):
        """Starts the specified song.
        Raises a PlaybackError on error."""
        raise NotImplementedError

    def has_error(self) -> bool:
        """Check whether the player has an error."""
        return False


def _active_player():
    """Looks up the currently active player and returns the respective class.
    This is necessary since the requests have no reference to a player object,
    so all methods need to be static.
    Thus no inheritance is possible, and needs to be faked here."""

    active_player = redis.get("active_player")
    if active_player == "mopidy":
        from core.musiq import mopidy_player

        return mopidy_player
    if active_player == "spotify":
        from core.musiq import spotify_player

        return spotify_player
    if active_player == "fake":
        from core.musiq import fake_player

        return fake_player
    return None


def restart() -> None:
    _active_player().restart()


def seek_backward(seek_distance: float) -> None:
    _active_player().seek_backward(seek_distance)


def play() -> None:
    _active_player().play()


def pause() -> None:
    _active_player().pause()


def seek_forward(seek_distance: float) -> None:
    _active_player().seek_forward(seek_distance)


def skip() -> None:
    _active_player().skip()


def set_volume(volume) -> None:
    _active_player().set_volume(volume)
