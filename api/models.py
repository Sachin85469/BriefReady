"""Typed zero-dependency data models and allowlists for the optional review API."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any, Literal

ALLOWED_CHECKS: tuple[str, ...] = (
    "check_domain",
    "check_ownership",
    "check_conflict",
    "check_scope",
)

# Exact 23 QuestionField keys from web/src/questions/questionBank.ts.
QUESTION_FIELDS: tuple[str, ...] = (
    "purpose",
    "goal",
    "users",
    "launch",
    "launchScope",
    "featureScope",
    "accessTiming",
    "orderScope",
    "launchDate",
    "images",
    "imageSupply",
    "imageCount",
    "licences",
    "budgetAndRevisions",
    "budget",
    "revisions",
    "hostingAndCopy",
    "hosting",
    "copy",
    "signOff",
    "approver",
    "acceptanceCriteria",
    "style",
)

ALLOWED_FIELDS: frozenset[str] = frozenset(
    (
        *QUESTION_FIELDS,
        "order history",
        "orderHistory",
        "website",
        "access",
        "payments",
    )
)

MASK_PLACEHOLDER_TOKENS: tuple[str, ...] = (
    "[contact]",
    "[email]",
    "[phone]",
    "[redacted]",
    "[masked]",
    "[name]",
    "[address]",
    "[client]",
    "[company]",
    "[id]",
    "[amount]",
    "[url]",
)

_MASK_INNER_WS = r"[ \t\u00a0]*"
_MASK_TOKEN_BODY = (
    rf"{_MASK_INNER_WS}"
    r"(?=[a-z0-9_ -]{0,63}[a-z])"
    r"[a-z0-9_-](?:[a-z0-9_ -]{0,62}[a-z0-9_-])?"
    rf"{_MASK_INNER_WS}"
)

MASK_PLACEHOLDER_RE: re.Pattern[str] = re.compile(
    rf"(?:"
    rf"\[{_MASK_TOKEN_BODY}\]"
    rf"|\<{_MASK_TOKEN_BODY}\>"
    rf"|\{{\{{{_MASK_TOKEN_BODY}\}}\}}"
    rf"|\{{{_MASK_TOKEN_BODY}\}}"
    rf")",
    re.IGNORECASE,
)

FORBIDDEN_REQUEST_KEYS: frozenset[str] = frozenset(
    (
        "privatenotes",
        "privatenote",
        "rawtext",
        "originaltext",
        "maskmap",
        "history",
        "previousbrief",
        "apikey",
        "secret",
        "secrets",
        "token",
        "password",
        "credentials",
        "rankingreason",
        "rankingreasons",
        "internalnotes",
        "internalnote",
        "lastcopy",
        "sentcopy",
        "authorization",
        "fullrequest",
    )
)

ALLOWED_TOP_LEVEL_REQUEST_KEYS: frozenset[str] = frozenset(
    (
        "request_id",
        "project_id",
        "draft_revision",
        "mask_revision",
        "source_revision",
        "clauses",
        "declarations",
    )
)

ALLOWED_CLAUSE_KEYS: frozenset[str] = frozenset(("clause_id", "text"))

ALLOWED_DECLARATION_KEYS: frozenset[str] = frozenset(
    (
        "consent_granted",
        "age_eligible",
        "professional_use",
        "region_supported",
        "funding_approved",
    )
)

ALLOWED_SUGGESTION_KEYS: frozenset[str] = frozenset(
    ("tool_name", "field", "clause_id", "quote", "note")
)

PROVIDER_OUTCOME_STATUSES: tuple[str, ...] = (
    "ok",
    "unavailable",
    "timeout",
    "rate_limited",
    "refused",
    "server_error",
)

ProviderOutcomeStatus = Literal[
    "ok",
    "unavailable",
    "timeout",
    "rate_limited",
    "refused",
    "server_error",
]


@dataclass(frozen=True)
class ServiceConfig:
    """Operational bounds and switches for the optional review API."""

    ai_enabled: bool = False
    max_body_bytes: int = 32_768
    max_clauses: int = 20
    max_clause_chars: int = 2_000
    max_quote_chars: int = 500
    max_note_chars: int = 1_000
    max_output_suggestions: int = 5
    rate_limit_per_ip: int = 10
    rate_limit_per_project: int = 20
    rate_limit_window_seconds: int = 60
    timeout_seconds: float = 15.0
    store: bool = False

    def __post_init__(self) -> None:
        if type(self.store) is not bool or self.store is not False:
            raise ValueError("ServiceConfig.store must always be False.")
        if type(self.ai_enabled) is not bool:
            raise ValueError("ServiceConfig.ai_enabled must be a bool.")
        positive_ints = (
            ("max_body_bytes", self.max_body_bytes),
            ("max_clauses", self.max_clauses),
            ("max_clause_chars", self.max_clause_chars),
            ("max_quote_chars", self.max_quote_chars),
            ("max_note_chars", self.max_note_chars),
            ("max_output_suggestions", self.max_output_suggestions),
            ("rate_limit_per_ip", self.rate_limit_per_ip),
            ("rate_limit_per_project", self.rate_limit_per_project),
            ("rate_limit_window_seconds", self.rate_limit_window_seconds),
        )
        for name, value in positive_ints:
            if type(value) is not int or value <= 0:
                raise ValueError(f"ServiceConfig.{name} must be a positive int.")
        if (
            isinstance(self.timeout_seconds, bool)
            or not isinstance(self.timeout_seconds, (int, float))
            or not math.isfinite(self.timeout_seconds)
            or self.timeout_seconds <= 0
        ):
            raise ValueError("ServiceConfig.timeout_seconds must be a finite positive number.")


@dataclass(frozen=True)
class MaskedClause:
    """Approved masked clause excerpt sent across the review boundary."""

    clause_id: str
    text: str


@dataclass(frozen=True)
class EligibilityDeclarations:
    """Minimum eligibility and consent checks required before review."""

    consent_granted: bool
    age_eligible: bool
    professional_use: bool
    region_supported: bool
    funding_approved: bool


@dataclass(frozen=True)
class ReviewRequest:
    """Validated POST /review request retained inside the API boundary."""

    request_id: str
    project_id: str
    draft_revision: int
    mask_revision: int
    source_revision: int
    clauses: tuple[MaskedClause, ...]
    declarations: EligibilityDeclarations
    mode: Literal["passage", "brief"] = "passage"


@dataclass(frozen=True)
class ModelSuggestionCandidate:
    """Raw suggestion shape expected from a review provider."""

    tool_name: str
    field: str
    clause_id: str
    quote: str
    note: str


@dataclass(frozen=True)
class ValidatedSuggestion:
    """Validated suggestion with browser-compatible UTF-16 offsets."""

    tool_name: str
    field: str
    clause_id: str
    quote: str
    start: int
    end: int
    note: str
    requires_human_review: bool = True

    def __post_init__(self) -> None:
        if type(self.requires_human_review) is not bool or not self.requires_human_review:
            raise ValueError("ValidatedSuggestion.requires_human_review must always be True.")

    def to_dict(self) -> dict[str, Any]:
        return {
            "tool_name": self.tool_name,
            "field": self.field,
            "clause_id": self.clause_id,
            "quote": self.quote,
            "start": self.start,
            "end": self.end,
            "note": self.note,
            "requires_human_review": True,
        }


@dataclass(frozen=True, kw_only=True)
class BriefSuggestion(ValidatedSuggestion):
    status: str
    kind: str
    owner: str
    release: str
    question: str

    def to_dict(self) -> dict[str, Any]:
        return {**super().to_dict(), "status": self.status, "kind": self.kind,
                "owner": self.owner, "release": self.release, "question": self.question}


@dataclass(frozen=True)
class HealthzResponse:
    """Text-free readiness check response."""

    status: str = "ok"
    ai_enabled: bool = False
    store: bool = False

    def __post_init__(self) -> None:
        if type(self.ai_enabled) is not bool:
            raise ValueError("HealthzResponse.ai_enabled must be a bool.")
        if type(self.store) is not bool or self.store is not False:
            raise ValueError("HealthzResponse.store must always be False.")

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "ai_enabled": self.ai_enabled,
            "store": False,
        }


@dataclass(frozen=True)
class SafeErrorResponse:
    """Static error payload that never echoes client text or identifiers."""

    error: str
    message: str
    simulated: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "error": self.error,
            "message": self.message,
            "simulated": self.simulated,
        }


@dataclass(frozen=True)
class ReviewResponse:
    """Validated POST /review response bound to the submitted revisions."""

    status: str
    request_id: str
    draft_revision: int
    mask_revision: int
    source_revision: int
    suggestions: tuple[ValidatedSuggestion, ...]
    rejected_count: int
    rejected_reasons: tuple[str, ...]
    requires_human_review: bool = True
    simulated: bool = False
    store: bool = False

    def __post_init__(self) -> None:
        if type(self.requires_human_review) is not bool or not self.requires_human_review:
            raise ValueError("ReviewResponse.requires_human_review must always be True.")
        if type(self.store) is not bool or self.store is not False:
            raise ValueError("ReviewResponse.store must always be False.")

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "request_id": self.request_id,
            "draft_revision": self.draft_revision,
            "mask_revision": self.mask_revision,
            "source_revision": self.source_revision,
            "suggestions": [item.to_dict() for item in self.suggestions],
            "rejected_count": self.rejected_count,
            "rejected_reasons": list(self.rejected_reasons),
            "requires_human_review": True,
            "simulated": self.simulated,
            "store": False,
        }


@dataclass(frozen=True)
class ProviderOutcome:
    """Outcome returned by a ReviewProvider implementation."""

    status: ProviderOutcomeStatus
    simulated: bool
    suggestions: tuple[dict[str, Any], ...] = ()
    error_code: str | None = None
    retry_after_seconds: float = 0.0

    def __post_init__(self) -> None:
        if self.status not in PROVIDER_OUTCOME_STATUSES:
            raise ValueError("ProviderOutcome.status is not supported.")
        if type(self.simulated) is not bool:
            raise ValueError("ProviderOutcome.simulated must be a bool.")
        if (type(self.retry_after_seconds) not in (int, float)
                or not math.isfinite(self.retry_after_seconds) or self.retry_after_seconds < 0):
            raise ValueError("Invalid provider retry delay.")
