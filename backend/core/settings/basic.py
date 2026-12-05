"""This module handles all basic settings."""

from __future__ import annotations

import subprocess

from django.core.handlers.wsgi import WSGIRequest
from django.http import HttpResponse, HttpResponseBadRequest

from core import redis, user_manager
from core.musiq import musiq
from core.settings import storage
from core.settings.settings import control
from core.util import strtobool, extract_value


def start() -> None:
    _check_internet()


def _check_internet() -> None:
    host = storage.get("connectivity_host")
    if not host:
        redis.put("has_internet", False)
        return
    response = subprocess.call(
        ["ping", "-c", "1", "-W", "3", host], stdout=subprocess.DEVNULL
    )
    if response == 0:
        redis.put("has_internet", True)
    else:
        redis.put("has_internet", False)


@control
def set_interactivity(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    if value not in [
        getattr(storage.Interactivity, attr)
        for attr in dir(storage.Interactivity)
        if not attr.startswith("__")
    ]:
        return HttpResponseBadRequest("Invalid value")
    storage.put("interactivity", value)
    return response


@control
def set_color_indication(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    if value not in [
        getattr(storage.Privileges, attr)
        for attr in dir(storage.Privileges)
        if not attr.startswith("__")
    ]:
        return HttpResponseBadRequest("Invalid value")
    storage.put("color_indication", value)
    return response


@control
def update_user_count(_request: WSGIRequest) -> None:
    """Force an update on the active user count."""
    user_manager.update_user_count()


@control
def set_fraud_detection(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("fraud_detection", strtobool(value))
    if not strtobool(value):
        redis.put("fraud_detected", False)
    return response


@control
def set_fraud_prevention(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    if value not in [
        getattr(storage.FraudPrevention, attr)
        for attr in dir(storage.FraudPrevention)
        if not attr.startswith("__")
    ]:
        return HttpResponseBadRequest("Invalid value")
    storage.put("fraud_prevention", value)
    if value != storage.FraudPrevention.none:
        # even if fraud is still detected, there is nothing more the admin can do
        # so don't show the banner anymore
        redis.put("fraud_detected", False)
    if value == storage.FraudPrevention.fingerprint:
        # fingerprints are only generated after enabling this option
        # in order for the server to be able to check voting behavior,
        # previous votes need to be sent to the server.
        # Malicious use of this endpoint is limited
        # by only allowing it to happen a short time after enabling this option
        # Since clients can only send their votes if the webpage is active,
        # it can not be too short though
        redis.connection.set("allow_client_to_server_vote_sync", "True", ex=60 * 5)
    # send a musiq state so all clients know to potentially enable fingerprinting
    musiq.update_state()
    return response


@control
def set_downvotes_to_kick(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("downvotes_to_kick", int(value))
    return response


@control
def set_logging_enabled(request: WSGIRequest) -> HttpResponse:
    """Enables or disables logging of requests and play logs based on the given value."""
    value, response = extract_value(request.POST)
    storage.put("logging_enabled", strtobool(value))
    return response


@control
def set_hashtags_active(request: WSGIRequest) -> HttpResponse:
    """Enables or disables whether hashtags become active by default based on the given value."""
    value, response = extract_value(request.POST)
    storage.put("hashtags_active", strtobool(value))
    return response


@control
def set_privileged_stream(request: WSGIRequest) -> HttpResponse:
    """Sets whether only privileged users can access audio streaming based on the given value."""
    value, response = extract_value(request.POST)
    storage.put("privileged_stream", strtobool(value))
    return response


@control
def set_online_suggestions(request: WSGIRequest) -> HttpResponse:
    """Enables or disables online suggestions based on the given value."""
    value, response = extract_value(request.POST)
    storage.put("online_suggestions", strtobool(value))
    return response


@control
def set_number_of_suggestions(request: WSGIRequest) -> HttpResponse:
    """Set the number of archived suggestions based on the given value."""
    value, response = extract_value(request.POST)
    storage.put("number_of_suggestions", int(value))
    return response


@control
def set_connectivity_host(request: WSGIRequest) -> HttpResponse:
    """Sets the host that is pinged to check the internet connection."""
    value, response = extract_value(request.POST)
    storage.put("connectivity_host", value)
    return response


@control
def check_internet(_request: WSGIRequest) -> None:
    _check_internet()


@control
def set_new_music_only(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("new_music_only", strtobool(value))
    return response


@control
def set_enqueue_first(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("enqueue_first", strtobool(value))
    return response


@control
def set_song_cooldown(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("song_cooldown", float(value))
    return response


@control
def set_max_download_size(request: WSGIRequest) -> HttpResponse:
    """Sets the maximum amount of MB that are allowed for a song that needs to be downloaded."""
    value, response = extract_value(request.POST)
    storage.put("max_download_size", float(value))
    return response


@control
def set_max_playlist_items(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("max_playlist_items", int(value))
    return response


@control
def set_max_queue_length(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("max_queue_length", int(value))
    return response


@control
def set_additional_keywords(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("additional_keywords", value)
    return response


@control
def set_forbidden_keywords(request: WSGIRequest) -> HttpResponse:
    value, response = extract_value(request.POST)
    storage.put("forbidden_keywords", value)
    return response


@control
def set_people_to_party(request: WSGIRequest) -> HttpResponse:
    """Sets the amount of active clients needed to enable partymode."""
    value, response = extract_value(request.POST)
    storage.put("people_to_party", int(value))
    return response
