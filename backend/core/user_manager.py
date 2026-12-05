"""This module manages and counts user accesses and handles permissions."""

import re
import colorsys
import random
import time
from functools import wraps
from typing import cast, Literal
from collections.abc import Callable

import ipware
from django.contrib.sessions.models import Session
from django.core.handlers.wsgi import WSGIRequest
from django.conf import settings as conf
from django.db import transaction
from django.http import HttpResponse, HttpResponseBadRequest
from django.utils import timezone

from core import redis

# kick users after some time without any request
from core.settings import storage
from core.settings.storage import FraudPrevention
from core.settings.storage import Privileges
from core.util import extract_value

VOTE_EXPIRATION = 24 * 60 * 60


def has_controls(user) -> bool:
    return user.username == "mod" or is_admin(user)


def is_admin(user) -> bool:
    return user.is_superuser


def has_privilege(user, privilege: Privileges):
    if privilege == Privileges.everybody:
        return True
    if privilege == Privileges.mod and has_controls(user):
        return True
    if privilege == Privileges.admin and is_admin(user):
        return True
    return False


def update_user_count() -> None:
    """Recalculate the amount of currently active users."""
    now = time.time()
    redis.put("last_user_count_update", now)

    current_minute = int(now) // 60

    methods = ["session"]
    if (
        storage.get("fraud_detection")
        or storage.get("fraud_prevention") != storage.FraudPrevention.none
    ):
        # fingerprint information is only available if is enabled
        methods.append("ip")
    else:
        redis.put("user_ip_count", -1)
    if storage.get("fraud_prevention") == FraudPrevention.fingerprint:
        # fingerprint information is only available if is enabled
        methods.append("fingerprint")
    else:
        redis.put("user_fingerprint_count", -1)

    for method in methods:
        keys = [
            f"users_{method}:{minute}"
            for minute in range(current_minute - 59, current_minute + 1)
        ]
        members = set()
        for key in keys:
            members.update(redis.connection.smembers(key))
        count_key = f"user_{method}_count"
        count_key = cast(
            Literal["user_session_count", "user_ip_count", "user_fingerprint_count"],
            count_key,
        )
        redis.put(count_key, len(members))

    session_count = redis.get("user_session_count")
    ip_count = redis.get("user_ip_count")
    fingerprint_count = redis.get("user_fingerprint_count")
    redis.put(
        "full_user_count",
        f"{session_count} / "
        f"{ip_count if ip_count >= 0 else '?'} / "
        f"{fingerprint_count if fingerprint_count >= 0 else '?'}",
    )

    if (
        session_count >= 0
        and ip_count >= 0
        and storage.get("fraud_prevention") == storage.FraudPrevention.none
        and session_count > max(ip_count + 2, ip_count * 1.1)
    ):
        redis.put("fraud_detected", True)
    else:
        redis.put("fraud_detected", False)


def get_count() -> int:
    """Returns the number of currently active users.
    Updates this number after an interval since the last update."""
    if time.time() - redis.get("last_user_count_update") >= 60:
        update_user_count()

    count = -1
    if storage.get("fraud_prevention") == storage.FraudPrevention.none:
        count = redis.get("user_session_count")
    elif storage.get("fraud_prevention") == storage.FraudPrevention.ip:
        count = redis.get("user_ip_count")
    elif storage.get("fraud_prevention") == storage.FraudPrevention.fingerprint:
        count = redis.get("user_fingerprint_count")
    return count


def partymode_enabled() -> bool:
    return get_count() >= storage.get("people_to_party")


def get_client_ip(request: WSGIRequest) -> str:
    """Returns the origin IP of a given request or "" if not possible."""
    request_ip, _ = ipware.get_client_ip(
        request,
        proxy_trusted_ips=["172.16.0.0/12"] if conf.DOCKER else [],
    )
    if request_ip is None:
        request_ip = ""
    return request_ip


class UserUnidentifiable(Exception):
    """Raised when a request cannot be identified under the current fraud prevention regime.."""


