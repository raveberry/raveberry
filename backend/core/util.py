"""This module provides app wide utility functions."""

from django.http import (
    HttpResponseForbidden,
    HttpResponseBadRequest,
    HttpResponse,
    QueryDict,
)


def strtobool(value: str) -> bool:
    value = value.lower()
    if value in ("y", "yes", "t", "true", "on", "1"):
        return True
    if value in ("n", "no", "f", "false", "off", "0"):
        return False
    raise ValueError(f"invalid truth value {value}")


def camelize(snake_dict: dict) -> dict:
    def camelize_str(snake: str) -> str:
        head, *tail = snake.split("_")
        return head + "".join(word.capitalize() for word in tail)

    return {camelize_str(k): v for k, v in snake_dict.items()}


def extract_value(request: QueryDict) -> tuple[str, HttpResponse]:
    value = request.get("value")
    if value is None:
        return "", HttpResponseBadRequest("value must be specified")
    return value, HttpResponse()


def csrf_failure(  # pylint: disable=unused-argument
    request, reason="", template_name=""
) -> HttpResponseForbidden:
    """A custom csrf failure view that fits inside a toast message."""
    return HttpResponseForbidden("Please reload")
