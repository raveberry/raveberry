"""This module handles all settings related to system configuration."""

from __future__ import annotations

import cachetools.func
import requests
from django.core.handlers.wsgi import WSGIRequest
from django.http import HttpResponse, HttpResponseBadRequest

from core.settings.settings import control


@cachetools.func.ttl_cache(ttl=60 * 60 * 24)
def fetch_latest_version() -> str:
    """Looks up the newest version number from PyPi and returns it."""
    data = requests.get("https://pypi.org/pypi/raveberry/json", timeout=10)
    data.raise_for_status()

    return data.json()["info"]["version"]


@control
def get_latest_version(_request: WSGIRequest) -> HttpResponse:
    try:
        latest_version = fetch_latest_version()
    except (requests.exceptions.ConnectionError, requests.HTTPError):
        return HttpResponseBadRequest("Error fetching latest version")
    return HttpResponse(latest_version)


@control
def get_changelog(_request: WSGIRequest) -> HttpResponse:
    changelog = requests.get(
        "https://raw.githubusercontent.com/raveberry/raveberry/master/CHANGELOG.md",
        timeout=10,
    ).text
    return HttpResponse(changelog)
