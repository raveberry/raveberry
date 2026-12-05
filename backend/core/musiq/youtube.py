"""This module contains all Youtube related code."""

# We need to access yt-dlp's internal methods for some features
# pylint: disable=protected-access

from __future__ import annotations

import logging
import os
import pickle
import urllib.parse
from contextlib import contextmanager
from typing import Any, cast
from collections.abc import Iterator, Mapping
from urllib.parse import parse_qs, urlparse

import requests
import yt_dlp
import yt_dlp.utils.networking
import ytmusicapi
from django.conf import settings
from django.http.response import HttpResponse

from core.musiq import musiq, song_utils
from core.musiq.playlist_provider import PlaylistProvider
from core.musiq.song_provider import SongProvider
from core.settings import storage


@contextmanager
def youtube_session() -> Iterator[requests.Session]:
    """This context opens a requests session and loads the youtube cookies file."""

    cookies_path = os.path.join(settings.BASE_DIR, "config/youtube_cookies.pickle")
    session = requests.session()
    # Have yt-dlp deal with consent cookies etc to setup a valid session
    extractor = yt_dlp.extractor.youtube.YoutubeIE()  # type: ignore[attr-defined]
    extractor._downloader = yt_dlp.YoutubeDL()
    extractor.initialize()
    session.cookies.update(extractor._downloader.cookiejar)

    try:
        if os.path.getsize(cookies_path) > 0:
            with open(cookies_path, "rb") as cookies_file:
                session.cookies.update(pickle.load(cookies_file))
    except FileNotFoundError:
        pass

    headers = {"User-Agent": yt_dlp.utils.networking.random_user_agent()}
    session.headers.update(headers)
    yield session

    with open(cookies_path, "wb") as cookies_file:
        pickle.dump(session.cookies, cookies_file)


class YoutubeDLLogger:
    """This logger class is used to log process of yt-dlp downloads."""

    def debug(self, message: str) -> None:
        logging.debug(message)

    def info(self, message: str) -> None:
        logging.info(message)

    def warning(self, message: str, **_kwargs) -> None:
        logging.warning(message)

    def error(self, message: str) -> None:
        logging.error(message)

    def stdout(self, message: str) -> None:
        logging.info(message)

    def stderr(self, message: str) -> None:
        logging.error(message)


class Youtube:
    """This class contains code for both the song and playlist provider"""

    used_info_dict_keys = {"id", "filesize", "url", "_type", "title", "entries"}

    @staticmethod
    def get_ydl_opts() -> yt_dlp._YoutubeDLOptions:
        """This method returns a dictionary containing sensible defaults for yt-dlp options.
        It is roughly equivalent to the following command:
        yt-dlp --format bestaudio[ext=m4a]/best[ext=m4a] --output '%(id)s.%(ext)s' \
            --no-playlist --no-cache-dir --write-thumbnail --default-search auto \
            --add-metadata --embed-thumbnail
        """
        postprocessors: list[Mapping[str, Any]] = [
            {"key": "FFmpegMetadata"},
            {
                "key": "EmbedThumbnail",
                # overwrite any thumbnails already present
                "already_have_thumbnail": True,
            },
        ]
        return {
            "format": "bestaudio[ext=m4a]/best[ext=m4a]",
            "outtmpl": os.path.join(settings.SONGS_CACHE_DIR, "%(id)s.%(ext)s"),
            "noplaylist": True,
            "color": {"stdout": "no_color", "stderr": "no_color"},
            "writethumbnail": True,
            "default_search": "auto",
            "postprocessors": postprocessors,
            "logger": YoutubeDLLogger(),
        }

    @staticmethod
    def get_search_suggestions(query: str) -> list[str]:
        suggestions = ytmusicapi.YTMusic().get_search_suggestions(query)
        try:
            if suggestions[0] == query:
                suggestions = suggestions[1:]
        except IndexError:
            return []
        suggestions = cast(list[str], suggestions)
        return suggestions


