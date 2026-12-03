import pytest
from pydantic import ValidationError

from app.models import Course, CourseGraph, Edge, Node, PrereqGroup
from app.services.graph_builder import build_course_graph
from app.services.prereq_parser import parse_prerequisites


def group(operator: str, *items: str | PrereqGroup) -> PrereqGroup:
    return PrereqGroup(operator=operator, items=list(items))


def course(
    code: str,
    *,
    title: str | None = None,
    pre_req: PrereqGroup | None = None,
) -> Course:
    return Course(
        code=code,
        title=title or f"Title for {code}",
        pre_req=pre_req,
    )


def test_empty_course_list_creates_empty_graph() -> None:
    graph = build_course_graph([])

    assert graph.nodes == []
    assert graph.edges == []


def test_creates_regular_node_for_every_listed_course() -> None:
    courses = [course("COSI 10a"), course("COSI 12b"), course("COSI 98a")]

    graph = build_course_graph(courses)
    nodes_by_code = {node.code: node for node in graph.nodes}

    assert set(nodes_by_code) == {"COSI 10a", "COSI 12b", "COSI 98a"}
    for listed_course in courses:
        node = nodes_by_code[listed_course.code]
        assert node.is_external is False
        assert node.data == listed_course


def test_course_without_prerequisites_still_has_node_but_no_edges() -> None:
    listed_course = course("COSI 10a")

    graph = build_course_graph([listed_course])

    assert len(graph.nodes) == 1
    assert graph.nodes[0].data == listed_course
    assert graph.edges == []


def test_missing_prerequisite_course_becomes_code_only_external_node() -> None:
    dependent = course("COSI 123a", pre_req=group("AND", "MATH 15a"))

    graph = build_course_graph([dependent])
    nodes_by_code = {node.code: node for node in graph.nodes}

    external = nodes_by_code["MATH 15a"]
    assert external.is_external is True
    assert external.data is None
    assert nodes_by_code["COSI 123a"].is_external is False


def test_listed_prerequisite_remains_regular_instead_of_external() -> None:
    prerequisite = course("COSI 21a")
    dependent = course("COSI 123a", pre_req=group("AND", "COSI 21a"))

    graph = build_course_graph([prerequisite, dependent])
    node = next(node for node in graph.nodes if node.code == "COSI 21a")

    assert node.is_external is False
    assert node.data == prerequisite


def test_corrects_psyc_169b_reference_when_current_course_is_listed() -> None:
    listed = course("PSYC 36b")
    dependent = course("PSYC 169b", pre_req=group("OR", "PSYC 33a", "PSYC 36a"))
    graph = build_course_graph([listed, dependent])
    nodes = {node.code: node for node in graph.nodes}

    assert "PSYC 36a" not in nodes
    assert nodes["PSYC 169b"].data.pre_req == group("OR", "PSYC 33a", "PSYC 36b")
    assert Edge(source="PSYC 36b", target="PSYC 169b", line_style="solid") in graph.edges
    assert dependent.pre_req == group("OR", "PSYC 33a", "PSYC 36a")


def test_preserves_a_listed_prerequisite_even_if_a_correction_exists() -> None:
    graph = build_course_graph([
        course("PSYC 36a"),
        course("PSYC 36b"),
        course("PSYC 169b", pre_req=group("AND", "PSYC 36a")),
    ])

    assert graph.edges == [Edge(source="PSYC 36a", target="PSYC 169b", line_style="solid")]


def test_reports_unresolved_same_subject_code_and_keeps_external_nodes() -> None:
    issues: list[str] = []
    graph = build_course_graph(
        [course("PSYC 169b", pre_req=group("OR", "PSYC 36a", "MATH 10a"))],
        report_issue=issues.append,
    )

    assert {node.code for node in graph.nodes if node.is_external} == {"PSYC 36a", "MATH 10a"}
    assert len(issues) == 1
    assert "PSYC 169b references PSYC 36a" in issues[0]


def test_edges_point_from_prerequisite_to_dependent_course() -> None:
    graph = build_course_graph(
        [
            course("COSI 21a"),
            course("COSI 123a", pre_req=group("AND", "COSI 21a")),
        ]
    )

    assert graph.edges == [
        Edge(source="COSI 21a", target="COSI 123a", line_style="solid")
    ]


def test_nested_groups_create_edges_and_preserve_original_tree() -> None:
    prerequisite_tree = group(
        "AND",
        "COSI 21a",
        group("OR", "MATH 15a", group("AND", "MATH 20a", "MATH 22a")),
    )

    graph = build_course_graph(
        [course("COSI 123a", pre_req=prerequisite_tree)]
    )

    assert {(edge.source, edge.target) for edge in graph.edges} == {
        ("COSI 21a", "COSI 123a"),
        ("MATH 15a", "COSI 123a"),
        ("MATH 20a", "COSI 123a"),
        ("MATH 22a", "COSI 123a"),
    }
    dependent = next(node for node in graph.nodes if node.code == "COSI 123a")
    assert dependent.data is not None
    assert dependent.data.pre_req == prerequisite_tree


