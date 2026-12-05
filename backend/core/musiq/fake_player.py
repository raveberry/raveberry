"""No-op player implementation used when no playback backend is available or desired."""

from core.musiq import player


class FakePlayer(player.Player):
    """Player implementation that accepts commands without producing audio."""

    def start_song(self, song, catch_up: float | None):
        pass


def restart() -> None:
    pass


def seek_backward(_seek_distance: float) -> None:
    pass


def play() -> None:
    pass


def pause() -> None:
    pass


def seek_forward(_seek_distance: float) -> None:
    pass


def skip() -> None:
    pass


def set_volume(_volume) -> None:
    pass
