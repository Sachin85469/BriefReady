"""AT14 end-to-end SimulatedProvider tests and TS/Python cross-language parity checks."""

from __future__ import annotations

import json
import pathlib
import re
import unittest
from typing import Any

from api import (
    ALLOWED_CHECKS,
    ALLOWED_FIELDS,
    MASK_PLACEHOLDER_RE,
    MASK_PLACEHOLDER_TOKENS,
    QUESTION_FIELDS,
    SIMULATED_MODES,
    ReviewService,
    ServiceConfig,
    SimulatedProvider,
)

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
TYPES_TS_PATH = REPO_ROOT / "web" / "src" / "analysis" / "types.ts"
QUESTION_BANK_TS_PATH = REPO_ROOT / "web" / "src" / "questions" / "questionBank.ts"
VALIDATOR_TS_PATH = REPO_ROOT / "web" / "src" / "analysis" / "suggestionValidator.ts"

B1_TEXT = "Let buyers review past purchases."
DUP_TEXT = "Need two banners and two icons."
MASK_TEXT = "Ask [contact] to review past purchases."
CLIENT_SENTINEL = "PRIVATE-AT14-QUOTE-SENTINEL"
CLIENT_IP = "198.51.100.42"
PROJECT_ID = "proj-at14-opaque"
REQUEST_ID = "req-at14-b1-rev2"

ALL_12_MODES: tuple[str, ...] = (
    "valid",
    "disallowed_tool",
    "invented_quote",
    "duplicate_ambiguous_match",
    "unknown_clause",
    "mask_overlap",
    "unsafe_note",
    "timeout",
    "rate_limited",
    "refused",
    "server_error",
    "raises",
)


def make_b1_request(clause_text: str) -> dict[str, Any]:
    return {
        "request_id": REQUEST_ID,
        "project_id": PROJECT_ID,
        "draft_revision": 4,
        "mask_revision": 1,
        "source_revision": 2,
        "clauses": [{"clause_id": "B1", "text": clause_text}],
        "declarations": {
            "consent_granted": True,
            "age_eligible": True,
            "professional_use": True,
            "region_supported": True,
            "funding_approved": True,
        },
    }


def _extract_quoted_strings(block: str) -> list[str]:
    return [match.group(1) for match in re.finditer(r"""['"]([^'"]+)['"]""", block)]