def test_repeated_prerequisite_reference_creates_one_node_and_one_edge() -> None:
    dependent = course(
        "COSI 123a",
        pre_req=group(
            "AND",
            "MATH 15a",
            group("OR", "MATH 15a", "MATH 15a"),
        ),
    )

    graph = build_course_graph([dependent])

    assert [node.code for node in graph.nodes].count("MATH 15a") == 1
    assert graph.edges == [
        Edge(source="MATH 15a", target="COSI 123a", line_style="solid")
    ]


def test_duplicate_course_listing_keeps_first_course_data() -> None:
    first = course("COSI 21a", title="First listing")
    duplicate = course("COSI 21a", title="Repeated category listing")

    graph = build_course_graph([first, duplicate])

    assert len(graph.nodes) == 1
    assert graph.nodes[0].data == first


def test_nodes_and_edges_have_deterministic_code_order() -> None:
    graph = build_course_graph(
        [
            course(
                "COSI 123a",
                pre_req=group("AND", "MATH 22a", "COSI 21a"),
            ),
            course("COSI 21a"),
        ]
    )

    assert [node.code for node in graph.nodes] == [
        "COSI 123a",
        "COSI 21a",
        "MATH 22a",
    ]
    assert [(edge.source, edge.target) for edge in graph.edges] == [
        ("COSI 21a", "COSI 123a"),
        ("MATH 22a", "COSI 123a"),
    ]


def test_every_edge_endpoint_refers_to_an_existing_node() -> None:
    graph = build_course_graph(
        [
            course("COSI 21a"),
            course(
                "COSI 123a",
                pre_req=group("AND", "COSI 21a", "MATH 15a"),
            ),
        ]
    )
    node_codes = {node.code for node in graph.nodes}

    for edge in graph.edges:
        assert edge.source in node_codes
        assert edge.target in node_codes


@pytest.mark.parametrize(
    "prerequisite_tree",
    [
        group("AND", "COSI 21a", "COSI 29a"),
        group("OR", "COSI 21a", "COSI 29a"),
    ],
)
def test_and_and_or_groups_both_create_edges_for_their_references(
    prerequisite_tree: PrereqGroup,
) -> None:
    graph = build_course_graph(
        [course("COSI 123a", pre_req=prerequisite_tree)]
    )

    assert {edge.source for edge in graph.edges} == {"COSI 21a", "COSI 29a"}
    assert all(edge.target == "COSI 123a" for edge in graph.edges)


def test_unparseable_prerequisite_text_creates_no_false_edges() -> None:
    parsed = parse_prerequisites("Requirements vary by topic.")

    graph = build_course_graph(
        [course("COSI 216a", pre_req=parsed)]
    )

    assert parsed is None
    assert [node.code for node in graph.nodes] == ["COSI 216a"]
    assert graph.edges == []


@pytest.mark.parametrize(
    "edge",
    [
        Edge(source="MATH 15a", target="COSI 123a", line_style="solid"),
        Edge(source="COSI 123a", target="MATH 15a", line_style="solid"),
    ],
)
def test_course_graph_rejects_edge_with_missing_endpoint(edge: Edge) -> None:
    listed = course("COSI 123a")

    with pytest.raises(ValidationError, match="missing node code.*MATH 15a"):
        CourseGraph(
            nodes=[Node(code=listed.code, data=listed)],
            edges=[edge],
        )


def test_node_rejects_mismatched_node_and_course_codes() -> None:
    with pytest.raises(ValidationError, match="code must match"):
        Node(code="COSI 12b", data=course("COSI 10a"))


def test_course_graph_rejects_duplicate_node_codes() -> None:
    listed = course("COSI 10a")

    with pytest.raises(ValidationError, match="node codes must be unique"):
        CourseGraph(
            nodes=[
                Node(code=listed.code, data=listed),
                Node(code=listed.code, data=listed),
            ],
            edges=[],
        )


def test_course_graph_rejects_duplicate_edges() -> None:
    prerequisite = course("COSI 21a")
    dependent = course("COSI 123a")
    edge = Edge(
        source=prerequisite.code,
        target=dependent.code,
        line_style="solid",
    )

    with pytest.raises(ValidationError, match="edges must be unique"):
        CourseGraph(
            nodes=[
                Node(code=prerequisite.code, data=prerequisite),
                Node(code=dependent.code, data=dependent),
            ],
            edges=[edge, edge],
        )
