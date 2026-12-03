from __future__ import annotations
from typing import Literal
from typing_extensions import Self
from pydantic import BaseModel, Field, model_validator

class PrereqGroup(BaseModel):
    operator: Literal["AND", "OR"]
    items: list[str | PrereqGroup] = Field(default_factory=list)

class Course(BaseModel):
    code: str
    title: str
    description: str = ""
    core_req: list[str] = Field(default_factory=list)
    pre_req: PrereqGroup | None = None # PrereqGroup can already contains nested groups
    pre_req_text: str | None = None  # None means the listing has no prerequisite section.

class Node(BaseModel):
    code: str
    data: Course | None = None
    is_external: bool = False

    @model_validator(mode="after")
    def check_external_data(self) -> Self:
        if self.is_external != (self.data is None):
            raise ValueError(
                "External nodes must have no course data; listed nodes must have course data."
            )
        return self

    @model_validator(mode="after")
    def check_code_match(self) -> Self:
        if not self.is_external:
            if self.code != self.data.code:
                raise ValueError(
                    "Listed node's code must match data's Course code."
                )

        return self

class Edge(BaseModel):
    source: str #code
    target: str #code
    line_style: Literal["solid","dashed"] # only represents visual

class CourseGraph(BaseModel):
    nodes: list[Node]
    edges: list[Edge]

    @model_validator(mode="after")
    def validate_graph_references(self) -> Self:
        node_codes = [node.code for node in self.nodes]
        if len(node_codes) != len(set(node_codes)):
            raise ValueError("Graph node codes must be unique.")

        valid_codes = set(node_codes)
        edge_pairs: set[tuple[str, str]] = set()

        for edge in self.edges:
            missing_codes = {
                code
                for code in (edge.source, edge.target)
                if code not in valid_codes
            }
            if missing_codes:
                missing = ", ".join(sorted(missing_codes))
                raise ValueError(
                    f"Graph edge refers to missing node code(s): {missing}."
                )

            pair = (edge.source, edge.target)
            if pair in edge_pairs:
                raise ValueError(
                    f"Graph edges must be unique: {edge.source} -> {edge.target}."
                )
            edge_pairs.add(pair)

        return self