class YoutubeSongProvider(SongProvider, Youtube):
    """This class handles songs from Youtube."""

    @staticmethod
    def get_id_from_external_url(url: str) -> str:
        return parse_qs(urlparse(url).query)["v"][0]

    def __init__(self, query: str | None, key: int | None) -> None:
        self.type = "youtube"
        super().__init__(query, key)
        self.info_dict: dict[str, Any] = {}

    def check_cached(self) -> bool:
        if not self.id:
            # id could not be extracted from query, needs to be serched
            return False
        if storage.get("output") == "client":
            # youtube streaming links need to be fetched each time the song is requested
            return False
        return os.path.isfile(self.get_path())

    def check_available(self) -> bool:
        info_dict: dict[str, Any] | None = None

        def extract_info(song_id: str) -> bool:
            nonlocal info_dict
            try:
                with yt_dlp.YoutubeDL(Youtube.get_ydl_opts()) as ydl:
                    info_dict = cast(
                        dict[str, Any], ydl.extract_info(song_id, download=False)
                    )
                    return True
            except (yt_dlp.utils.ExtractorError, yt_dlp.utils.DownloadError) as error:
                logging.warning("error during availability check for %s:", song_id)
                logging.warning(error)
            return False

        if self.id:
            # do not search if an id is already present
            extract_info(self.id)
        else:
            # do not filter to only receive "song" results, because we would skip the top result
            assert self.query is not None
            results = ytmusicapi.YTMusic().search(self.query)
            for result in results:
                if result["resultType"] not in ("video", "song"):
                    continue
                if song_utils.is_forbidden(result["title"]):
                    continue
                if extract_info(result["videoId"]):
                    break

        if not info_dict:
            self.error = "No songs found"
            return False

        self.id = info_dict.get("id")

        return self.check_not_too_large(info_dict.get("filesize"))

    def _download(self) -> bool:
        download_error = None
        location = None

        try:
            with yt_dlp.YoutubeDL(Youtube.get_ydl_opts()) as ydl:
                ydl.download([self.get_external_url()])

            location = self.get_path()
            base = os.path.splitext(location)[0]
            thumbnail = base + ".jpg"
            try:
                os.remove(thumbnail)
            except FileNotFoundError:
                logging.info("tried to delete %s but does not exist", thumbnail)

        except yt_dlp.utils.DownloadError as error:
            download_error = error

        if download_error is not None or location is None:
            logging.error("accessible video could not be downloaded: %s", self.id)
            logging.error("location: %s", location)
            logging.error(download_error)
            return False
        return True

    def make_available(self) -> bool:
        if os.path.isfile(self.get_path()):
            # don't download the file if it is already cached
            return True
        musiq.update_state()
        return self._download()

    def get_path(self) -> str:
        if not self.id:
            raise ValueError()
        return song_utils.get_path(self.id + ".m4a")

    def _get_internal_url(self) -> str:
        return "file://" + urllib.parse.quote(self.get_path())

    def get_external_url(self) -> str:
        if not self.id:
            raise ValueError()
        return "https://www.youtube.com/watch?v=" + self.id

    def gather_metadata(self) -> bool:
        self.metadata = self.get_local_metadata(self.get_path())
        return True

    def get_suggestion(self) -> str:
        assert self.id
        result = ytmusicapi.YTMusic().get_watch_playlist(self.id, limit=2)
        tracks = result["tracks"]
        # the first entry usually is the song itself -> use the second one
        assert isinstance(tracks, list)
        suggested_id = tracks[1]["videoId"]
        return "https://www.youtube.com/watch?v=" + suggested_id

    def request_radio(self, session_key: str) -> HttpResponse:
        if not self.id:
            raise ValueError()

        result = ytmusicapi.YTMusic().get_watch_playlist(
            self.id, limit=storage.get("max_playlist_items"), radio=True
        )
        radio_id = result["playlistId"]

        provider = YoutubePlaylistProvider("", None)
        assert isinstance(radio_id, str)
        provider.id = radio_id
        provider.title = radio_id
        for entry in result["tracks"] or []:
            assert not isinstance(entry, str)
            provider.urls.append("https://www.youtube.com/watch?v=" + entry["videoId"])
        provider.request("", archive=False, manually_requested=False)
        return HttpResponse("queueing radio (might take some time)")


class YoutubePlaylistProvider(PlaylistProvider, Youtube):
    """This class handles Youtube Playlists."""

    @staticmethod
    def get_id_from_external_url(url: str) -> str | None:
        try:
            list_id = parse_qs(urlparse(url).query)["list"][0]
        except KeyError:
            return None
        return list_id

    def __init__(self, query: str | None, key: int | None) -> None:
        self.type = "youtube"
        super().__init__(query, key)

    def is_radio(self) -> bool:
        if not self.id:
            raise ValueError()
        return self.id.startswith("RD")

    def search_id(self) -> str | None:
        assert self.query is not None
        results = ytmusicapi.YTMusic().search(self.query)

        for result in results:
            if result["resultType"] not in (
                "playlist",
                "community_playlist",
                "featured_playlist",
            ):
                continue
            if "browseId" not in result or not result["browseId"]:
                continue
            # remove the preceding "VL" from the playlist id
            list_id = result["browseId"][2:]
            return list_id
        return None

    def fetch_metadata(self) -> bool:
        assert self.id

        # radio playlists are prefilled when requesting them
        if self.title and self.urls:
            return True

        result = ytmusicapi.YTMusic().get_playlist(self.id)

        assert self.id == result["id"]
        self.title = result["title"]
        for entry in result["tracks"]:
            if "videoId" not in entry or not entry["videoId"]:
                continue
            self.urls.append("https://www.youtube.com/watch?v=" + entry["videoId"])
        assert self.key is None

        return True