def try_vote(
    request: WSGIRequest, queue_key: int, amount: int, initial_vote=False
) -> bool:
    """If the user can not vote any more for the song into the given direction, return False.
    If the user is allowed to vote, perform the vote and returns True.
    If voting eligibility could not be determined due to missing information, raise ValueError.
    """
    # Votes are stored twice in redis, in two different hashsets
    # once in votes:<queue_key>[<session/ip/fingerprint>] -> vote value
    # to efficiently get the list of cast votes per song for showing voting behavior
    # once in votes:<session/ip/fingerprint>[<queue_key>] -> vote value
    # to efficiently get how a user voted for syncing their client state

    identifications = _get_user_identifications(request)

    if (
        storage.get("fraud_prevention") == storage.FraudPrevention.ip
        and not identifications["ip"]
    ):
        # don't allow voting for empty ips if fraud prevention relies on it
        # otherwise allow all users with empty ip to be bundled together to user ''
        raise UserUnidentifiable
    if (
        storage.get("fraud_prevention") == storage.FraudPrevention.fingerprint
        and not identifications["fingerprint"]
    ):
        raise UserUnidentifiable

    song_to_vote = {
        method: f"votes:{method}-song:{identification}"
        for method, identification in identifications.items()
    }

    id_to_vote = {
        method: f"votes:song-{method}:{queue_key}" for method in identifications
    }

    allowed = True

    # redis transaction: https://github.com/Redis/redis-py#pipelines
    def check_entry(pipe) -> None:
        nonlocal allowed

        votes = {
            method: int(pipe.hget(song_to_vote[method], queue_key) or 0)
            for method, identification in identifications.items()
        }

        if storage.get("fraud_prevention") == storage.FraudPrevention.ip:
            if abs(votes["ip"] + amount) > 1:
                allowed = False
        elif storage.get("fraud_prevention") == storage.FraudPrevention.fingerprint:
            if abs(votes["fingerprint"] + amount) > 1:
                allowed = False
        # never check based on session alone, since client side checking offers the same protection

        if not allowed:
            return

        new_votes = {
            method: max(-1, min(1, vote + amount)) for method, vote in votes.items()
        }

        pipe.multi()

        if initial_vote:
            for method, identification in identifications.items():
                pipe.set(
                    f"votes:song-requester-{method}:{queue_key}",
                    identification,
                    ex=VOTE_EXPIRATION,
                )

        for method, identification in identifications.items():
            pipe.hset(id_to_vote[method], identification, new_votes[method])
            pipe.hexpire(id_to_vote[method], VOTE_EXPIRATION, identification)
            pipe.hset(song_to_vote[method], queue_key, new_votes[method])
            pipe.hexpire(song_to_vote[method], VOTE_EXPIRATION, queue_key)

    redis.connection.transaction(check_entry, *song_to_vote.values())

    return allowed


def _get_user_identifications(request: WSGIRequest) -> dict[str, str]:
    identifications = {
        "session": request.session.session_key or "",
    }
    if (
        storage.get("fraud_detection")
        or storage.get("fraud_prevention") != storage.FraudPrevention.none
    ):
        identifications["ip"] = get_client_ip(request)
    if (
        storage.get("fraud_prevention") == storage.FraudPrevention.fingerprint
        and "fingerprint" in request.POST
    ):
        # only track fingerprints if it is explicitly enabled
        # which is achieved by only tracking them if it is in the request
        # because clients only send it if it is enabled
        fingerprint = request.POST.get("fingerprint")
        if fingerprint is not None:
            identifications["fingerprint"] = fingerprint
    return identifications


def _get_next_color():
    with transaction.atomic():
        next_index = storage.get("next_color_index")
        storage.put("next_color_index", next_index + 1)

    offset = storage.get("color_offset")

    # approximation for the golden angle
    hue = offset + next_index * (137.508 / 360)
    color = colorsys.hsv_to_rgb(hue, 0.4, 1)

    rgb = "".join(f"{round(value * 255):02x}" for value in color)
    return f"#{rgb}"


def color_of(request: WSGIRequest) -> str | None:
    identifications = _get_user_identifications(request)
    user = None
    if storage.get("fraud_prevention") == storage.FraudPrevention.none:
        user = identifications["session"]
    elif storage.get("fraud_prevention") == storage.FraudPrevention.ip:
        user = identifications["ip"]
    elif storage.get("fraud_prevention") == storage.FraudPrevention.fingerprint:
        user = identifications.get("fingerprint", None)
        if user is None:
            # during the first page load no fingerprint is available
            # one will be assigned with the first vote sync
            # don't set a new color in the time between
            return None
    assert user is not None

    # no transaction because this is called many times and at worst race conditions would result
    # in a different color being set
    color = redis.connection.get(f"color:{user}")
    if color is None:
        color = _get_next_color()
        # set the color for all available identification methods
        # so the color persists when switching between them
        for identification in identifications.values():
            redis.connection.set(f"color:{identification}", color, ex=VOTE_EXPIRATION)
    return color


