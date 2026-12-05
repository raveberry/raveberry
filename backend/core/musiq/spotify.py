"""This module contains all Spotify related code."""

from __future__ import annotations

import json
from types import MethodType
from urllib.parse import urlparse

import spotipy
from django.http.response import HttpResponse
from spotipy import SpotifyOAuth, SpotifyStateError

from core.musiq import song_utils
from core.musiq.playlist_provider import PlaylistProvider
from core.musiq.song_provider import SongProvider
from core.settings import storage


class StaticProperty(property):
    """Property descriptor that allows accessing functions as if they were attributes."""

    def __get__(self, cls, owner):
        return classmethod(self.fget).__get__(None, owner)()


def _get_auth_response_storage(self, _open_browser: bool = False):
    response = storage.get("spotify_authorized_url")
    state, code = SpotifyOAuth.parse_auth_response_url(response)
    if self.state is not None and self.state != state:
        raise SpotifyStateError(self.state, state)
    return code


class DatabaseCacheHandler(spotipy.CacheHandler):
    """A cache handler for spotipy OAuth that stores the token info in the database."""

    def get_cached_token(self):
        token_info = storage.get("spotipy_token_info")
        if not token_info:
            return None
        return json.loads(token_info)

    def save_token_to_cache(self, token_info):
        storage.put("spotipy_token_info", json.dumps(token_info))


class Spotify:
    """This class contains code for both the song and playlist provider"""

    _api = None  # type: ignore[assignment]

    @staticmethod
    def create_api():
        client_id = storage.get(key="spotify_client_id")
        client_secret = storage.get(key="spotify_client_secret")
        redirect_uri = storage.get(key="spotify_redirect_uri")
        scope = (
            "user-read-playback-state user-modify-playback-state user-library-read "
            "playlist-read-private playlist-read-collaborative"
        )

        auth_manager = SpotifyOAuth(
            client_id=client_id,
            client_secret=client_secret,
            redirect_uri=redirect_uri,
            scope=scope,
            cache_handler=DatabaseCacheHandler(),
            open_browser=False,
        )
        # Usually, a browser window is opened to authorize the Spotify client
        # Since Raveberry might run anywhere, we need to avoid this
        # Instead of interactive authorization, we patch in a separate method
        # that uses the previously provided value from the database
        # pylint: disable=protected-access
        auth_manager._get_auth_response_interactive = MethodType(
            _get_auth_response_storage,
            auth_manager,
        )

        Spotify._api = spotipy.Spotify(auth_manager=auth_manager)
        return Spotify._api

    # The decorator transforms api(cls) into a class-bound descriptor, self is not passed.
    @StaticProperty
    def api(cls):  # pylint: disable=no-self-argument
        """Returns the spotify client if it was already created.
        If not, it is created using the spotify credentials from the database."""
        if cls._api is None:
            cls.create_api()
        return cls._api

    def get_search_suggestions(
        self, query: str, playlist: bool
    ) -> list[tuple[str, str]]:
        """Returns a list of suggested items for the given query.
        Returns playlists if :param playlist: is True, songs otherwise."""
        result = self.api.search(
            query, limit=20, type="playlist" if playlist else "track"
        )

        if playlist:
            items = result["playlists"]["items"]
        else:
            items = result["tracks"]["items"]

        suggestions = []
        for item in items:
            external_url = item["external_urls"]["spotify"]
            title = item["name"]
            if playlist:
                displayname = title
            else:
                artist = item["artists"][0]["name"]
                # apply filter from the settings
                if song_utils.is_forbidden(artist) or song_utils.is_forbidden(title):
                    continue
                displayname = song_utils.displayname(artist, title)
            suggestions.append((displayname, external_url))

        # remove duplicates and filter by keywords
        chosen_displaynames = set()
        unique_suggestions = []
        for suggestion in suggestions:
            if suggestion[0] in chosen_displaynames:
                continue
            unique_suggestions.append(suggestion)
            chosen_displaynames.add(suggestion[0])
        return unique_suggestions


