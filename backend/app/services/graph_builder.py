"""Build the catalog graph from parsed courses and their prerequisite trees."""

from collections.abc import Callable, Iterator

from app.models import Course, CourseGraph, Edge, Node, PrereqGroup


# PSYC 169b cites 36a, while the current bulletin lists the adolescence course as 36b.
PREREQUISITE_CORRECTIONS = {"PSYC 169b": {"PSYC 36a": "PSYC 36b"}}


def _correct_prerequisite_codes(
    group: PrereqGroup, corrections: dict[str, str], listed_codes: set[str]
) -> PrereqGroup:
    items: list[str | PrereqGroup] = []
    for item in group.items:
        if isinstance(item, PrereqGroup):
            items.append(_correct_prerequisite_codes(item, corrections, listed_codes))
        else:
            replacement = corrections.get(item)
            if replacement is not None and replacement in listed_codes and item not in listed_codes:
                items.append(replacement)
            else:
                items.append(item)
    return group.model_copy(update={"items": items}) if items != group.items else group


def _prerequisite_codes(group: PrereqGroup) -> Iterator[str]:
    for item in group.items:
        if isinstance(item, PrereqGroup):
            yield from _prerequisite_codes(item)
        else:
            yield item


def build_course_graph(
    courses: list[Course],
    *,
    report_issue: Callable[[str], None] | None = None,
) -> CourseGraph:
    nodes: dict[str, Node] = {}
    for course in courses:
        # dict nodes contain internal courses, key string course code, 
        # value type Node
        if course.code not in nodes:
            nodes[course.code] = Node(code=course.code, data=course)

    listed_codes = set(nodes)
    listed_subjects = {code.partition(" ")[0] for code in listed_codes}
    links: set[tuple[str, str]] = set()
    for node in list(nodes.values()):
        if node.data is None or node.data.pre_req is None:
            continue
        prerequisites = node.data.pre_req
        if corrections := PREREQUISITE_CORRECTIONS.get(node.code):
            prerequisites = _correct_prerequisite_codes(prerequisites, corrections, listed_codes)
            node.data = node.data.model_copy(update={"pre_req": prerequisites})

        for code in dict.fromkeys(_prerequisite_codes(prerequisites)):
            if report_issue and code not in listed_codes and code.partition(" ")[0] in listed_subjects:
                report_issue(
                    f"{node.code} references {code}, which is missing from a configured subject. "
                    "Check the bulletin for a typo or an omitted course."
                )
            if code not in nodes:
                nodes[code] = Node(code=code, is_external=True)
            links.add((code, node.code))

    return CourseGraph(
        nodes=[nodes[code] for code in sorted(nodes)],
        edges=[
            Edge(source=source, target=target, line_style="solid")
            for source, target in sorted(links)
        ],
    )
