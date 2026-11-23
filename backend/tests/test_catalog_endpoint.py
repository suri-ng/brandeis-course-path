from pathlib import Path

import pytest
from fastapi import HTTPException, status

from app import main
from app.models import Course, CourseGraph, Edge, Node


def write_catalog(path: Path, graph: CourseGraph) -> None:
    path.write_text(graph.model_dump_json(), encoding="utf-8")


def test_get_catalog_returns_validated_course_graph(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = tmp_path / "catalog.json"
    listed_course = Course(code="COSI 10a", title="Introduction to Python")
    expected = CourseGraph(
        nodes=[Node(code=listed_course.code, data=listed_course)],
        edges=[],
    )
    write_catalog(path, expected)
    monkeypatch.setattr(main, "CATALOG_PATH", path)

    assert main.get_catalog() == expected


def test_get_catalog_reports_missing_artifact(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(main, "CATALOG_PATH", tmp_path / "missing.json")

    with pytest.raises(HTTPException) as error:
        main.get_catalog()

    assert error.value.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert error.value.detail == (
        "Prepared course catalog is unavailable. "
        "Run `python -m app.prepare_catalog`."
    )


def test_get_catalog_reports_malformed_json(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = tmp_path / "catalog.json"
    path.write_text("{not valid JSON", encoding="utf-8")
    monkeypatch.setattr(main, "CATALOG_PATH", path)

    with pytest.raises(HTTPException) as error:
        main.get_catalog()

    assert error.value.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert "catalog is invalid" in error.value.detail


def test_get_catalog_reports_invalid_graph_relationships(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = tmp_path / "catalog.json"
    path.write_text(
        CourseGraph.model_construct(
            nodes=[],
            edges=[
                Edge(
                    source="MATH 15a",
                    target="COSI 123a",
                    line_style="solid",
                )
            ],
        ).model_dump_json(),
        encoding="utf-8",
    )
    monkeypatch.setattr(main, "CATALOG_PATH", path)

    with pytest.raises(HTTPException) as error:
        main.get_catalog()

    assert error.value.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert "catalog is invalid" in error.value.detail


def test_get_catalog_reports_unreadable_artifact(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class UnreadablePath:
        def read_text(self, *, encoding: str) -> str:
            raise OSError("simulated read failure")

    monkeypatch.setattr(main, "CATALOG_PATH", UnreadablePath())

    with pytest.raises(HTTPException) as error:
        main.get_catalog()

    assert error.value.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert error.value.detail == "Prepared course catalog could not be read."