class SpotifySongProvider(SongProvider, Spotify):
    """This class handles songs from Spotify."""

    @staticmethod
    def get_id_from_external_url(url: str) -> str:
        return urlparse(url).path.split("/")[-1]

    @staticmethod
    def get_id_from_internal_url(url: str) -> str:
        return url.split(":")[-1]

    def __init__(self, query: str | None, key: int | None) -> None:
        self.type = "spotify"
        super().__init__(query, key)

    def check_available(self) -> bool:
        if not self.gather_metadata():
            return False
        # the default "High" bitrate is 160kbps
        # estimate the size of a song by multiplying with its duration
        size = self.metadata["duration"] * 160 / 8 * 1000
        return self.check_not_too_large(size)

    def gather_metadata(self) -> bool:
        if not self.id:
            results = self.api.search(self.query, type="track")

            result = self.first_unfiltered_item(
                results["tracks"]["items"],
                lambda item: (item["artists"][0]["name"], item["name"]),
            )
            if not result:
                return False
            self.id = result["id"]
        else:
            result = self.api.track(self.id)
        assert result
        try:
            self.metadata["artist"] = result["artists"][0]["name"]
            self.metadata["title"] = result["name"]
            self.metadata["duration"] = result["duration_ms"] / 1000
            self.metadata["internal_url"] = result["uri"]
            self.metadata["external_url"] = result["external_urls"]["spotify"]
            self.metadata["stream_url"] = None
            self.metadata["cached"] = False
        except KeyError:
            self.error = "No song found"
            return False
        return True

    def _get_internal_url(self) -> str:
        if not self.id:
            raise ValueError()
        return "spotify:track:" + self.id

    def get_external_url(self) -> str:
        if not self.id:
            raise ValueError()
        return "https://open.spotify.com/track/" + self.id

    def get_suggestion(self) -> str:
        result = self.api.recommendations(limit=1, seed_tracks=[self.id])

        try:
            external_url = result["tracks"][0]["external_urls"]["spotify"]
        except (IndexError, KeyError) as error:
            self.error = "no recommendation found"
            raise ValueError("No suggested track") from error

        return external_url

    def request_radio(self, session_key: str) -> HttpResponse:
        result = self.api.recommendations(
            limit=storage.get("max_playlist_items"), seed_tracks=[self.id]
        )

        for track in result["tracks"]:
            external_url = track["external_urls"]["spotify"]
            provider = SpotifySongProvider(external_url, None)
            provider.request("", archive=False, manually_requested=False)

        return HttpResponse("queueing radio")


class SpotifyPlaylistProvider(PlaylistProvider, Spotify):
    """This class handles Spotify Playlists."""

    @staticmethod
    def get_id_from_external_url(url: str) -> str | None:
        if not (
            url.startswith("https://open.spotify.com/playlist/")
            or url.startswith("https://open.spotify.com/artist/")
            or url.startswith("https://open.spotify.com/album/")
        ):
            return None
        return urlparse(url).path.split("/")[-1]

    def __init__(self, query: str | None, key: int | None) -> None:
        self.type = "spotify"
        # can be one of playlists, artists or albums
        # defaults to playlist, only changes if an artist or album is found during search_id
        # this type is not reflected in list_id. Thus, ArchivedPlaylist entries do not know
        # what kind of collection of songs they are.
        # This is considered acceptable, generating external urls from playlist is never required
        # and finding cached lists still works as extracted ids still match
        self._spotify_type = "playlist"
        if query:
            if query.startswith("https://open.spotify.com/playlist/"):
                self._spotify_type = "playlist"
            elif query.startswith("https://open.spotify.com/artist/"):
                self._spotify_type = "artist"
            elif query.startswith("https://open.spotify.com/album/"):
                self._spotify_type = "album"
            super().__init__(query, key)

    def search_id(self) -> str | None:
        result = self.api.search(self.query, limit=1, type="album,artist,playlist")

        try:
            list_info = result["albums"]["items"][0]
            self._spotify_type = "album"
        except IndexError:
            try:
                list_info = result["artists"]["items"][0]
                self._spotify_type = "artist"
            except IndexError:
                try:
                    list_info = result["playlists"]["items"][0]
                    self._spotify_type = "playlist"
                except IndexError:
                    self.error = "No playlist found"
                    return None

        list_id = list_info["id"]
        self.title = list_info["name"]

        return list_id

    def fetch_metadata(self) -> bool:
        if self.title is None:
            if self._spotify_type == "playlist":
                result = self.api.playlist(self.id, fields="name")
            elif self._spotify_type == "artist":
                result = self.api.artist(self.id)
            elif self._spotify_type == "album":
                result = self.api.album(self.id)
            else:
                assert False
            self.title = result["name"]

        # download at most 50 tracks for a playlist (spotifys maximum)
        # for more tracks paging would need to be implemented
        if self._spotify_type == "playlist":
            result = self.api.playlist_tracks(
                self.id,
                fields="items(track(external_urls(spotify)))",
                limit=storage.get("max_playlist_items"),
            )
            track_infos = result["items"]
            for track_info in track_infos:
                try:
                    self.urls.append(track_info["track"]["external_urls"]["spotify"])
                except KeyError:
                    # skip songs that have no urls
                    pass
        elif self._spotify_type == "artist":
            result = self.api.artist_top_tracks(
                self.id, limit=storage.get("max_playlist_items")
            )
            tracks = result["tracks"]
            for track in tracks:
                self.urls.append(track["external_urls"]["spotify"])
        elif self._spotify_type == "album":
            result = self.api.album_tracks(
                self.id,
                limit=storage.get("max_playlist_items"),
            )
            tracks = result["items"]
            for track in tracks:
                self.urls.append(track["external_urls"]["spotify"])

        return True
