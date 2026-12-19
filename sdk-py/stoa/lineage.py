"""
Lineage graph builder — ``lineage_graph(receipts)``

Reconstructs the data lineage graph from an array of Stoa receipts.
Each receipt records which resources were consumed/produced.

Reference: STOA.md §16 (sandbox, replay, lineage), §5.2 (lineage field).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .types import LineageEdge, LineageGraph, LineageNode, Receipt


# ---------------------------------------------------------------------------
# Extended receipt with lineage field
# ---------------------------------------------------------------------------


@dataclass
class ReceiptLineageInfo:
    """Lineage metadata that may accompany a receipt."""

    consumed_resources: list[str] = field(default_factory=list)
    produced_resource: str | None = None


@dataclass
class ReceiptWithLineage:
    """A :class:`~stoa.types.Receipt` paired with optional lineage metadata."""

    receipt: Receipt
    lineage: ReceiptLineageInfo | None = None
    state_delta_resource: str | None = None


# ---------------------------------------------------------------------------
# lineage_graph
# ---------------------------------------------------------------------------


def lineage_graph(receipts: list[ReceiptWithLineage | Receipt]) -> LineageGraph:
    """Build a data lineage graph from an array of receipts.

    Nodes are resources (identified by URN). Edges connect resources that
    were consumed by a capability to the resource it produced.

    Args:
        receipts: List of :class:`~stoa.types.Receipt` or
            :class:`ReceiptWithLineage` objects.

    Returns:
        :class:`~stoa.types.LineageGraph` with nodes and edges.
    """
    nodes: dict[str, LineageNode] = {}
    edges: list[LineageEdge] = []
    edge_set: set[str] = set()

    for item in receipts:
        if isinstance(item, Receipt):
            receipt = item
            lin_info: ReceiptLineageInfo | None = None
            state_resource: str | None = None
        else:
            receipt = item.receipt
            lin_info = item.lineage
            state_resource = item.state_delta_resource

        cap = receipt.cap

        # Determine produced resource
        produced_urn: str | None = None
        if lin_info and lin_info.produced_resource:
            produced_urn = lin_info.produced_resource
        elif state_resource:
            produced_urn = state_resource

        if produced_urn:
            if produced_urn not in nodes:
                nodes[produced_urn] = LineageNode(
                    resource=produced_urn,
                    produced_by=cap,
                    ts=receipt.ts,
                )

        # Determine consumed resources
        consumed: list[str] = []
        if lin_info and lin_info.consumed_resources:
            consumed = lin_info.consumed_resources

        for consumed_urn in consumed:
            if consumed_urn not in nodes:
                nodes[consumed_urn] = LineageNode(
                    resource=consumed_urn,
                    consumed_by=[cap],
                    ts=receipt.ts,
                )
            else:
                node = nodes[consumed_urn]
                if node.consumed_by is None:
                    node.consumed_by = [cap]
                elif cap not in node.consumed_by:
                    node.consumed_by.append(cap)

            if produced_urn:
                edge_key = f"{consumed_urn}|{produced_urn}|{cap}"
                if edge_key not in edge_set:
                    edge_set.add(edge_key)
                    edges.append(
                        LineageEdge.model_validate(
                            {"from": consumed_urn, "to": produced_urn, "via": cap}
                        )
                    )

    return LineageGraph(nodes=list(nodes.values()), edges=edges)


# ---------------------------------------------------------------------------
# Graph utilities
# ---------------------------------------------------------------------------


def find_ancestors(resource_urn: str, graph: LineageGraph) -> list[str]:
    """Find all ancestors of a resource in the lineage graph.

    Useful for: "what data went into producing this resource?"

    Args:
        resource_urn: The resource URN to trace back from.
        graph: A :class:`~stoa.types.LineageGraph`.

    Returns:
        List of ancestor resource URNs (breadth-first).
    """
    ancestors: set[str] = set()
    queue = [resource_urn]
    while queue:
        current = queue.pop(0)
        for edge in graph.edges:
            if edge.to == current and edge.from_ not in ancestors:
                ancestors.add(edge.from_)
                queue.append(edge.from_)
    return list(ancestors)


def find_descendants(resource_urn: str, graph: LineageGraph) -> list[str]:
    """Find all descendants of a resource in the lineage graph.

    Useful for: "what was produced using this resource?"

    Args:
        resource_urn: The resource URN to trace forward from.
        graph: A :class:`~stoa.types.LineageGraph`.

    Returns:
        List of descendant resource URNs (breadth-first).
    """
    descendants: set[str] = set()
    queue = [resource_urn]
    while queue:
        current = queue.pop(0)
        for edge in graph.edges:
            if edge.from_ == current and edge.to not in descendants:
                descendants.add(edge.to)
                queue.append(edge.to)
    return list(descendants)


def to_dot(graph: LineageGraph) -> str:
    """Export the lineage graph as a DOT format string (for Graphviz).

    Args:
        graph: A :class:`~stoa.types.LineageGraph`.

    Returns:
        DOT language string suitable for rendering with Graphviz.
    """
    lines = ['digraph stoa_lineage {', '  rankdir="LR";']

    for node in graph.nodes:
        label = node.resource.replace("urn:stoa:res:", "")
        produced_by = f"\\nvia: {node.produced_by}" if node.produced_by else ""
        lines.append(f'  "{node.resource}" [label="{label}{produced_by}"];')

    for edge in graph.edges:
        cap_label = edge.via.replace("urn:stoa:cap:", "")
        lines.append(f'  "{edge.from_}" -> "{edge.to}" [label="{cap_label}"];')

    lines.append("}")
    return "\n".join(lines)