def set_user_color(request: WSGIRequest, color=None) -> HttpResponse:
    from core.musiq import musiq

    if color is None:
        color, response = extract_value(request.POST)
    else:
        response = HttpResponse()
    if not color or not re.match(r"^#[0-9a-f]{6}$", color):
        return HttpResponseBadRequest()

    identifications = _get_user_identifications(request)
    # set the color for all available identification methods so the color persists when switching
    for identification in identifications.values():
        redis.connection.set("color:" + identification, color, ex=VOTE_EXPIRATION)

    musiq.update_state()
    return response


def store_votes(votes: dict[str, str], fingerprint: str) -> bool:
    """Store the given votes in the internal data structures. Returns whether votes were stored."""
    fingerprint_song = f"votes:fingerprint-song:{fingerprint}"

    if redis.connection.exists(fingerprint_song) > 0:
        return False

    with redis.connection.pipeline(transaction=False) as pipe:

        # only store fingerprint votes. ip votes are stored all the time anyway
        for queue_key, vote in votes.items():
            song_fingerprint = f"votes:song-fingerprint:{queue_key}"

            pipe.hset(fingerprint_song, queue_key, vote)
            pipe.hexpire(fingerprint_song, VOTE_EXPIRATION, queue_key)  # type: ignore[attr-defined]
            pipe.hset(song_fingerprint, fingerprint, vote)
            pipe.hexpire(song_fingerprint, VOTE_EXPIRATION, fingerprint)  # type: ignore[attr-defined]
        pipe.execute()
    return True


def get_song_votes(
    queue_key: int,
) -> tuple[str | None, str | None, dict[str, str]]:
    votes = {}
    requester = None
    if storage.get("fraud_prevention") == storage.FraudPrevention.none:
        votes = redis.connection.hgetall(f"votes:song-session:{queue_key}")
        requester = redis.connection.get(f"votes:song-requester-session:{queue_key}")
    elif storage.get("fraud_prevention") == storage.FraudPrevention.ip:
        votes = redis.connection.hgetall(f"votes:song-ip:{queue_key}")
        requester = redis.connection.get(f"votes:song-requester-ip:{queue_key}")
    elif storage.get("fraud_prevention") == storage.FraudPrevention.fingerprint:
        votes = redis.connection.hgetall(f"votes:song-fingerprint:{queue_key}")
        requester = redis.connection.get(
            f"votes:song-requester-fingerprint:{queue_key}"
        )

    requester_vote = votes.get(requester, None)
    try:
        del votes[requester]
    except KeyError:
        pass
    return requester, requester_vote, votes


def get_user_votes(request: WSGIRequest) -> dict[str, str]:
    votes = {}
    if storage.get("fraud_prevention") == storage.FraudPrevention.ip:
        client_ip = get_client_ip(request)
        if not client_ip:
            raise ValueError
        votes = redis.connection.hgetall(f"votes:ip-song:{client_ip}")
    if storage.get("fraud_prevention") == storage.FraudPrevention.fingerprint:
        fingerprint = request.POST.get("fingerprint", "")
        if not fingerprint:
            raise ValueError
        votes = redis.connection.hgetall(f"votes:fingerprint-song:{fingerprint}")
    return votes


def tracked(
    func: Callable[[WSGIRequest], HttpResponse],
) -> Callable[[WSGIRequest], HttpResponse]:
    """A decorator that stores the last access for every connected user
    so the number of active users can be determined.
    Make sure that client requests to all tracked endpoints send the required data."""

    def _decorator(request: WSGIRequest) -> HttpResponse:
        # create a sessions if none exists (necessary for anonymous users)
        if not request.session or not request.session.session_key:
            # if there are no active sessions (= this is the first one)
            # reset the color index and choose a new offset.
            active_sessions = Session.objects.filter(
                expire_date__gte=timezone.now()
            ).count()
            if active_sessions == 0:
                storage.put("color_offset", random.random())
                storage.put("next_color_index", 0)

            request.session.save()

        now = time.time()
        minute = int(now) // 60

        identifications = _get_user_identifications(request)

        for method, identification in identifications.items():
            key = f"users_{method}:{minute}"

            pipe = redis.connection.pipeline()
            pipe.sadd(key, identification)
            pipe.expire(key, 70 * 60)
            pipe.execute()

        response = func(request)

        return response

    return wraps(func)(_decorator)
