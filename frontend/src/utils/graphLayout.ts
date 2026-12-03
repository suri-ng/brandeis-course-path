import dagre from 'dagre'
import {
    Position,
    type Edge as FlowEdge,
    type Node as FlowNode,
} from '@xyflow/react'

const NODE_WIDTH = 220
const NODE_HEIGHT = 56
const COLUMN_GAP = 44
const ROW_GAP = 8
const MIN_COLUMNS = 5

interface LayoutResult {
    nodes: FlowNode[]
    edges: FlowEdge[]
}

export function layoutGraph(
    nodes: FlowNode[],
    edges: FlowEdge[],
): LayoutResult {
    if (nodes.length === 0) return { nodes, edges }

    const dagreGraph = new dagre.graphlib.Graph()

    dagreGraph.setDefaultEdgeLabel(() => ({}))

    dagreGraph.setGraph({
        rankdir: 'LR',
        ranksep: 100,
        nodesep: 40,
    })

    for (const node of nodes) {
        dagreGraph.setNode(node.id, {
            width: NODE_WIDTH,
            height: NODE_HEIGHT,
        })
    }

    for (const edge of edges) {
        dagreGraph.setEdge(edge.source, edge.target)
    }

    dagre.layout(dagreGraph)

    const sorted = nodes.map((node) => ({ id: node.id, ...dagreGraph.node(node.id) }))
        .sort((left, right) => left.x - right.x || left.y - right.y)
    const positionById = new Map(sorted.map((node) => [node.id, node]))
    const columns = Math.max(new Set(sorted.map((node) => node.x)).size, MIN_COLUMNS)
    const incoming = new Map(sorted.map((node) => [node.id, [] as string[]]))
    const outgoing = new Map(sorted.map((node) => [node.id, [] as string[]]))

    for (const edge of edges) {
        const source = positionById.get(edge.source)
        const target = positionById.get(edge.target)
        // A cycle can produce backward edges. Keep them visible and constrain forward edges.
        if (source && target && source.x < target.x) {
            incoming.get(target.id)?.push(source.id)
            outgoing.get(source.id)?.push(target.id)
        }
    }

    const latest = new Map<string, number>()
    for (const node of sorted.toReversed()) {
        const successors = outgoing.get(node.id) ?? []
        const limit = successors.reduce(
            (column, id) => Math.min(column, (latest.get(id) ?? columns - 1) - 1),
            columns - 1,
        )
        latest.set(node.id, limit)
    }

    // Place constrained courses first, then use the shortest eligible column.
    const byDeadline = [...sorted].sort(
        (left, right) => (latest.get(left.id) ?? 0) - (latest.get(right.id) ?? 0),
    )
    const cardsByColumn: string[][] = Array.from({ length: columns }, () => [])
    const assigned = new Map<string, number>()
    for (const node of byDeadline) {
        const first = (incoming.get(node.id) ?? []).reduce(
            (column, id) => Math.max(column, (assigned.get(id) ?? -1) + 1),
            0,
        )
        let column = first
        for (let candidate = first + 1; candidate <= (latest.get(node.id) ?? 0); candidate++) {
            if (cardsByColumn[candidate].length < cardsByColumn[column].length) column = candidate
        }
        cardsByColumn[column].push(node.id)
        assigned.set(node.id, column)
    }

    // Move cards to shorter columns when their prerequisites and dependents allow it.
    let moved = true
    while (moved) {
        moved = false
        for (const { id } of sorted) {
            const current = assigned.get(id) ?? 0
            const first = (incoming.get(id) ?? []).reduce(
                (bound, source) => Math.max(bound, (assigned.get(source) ?? -1) + 1),
                0,
            )
            const last = (outgoing.get(id) ?? []).reduce(
                (bound, target) => Math.min(bound, (assigned.get(target) ?? columns) - 1),
                columns - 1,
            )
            let destination = current
            for (let column = first; column <= last; column++) {
                if (cardsByColumn[column].length < cardsByColumn[destination].length) destination = column
            }
            if (cardsByColumn[current].length - cardsByColumn[destination].length >= 2) {
                cardsByColumn[current] = cardsByColumn[current].filter((code) => code !== id)
                cardsByColumn[destination].push(id)
                assigned.set(id, destination)
                moved = true
            }
        }
    }

    const gridPositions = new Map<string, { x: number; y: number }>()
    cardsByColumn.forEach((cards, column) => {
        cards.sort((left, right) => (positionById.get(left)?.y ?? 0) - (positionById.get(right)?.y ?? 0))
        cards.forEach((id, row) => gridPositions.set(id, {
            x: column * (NODE_WIDTH + COLUMN_GAP),
            y: row * (NODE_HEIGHT + ROW_GAP),
        }))
    })

    const layoutedNodes = nodes.map((node) => {
        return {
            ...node,
            width: NODE_WIDTH,
            height: NODE_HEIGHT,

            sourcePosition: Position.Right,
            targetPosition: Position.Left,

            position: gridPositions.get(node.id) ?? node.position,
        }
    })

    return {
        nodes: layoutedNodes,
        edges,
    }
}