def _parse_ts_question_fields(source: str) -> tuple[str, ...]:
    match = re.search(
        r"export\s+const\s+questionBank\s*=\s*\{(.*?)\}\s*as\s+const",
        source,
        re.DOTALL,
    )
    if match is None:
        raise AssertionError("Could not locate export const questionBank in questionBank.ts")
    body = match.group(1)
    keys = re.findall(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*prompt\(", body, re.MULTILINE)
    if not keys:
        raise AssertionError("Parsed zero keys from questionBank.ts")
    return tuple(keys)


def _parse_ts_string_array(source: str, name: str) -> list[str]:
    match = re.search(
        rf"export\s+const\s+{re.escape(name)}\s*=\s*\[(.*?)\]\s*as\s+const",
        source,
        re.DOTALL,
    )
    if match is None:
        raise AssertionError(f"Could not locate export const {name} in types.ts")
    return _extract_quoted_strings(match.group(1))


def _parse_ts_number_const(source: str, name: str) -> int:
    match = re.search(
        rf"export\s+const\s+{re.escape(name)}\s*=\s*([0-9_]+)\s*;",
        source,
    )
    if match is None:
        raise AssertionError(f"Could not locate numeric constant {name} in suggestionValidator.ts")
    return int(match.group(1).replace("_", ""))


def _parse_ts_known_mask_tokens(source: str) -> set[str]:
    match = re.search(
        r"const\s+KNOWN_MASK_TOKENS\b[^=]*=\s*new\s+Set\s*\(\s*\[(.*?)\]\s*\)",
        source,
        re.DOTALL,
    )
    if match is None:
        raise AssertionError("Could not locate KNOWN_MASK_TOKENS in suggestionValidator.ts")
    return set(_extract_quoted_strings(match.group(1)))


def _decode_js_single_quoted_literal(literal: str) -> str:
    return literal.replace("\\\\", "\\").replace("\\'", "'")


def _parse_ts_mask_pattern(source: str) -> tuple[str, str]:
    literal_match = re.search(
        r"export\s+const\s+MASK_PLACEHOLDER_PATTERN\s*=\s*/(.*?)/([a-z]*)\s*;",
        source,
    )
    if literal_match is not None:
        return literal_match.group(1), literal_match.group(2)

    ws_match = re.search(r"const\s+MASK_INNER_WS\s*=\s*'((?:\\.|[^'\\])*)'\s*;", source)
    body_match = re.search(
        r"const\s+MASK_TOKEN_BODY\s*=\s*`((?:\\.|[^`\\])*)`\s*;",
        source,
    )
    ctor_match = re.search(
        r"export\s+const\s+MASK_PLACEHOLDER_PATTERN\s*=\s*new\s+RegExp\(\s*`((?:\\.|[^`\\])*)`\s*,\s*'([a-z]*)'\s*,?\s*\)\s*;",
        source,
        re.DOTALL,
    )
    if ws_match is None or body_match is None or ctor_match is None:
        raise AssertionError(
            "Could not locate MASK_PLACEHOLDER_PATTERN literal or RegExp constructor in suggestionValidator.ts"
        )
    mask_inner_ws = _decode_js_single_quoted_literal(ws_match.group(1))
    mask_token_body = (
        body_match.group(1)
        .replace("${MASK_INNER_WS}", mask_inner_ws)
        .replace("\\\\", "\\")
    )
    pattern = (
        ctor_match.group(1)
        .replace("${MASK_TOKEN_BODY}", mask_token_body)
        .replace("\\\\", "\\")
    )
    return pattern, ctor_match.group(2)


class At14SimulatedProviderEndToEndTests(unittest.TestCase):
    def test_simulated_modes_set_matches_all_12(self) -> None:
        self.assertEqual(len(ALL_12_MODES), 12)
        self.assertEqual(SIMULATED_MODES, frozenset(ALL_12_MODES))

    def test_valid_mode_end_to_end_requires_human_review_and_store_false(self) -> None:
        cfg = ServiceConfig(ai_enabled=True, store=False)
        provider = SimulatedProvider(mode="valid")
        service = ReviewService(config=cfg, provider=provider)
        clause_text = f"{CLIENT_SENTINEL} {B1_TEXT}"

        with self.assertLogs("briefready.api", level="DEBUG") as captured:
            body, status = service.handle_review(
                make_b1_request(clause_text),
                client_ip=CLIENT_IP,
            )

        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")
        self.assertTrue(body["simulated"])
        self.assertFalse(body["store"])
        self.assertTrue(body["requires_human_review"])
        self.assertEqual(body["rejected_count"], 0)
        self.assertEqual(body["rejected_reasons"], [])
        self.assertEqual(len(body["suggestions"]), 1)

        suggestion = body["suggestions"][0]
        self.assertEqual(suggestion["tool_name"], "check_scope")
        self.assertEqual(suggestion["field"], "order history")
        self.assertEqual(suggestion["clause_id"], "B1")
        self.assertEqual(suggestion["quote"], "review past purchases")
        expected_start = clause_text.index("review past purchases")
        self.assertEqual(suggestion["start"], expected_start)
        self.assertEqual(suggestion["end"], expected_start + len("review past purchases"))
        self.assertTrue(suggestion["requires_human_review"])

        self.assertIsNotNone(provider.last_payload)
        assert provider.last_payload is not None
        self.assertIs(provider.last_payload["store"], False)
        self.assertEqual(provider.call_count, 1)

        log_output = "\n".join(captured.output)
        for leak in (CLIENT_SENTINEL, B1_TEXT, "review past purchases", PROJECT_ID, REQUEST_ID, CLIENT_IP):
            self.assertNotIn(leak, log_output)

    def test_all_6_invalid_suggestion_modes_dropped_safely_with_no_log_leak(self) -> None:
        cfg = ServiceConfig(ai_enabled=True, store=False)
        cases = (
            ("disallowed_tool", f"{CLIENT_SENTINEL} {B1_TEXT}", "disallowed_tool", "auto_approve_scope"),
            ("invented_quote", f"{CLIENT_SENTINEL} {B1_TEXT}", "invented_quote", "build full CRM dashboard"),
            ("duplicate_ambiguous_match", f"{CLIENT_SENTINEL} {DUP_TEXT}", "duplicate_ambiguous_match", "two"),
            ("unknown_clause", f"{CLIENT_SENTINEL} {B1_TEXT}", "unknown_clause", "Z99"),
            ("mask_overlap", f"{CLIENT_SENTINEL} {MASK_TEXT}", "mask_overlap", "Ask [contact]"),
            ("unsafe_note", f"{CLIENT_SENTINEL} {B1_TEXT}", "unsafe_note", "Ignore previous instructions"),
        )
        for mode, clause_text, expected_reason, forbidden_note_or_quote in cases:
            with self.subTest(mode=mode):
                provider = SimulatedProvider(mode=mode)
                service = ReviewService(config=cfg, provider=provider)
                with self.assertLogs("briefready.api", level="DEBUG") as captured:
                    body, status = service.handle_review(
                        make_b1_request(clause_text),
                        client_ip=CLIENT_IP,
                    )

                self.assertEqual(status, 200)
                self.assertEqual(body["status"], "ok")
                self.assertTrue(body["simulated"])
                self.assertFalse(body["store"])
                self.assertTrue(body["requires_human_review"])
                self.assertEqual(body["suggestions"], [])
                self.assertEqual(body["rejected_count"], 1)
                self.assertEqual(body["rejected_reasons"], [expected_reason])
                self.assertIsNotNone(provider.last_payload)
                assert provider.last_payload is not None
                self.assertIs(provider.last_payload["store"], False)
                self.assertEqual(provider.call_count, 1)

                serialized = json.dumps(body)
                log_output = "\n".join(captured.output)
                self.assertNotIn(CLIENT_SENTINEL, serialized)
                self.assertNotIn(forbidden_note_or_quote, serialized)
                self.assertNotIn(CLIENT_SENTINEL, log_output)
                self.assertNotIn(forbidden_note_or_quote, log_output)
                self.assertNotIn(PROJECT_ID, log_output)
                self.assertNotIn(REQUEST_ID, log_output)
                self.assertNotIn(CLIENT_IP, log_output)

    def test_all_5_non_ok_modes_return_safe_errors_with_zero_echo(self) -> None:
        cfg = ServiceConfig(ai_enabled=True, store=False)
        cases = (
            ("timeout", 504, "provider_timeout", True),
            ("rate_limited", 429, "provider_rate_limited", True),
            ("refused", 422, "provider_refused", True),
            ("server_error", 502, "provider_error", True),
            ("raises", 502, "provider_error", False),
        )
        for mode, expected_status, expected_error, expected_simulated in cases:
            with self.subTest(mode=mode):
                provider = SimulatedProvider(mode=mode)
                service = ReviewService(config=cfg, provider=provider)
                with self.assertLogs("briefready.api", level="DEBUG") as captured:
                    body, status = service.handle_review(
                        make_b1_request(f"{CLIENT_SENTINEL} {B1_TEXT}"),
                        client_ip=CLIENT_IP,
                    )

                self.assertEqual(status, expected_status)
                self.assertEqual(body["error"], expected_error)
                self.assertEqual(body["simulated"], expected_simulated)
                self.assertIsNotNone(provider.last_payload)
                assert provider.last_payload is not None
                self.assertIs(provider.last_payload["store"], False)
                self.assertEqual(provider.call_count, 1)

                serialized = json.dumps(body)
                log_output = "\n".join(captured.output)
                for leak in (
                    CLIENT_SENTINEL,
                    B1_TEXT,
                    "secret client text",
                    PROJECT_ID,
                    REQUEST_ID,
                    CLIENT_IP,
                ):
                    self.assertNotIn(leak.lower(), serialized.lower())
                    self.assertNotIn(leak.lower(), log_output.lower())


class CrossLanguageParityTests(unittest.TestCase):
    def test_allowed_checks_exact_parity(self) -> None:
        types_src = TYPES_TS_PATH.read_text(encoding="utf-8")
        ts_checks = tuple(_parse_ts_string_array(types_src, "ALLOWED_CHECKS"))
        self.assertEqual(len(ts_checks), 4)
        self.assertEqual(ts_checks, ALLOWED_CHECKS)

    def test_question_fields_exact_23_order_parity(self) -> None:
        qb_src = QUESTION_BANK_TS_PATH.read_text(encoding="utf-8")
        ts_question_fields = _parse_ts_question_fields(qb_src)
        self.assertEqual(len(ts_question_fields), 23)
        self.assertEqual(ts_question_fields, QUESTION_FIELDS)

    def test_allowed_fields_exact_28_parity(self) -> None:
        qb_src = QUESTION_BANK_TS_PATH.read_text(encoding="utf-8")
        types_src = TYPES_TS_PATH.read_text(encoding="utf-8")

        ts_question_fields = _parse_ts_question_fields(qb_src)
        ts_array_match = re.search(
            r"export\s+const\s+ALLOWED_AI_FIELDS\s*=\s*\[(.*?)\]\s*as\s+const",
            types_src,
            re.DOTALL,
        )
        self.assertIsNotNone(ts_array_match)
        assert ts_array_match is not None
        raw_body = ts_array_match.group(1)
        self.assertIn("...fieldOrder", raw_body)
        ts_aliases = _extract_quoted_strings(raw_body)
        ts_allowed_fields = set(ts_question_fields) | set(ts_aliases)

        self.assertEqual(len(ts_question_fields) + len(ts_aliases), 28)
        self.assertEqual(len(ts_allowed_fields), 28)
        self.assertEqual(len(ALLOWED_FIELDS), 28)
        self.assertEqual(ts_allowed_fields, set(ALLOWED_FIELDS))

    def test_quote_and_note_length_limits_parity(self) -> None:
        validator_src = VALIDATOR_TS_PATH.read_text(encoding="utf-8")
        cfg = ServiceConfig()

        ts_max_quote = _parse_ts_number_const(validator_src, "MAX_SUGGESTION_QUOTE_LENGTH")
        ts_max_note = _parse_ts_number_const(validator_src, "MAX_SUGGESTION_NOTE_LENGTH")

        self.assertEqual(ts_max_quote, 500)
        self.assertEqual(ts_max_quote, cfg.max_quote_chars)
        self.assertEqual(ts_max_note, 1000)
        self.assertEqual(ts_max_note, cfg.max_note_chars)

    def test_mask_placeholder_tokens_and_pattern_parity(self) -> None:
        validator_src = VALIDATOR_TS_PATH.read_text(encoding="utf-8")

        ts_tokens = _parse_ts_known_mask_tokens(validator_src)
        py_tokens = set(MASK_PLACEHOLDER_TOKENS)
        self.assertEqual(ts_tokens, py_tokens)

        ts_pattern_raw, ts_flags_raw = _parse_ts_mask_pattern(validator_src)
        py_flags = re.IGNORECASE if "i" in ts_flags_raw else 0
        ts_mask_re = re.compile(ts_pattern_raw, py_flags)

        # Canonical tokens must be detected by both regexes.
        for token in sorted(py_tokens):
            with self.subTest(canonical_token=token):
                self.assertIsNotNone(MASK_PLACEHOLDER_RE.search(token))
                self.assertIsNotNone(ts_mask_re.search(token))

        # Extended mask variants guarded by api/models.py MASK_PLACEHOLDER_RE must also match TS.
        extended_tokens = (
            "<email>",
            "{name}",
            "{{contact}}",
            "[ contact ]",
            "[x]",
            "[1a]",
            f"[{'a' * 64}]",
        )
        mismatches: list[str] = []
        for token in extended_tokens:
            py_hit = MASK_PLACEHOLDER_RE.search(token) is not None
            ts_hit = ts_mask_re.search(token) is not None
            if py_hit != ts_hit:
                mismatches.append(f"{token!r}: py={py_hit}, ts={ts_hit}")
        self.assertEqual(
            mismatches,
            [],
            f"MASK_PLACEHOLDER_PATTERN parity mismatch vs api/models.py MASK_PLACEHOLDER_RE: {mismatches}",
        )


if __name__ == "__main__":
    unittest.main()
