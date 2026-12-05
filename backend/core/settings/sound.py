"""This module handles all settings related to sound output."""

from __future__ import annotations

from django.core.handlers.wsgi import WSGIRequest
from django.http import HttpResponse, HttpResponseBadRequest, JsonResponse

from core import redis
from core.musiq import playback
from core.models import CurrentSong
from core.settings import storage
from core.settings.settings import control


@control
def list_outputs(_request: WSGIRequest) -> JsonResponse:
    """Returns a list of all sound output devices currently available."""
    fake = {"id": "fake", "name": "No playback"}
    mopidy = {"id": "mopidy", "name": "Mopidy playback"}
    client = {"id": "client", "name": "Browser playback"}

    sinks = [fake, client]
    if redis.get("mopidy_available"):
        sinks.append(mopidy)
    if storage.get("spotify_enabled"):
        from core.musiq.spotify import Spotify

        for device in Spotify.api.devices()["devices"]:
            sinks.append(
                {"id": f"spotify-{device['id']}", "name": f"[spotify] {device['name']}"}
            )

    return JsonResponse(sinks, safe=False)


def _set_output(output: str) -> HttpResponse:
    use_spotify_player = False

    if output.startswith("spotify-") and storage.get("spotify_enabled"):
        output = output[len("spotify-") :]
        from core.musiq.spotify import Spotify

        from spotipy import SpotifyException

        try:
            Spotify.api.transfer_playback(output)
        except SpotifyException:
            return HttpResponseBadRequest("Device not available")
        use_spotify_player = True

    if use_spotify_player:
        redis.put("active_player", "spotify")
    elif output == "mopidy":
        redis.put("active_player", "mopidy")
    elif output in ["client", "fake"]:
        redis.put("active_player", "fake")
    else:
        return HttpResponseBadRequest("Invalid output selected")

    return HttpResponse(f"Output was set to {redis.get('active_player')}.")


@control
def set_output(request: WSGIRequest) -> HttpResponse:
    """Sets the given device as output device."""
    output = request.POST.get("value")
    if not output:
        return HttpResponseBadRequest("No output selected")

    if output == storage.get("output"):
        return HttpResponseBadRequest("Output unchanged")

    storage.put("output", output)

    return _set_output(output)


@control
def reconnect_player(_request: WSGIRequest) -> None:
    playback.reconnect_now.set()


@control
def delete_current_song(_request: WSGIRequest) -> HttpResponse:
    try:
        current_song = CurrentSong.objects.get()
        current_song.delete()
        return HttpResponse()
    except CurrentSong.DoesNotExist:
        return HttpResponseBadRequest("No song playing")
