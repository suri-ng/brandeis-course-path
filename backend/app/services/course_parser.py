"""Turn BeautifulSoup document into string lines for each course, then
parse lines/elements into its right component of RawCourse"""

import re
from collections.abc import Callable
from dataclasses import dataclass

from bs4 import BeautifulSoup, NavigableString, Tag

from app.models import Course
from app.services.prereq_parser import parse_prerequisites


@dataclass(frozen=True)
class RawCourse:
    code: str
    title: str
    description: str = ""
    core_req_text: str = ""
    pre_req_text: str | None = None


# Brandeis repeats courses in designation accordions such as "Writing
# Intensive". Only parenthesized, number-range accordions are the canonical
# course listings (for example, "(100-199) For Both ...").
COURSE_ENTRY_SELECTOR = (
    "div.accordion[id^='('] > div.accordion__content > p"
)

COURSE_HEADING_PATTERN = re.compile(
    r"^(?P<code>[A-Z]{2,5}\s+\d+[A-Za-z]?)\s+(?P<title>.+)$"
)
COURSE_LIKE_PREFIX = re.compile(r"^[A-Z]{2,5}\s+(?:\d[\w-]*|\?+)(?=\s|$)")
WHITESPACE_PATTERN = re.compile(r"\s+")
PREREQUISITE_PATTERN = re.compile(
    r"^Prerequisite(?:s|\(s\))?(?:(?P<colon>\s*:\s*)|\s+|$)",
    re.IGNORECASE,
)


class CourseParsingError(RuntimeError):
    """A course could not be converted into a catalog record."""


def _normalize_text(text: str) -> str:
    return WHITESPACE_PATTERN.sub(" ", text).strip()


def _parse_course_heading(text: str) -> tuple[str, str] | None:
    match = COURSE_HEADING_PATTERN.fullmatch(_normalize_text(text))
    if match is None:
        return None

    return match.group("code"), match.group("title")


def _entry_text_parts(entry: Tag) -> list[str]:
    """Return text separated by HTML line breaks, not inline formatting tags.

    ``Tag.get_text("\\n")`` inserts a newline at every text-node boundary. On
    Brandeis pages, inline markup can split a code into nodes such as ``COSI``
    and ``114a`` even though they are on the same visual line. Only ``<br>``
    elements represent line boundaries in the course-detail paragraph.
    """
    parts: list[str] = []
    current_part: list[str] = []

    def finish_part() -> None:
        normalized = _normalize_text(" ".join(current_part))
        if normalized:
            parts.append(normalized)
        current_part.clear()

    for descendant in entry.descendants:
        if isinstance(descendant, Tag) and descendant.name == "br":
            finish_part()
        elif isinstance(descendant, NavigableString):
            current_part.append(str(descendant))

    finish_part()
    return parts


def _extract_raw_course(entry: Tag) -> RawCourse | None: #return singular RawCourse
    heading = entry.find("strong")
    if heading is None:
        return None

    heading_text = _normalize_text(heading.get_text(" ", strip=True))
    parsed_heading = _parse_course_heading(heading_text)
    if parsed_heading is None:
        return None

    code, title = parsed_heading
    requirement_codes = [
        _normalize_text(requirement.get_text(" ", strip=True))
        for requirement in entry.select("span.requirement")
    ]
    core_req_text = (
        f"[ {' '.join(requirement_codes)} ]" if requirement_codes else ""
    )

    pre_req_text = None
    details = entry.find("p")
    detail_parts = _entry_text_parts(details) if details is not None else []

    if detail_parts and (prefix := PREREQUISITE_PATTERN.match(detail_parts[0])):
        line = detail_parts.pop(0)
        # A colon introduces a label. Without one, retain the complete sentence.
        pre_req_text = line[prefix.end():] if prefix.group("colon") else line

    return RawCourse(
        code=code,
        title=title,
        description=_normalize_text(" ".join(detail_parts)),
        core_req_text=core_req_text,
        pre_req_text=pre_req_text,
    )


def parse_raw_courses(
    document: BeautifulSoup,
    *,
    report_issue: Callable[[str], None] | None = None,
) -> list[RawCourse]:
    courses: list[RawCourse] = []

    for entry in document.select(COURSE_ENTRY_SELECTOR):
        course = _extract_raw_course(entry)

        if course is not None:
            courses.append(course)
        elif report_issue is not None:
            heading = entry.find("strong")
            candidate = heading if heading is not None else entry
            text = _normalize_text(candidate.get_text(" ", strip=True))
            if COURSE_LIKE_PREFIX.match(text) or entry.select_one("span.requirement"):
                report_issue(f"Extraction skipped a malformed course heading: {text[:160]!r}")

    return courses


def _build_course(raw: RawCourse) -> Course:
    core_requirements = raw.core_req_text.strip("[] ").split()
    prerequisite_expression = PREREQUISITE_PATTERN.sub("", raw.pre_req_text or "", count=1)

    return Course(
        code=raw.code,
        title=raw.title,
        description=raw.description,
        core_req=core_requirements,
        pre_req=parse_prerequisites(prerequisite_expression),
        pre_req_text=raw.pre_req_text,
    )


def parse_courses(
    document: BeautifulSoup,
    *,
    report_issue: Callable[[str], None] | None = None,
) -> list[Course]:
    courses: list[Course] = []
    for raw in parse_raw_courses(document, report_issue=report_issue):
        try:
            course = _build_course(raw)
        except (ValueError, RecursionError) as exc:
            raise CourseParsingError(f"Could not parse course {raw.code}: {exc}") from exc

        if report_issue is not None and raw.pre_req_text and course.pre_req is None:
            report_issue(
                f"No course prerequisite parsed for {raw.code}: {raw.pre_req_text!r}"
            )
        courses.append(course)

    return courses
