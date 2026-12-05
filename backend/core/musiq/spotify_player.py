"""This module interfaces with spotify."""

import logging
from contextlib import contextmanager
from typing import Iterator

import requests.exceptions
from spotipy import SpotifyException, SpotifyOauthError

from core.musiq.playback import PlaybackError
from core.musiq import player
from core.musiq.spotify import Spotify
from core.musiq import song_utils
from core.musiq.playback import Playback


@contextmanager
def spotify_api(reraise: bool = False, reset_error: bool = True) -> Iterator:
    """A context that should be used around every spotify api playback call.
    Catches common exceptions and deals with them."""
    try:
        yield
        # after a successful api call, there is no error with spotify
        if reset_error:
            player.set_playback_error(False)
    except (
        SpotifyException,
        SpotifyOauthError,
        requests.exceptions.ConnectionError,
    ) as e:
        logging.warning("Spotify API Error: %s", e)
        player.set_playback_error(True)
        if reraise:
            raise e


class SpotifyPlayer(player.Player):
    """Class containing methods to interface with Spotify."""

    def reconnect(self) -> bool:
        with spotify_api(reset_error=False):
            devices = Spotify.api.devices()
            for device in devices.get("devices", []):
                if device.get("is_active", False):
                    return True
        return False

    def start_song(self, song, catch_up: float | None):
        if song_utils.determine_url_type(song.external_url) != "spotify":
            logging.warning("tried to play non-spotify song with spotify player")
            raise PlaybackError("Not a Spotify song")
        try:
            with spotify_api(reraise=True):
                # volume doesn't work on most devices (=is ignored)
                # if catch_up is not None and catch_up >= 0:
                #    volume = Spotify.api.current_playback()["device"]["volume_percent"]
                #    Spotify.api.volume(0)
                Spotify.api.start_playback(uris=[song.internal_url])
                if catch_up is not None and catch_up >= 0:
                    Spotify.api.seek_track(catch_up)
                    # Spotify.api.volume(volume)
        except (
            SpotifyException,
            SpotifyOauthError,
            requests.exceptions.ConnectionError,
        ) as e:
            raise PlaybackError("Spotify API error") from e


def restart() -> None:
    with spotify_api():
        Spotify.api.seek_track(0)


def seek_backward(seek_distance: float) -> None:
    current_position = Playback.current_song_position()
    if current_position == -1:
        return
    with spotify_api():
        Spotify.api.seek_track(current_position - seek_distance * 1000)


def play() -> None:
    with spotify_api():
        Spotify.api.start_playback()


def pause() -> None:
    with spotify_api():
        Spotify.api.pause_playback()


def seek_forward(seek_distance: float) -> None:
    current_position = Playback.current_song_position()
    if current_position == -1:
        return
    with spotify_api():
        Spotify.api.seek_track(current_position - seek_distance * 1000)


def skip() -> None:
    with spotify_api():
        Spotify.api.next_track()


def set_volume(volume) -> None:
    try:
        with spotify_api(reraise=True):
            Spotify.api.volume(round(volume * 100))
    except SpotifyException as e:
        # Volume can't be set on all devices. Don't classify this as a playback error
        player.set_playback_error(False)
        raise PlaybackError("Can't set volume on this device") from e
