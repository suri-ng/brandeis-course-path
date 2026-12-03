import { layoutGraph } from '../utils/graphLayout'
import { useMemo, useRef, useState } from 'react'

import {
    Background, //adds dotted grid behind the graph
    Controls, //adds zoom-in, zoom-out, fit-view buttons
    MarkerType, //provides arrowhead types
    ReactFlow, //main graph canvas
    type Edge as FlowEdge, //TypeScript type for React Flow edge
    type Node as FlowNode, //TypeScript type for React Flow node
    type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import type {
    CourseGraph as CourseGraphData,
} from '../types/course'
import CourseNode from './CourseNode'
import CourseDetails from './CourseDetails'
import SearchBar from './SearchBar'

interface CourseGraphProps {
    graph: CourseGraphData
}

function CourseGraphView({
    graph,
}: CourseGraphProps) {
    const [selectedCode, setSelectedCode] = useState<string | null>(null)
    const flow = useRef<ReactFlowInstance | null>(null)
    const canvas = useRef<HTMLDivElement | null>(null)
    const courses = useMemo(
        () => graph.nodes.flatMap((node) => !node.is_external && node.data ? [node.data] : []),
        [graph.nodes],
    )
    const selectedCourse = courses.find((course) => course.code === selectedCode)

    const {
        nodes: layoutedNodes,
        edges: layoutedEdges,
    } = useMemo(() => {
        const flowNodes: FlowNode[] = graph.nodes.map((node) => ({
            id: node.code,
            className: 'course-flow-node',
            position: { x: 0, y: 0 },
            data: {},
        }))

        const flowEdges: FlowEdge[] = graph.edges.map((edge) => ({
            id: `${edge.source}->${edge.target}`,
            source: edge.source,
            target: edge.target,

            markerEnd: {
                type: MarkerType.ArrowClosed,
            },

            style:
                edge.line_style ==='dashed'
                    ? { strokeDasharray: '6 4' }
                    : undefined,
        }))

        return layoutGraph(flowNodes, flowEdges)
    }, [graph])

    const highlight = useMemo(() => {
        const related = new Set<string>()
        const upstream = new Set<string>()
        const downstream = new Set<string>()
        if (!selectedCode) return { related, upstream, downstream }

        // Walk upstream once per node. A visited set also handles cyclic data.
        related.add(selectedCode)
        const pending = [selectedCode]
        while (pending.length) {
            const target = pending.pop()
            for (const edge of layoutedEdges) {
                if (edge.target !== target) continue
                upstream.add(edge.id)
                if (!related.has(edge.source)) {
                    related.add(edge.source)
                    pending.push(edge.source)
                }
            }
        }

        for (const edge of layoutedEdges) {
            if (edge.source === selectedCode) {
                downstream.add(edge.id)
                related.add(edge.target)
            }
        }
        return { related, upstream, downstream }
    }, [layoutedEdges, selectedCode])

    const nodes: FlowNode[] = layoutedNodes.map((node, index) => {
        const catalogNode = graph.nodes[index]
        const isSelected = node.id === selectedCode
        const track = selectedCode && !highlight.related.has(node.id) ? 'dimmed' : ''

        return {
            ...node,
            className: `course-flow-node ${isSelected ? 'course-flow-node--selected' : ''} ${track}`,
            data: {
                label: (
                    <CourseNode
                        code={node.id}
                        title={catalogNode.data?.title}
                        isSelected={isSelected}
                        onSelect={catalogNode.is_external ? undefined : () => setSelectedCode(node.id)}
                    />
                ),
            },
        }
    })

    const edges: FlowEdge[] = layoutedEdges.map((edge) => {
        const direction = highlight.downstream.has(edge.id)
            ? 'downstream'
            : highlight.upstream.has(edge.id) ? 'upstream' : ''
        const color = direction === 'downstream'
            ? '#0b805e'
            : direction === 'upstream' ? '#1b65bf' : undefined

        return {
            ...edge,
            className: direction ? `course-edge--${direction}` : selectedCode ? 'dimmed' : '',
            style: {
                ...edge.style,
                stroke: color,
                strokeWidth: color ? 2.5 : undefined,
            },
            markerEnd: { type: MarkerType.ArrowClosed, color },
        }
    })

    return (
        <section className="course-explorer" aria-label="Course roadmap">
            <SearchBar
                courses={courses}
                selectedCode={selectedCode}
                onSelect={(code) => {
                    setSelectedCode(code)
                    void flow.current?.fitView({ nodes: [{ id: code }], maxZoom: 1, duration: 200 })
                }}
            />
            {selectedCourse && (
                <CourseDetails course={selectedCourse} onClear={() => setSelectedCode(null)} />
            )}
            {selectedCourse && (
                <ul className="course-legend" aria-label="Highlighted edges">
                    <li className="course-legend__upstream">Prerequisite paths (including alternatives)</li>
                    <li className="course-legend__downstream">Direct dependents</li>
                </ul>
            )}
            <div className="course-graph" ref={canvas}>
                <ReactFlow
                    nodes={nodes}
                    edges={edges}
                    onInit={(instance) => {
                        flow.current = instance
                        const width = canvas.current?.clientWidth ?? 0
                        const right = Math.max(1, ...layoutedNodes.map((node) => node.position.x + (node.width ?? 0)))
                        const padding = 16
                        const zoom = Math.max(0.65, Math.min(1, (width - padding * 2) / right))
                        void instance.setViewport({ x: padding, y: padding, zoom })
                    }}
                    onPaneClick={() => setSelectedCode(null)}
                    nodesDraggable={false}
                    nodesConnectable={false}
                    nodesFocusable={false}
                    edgesFocusable={false}
                    elementsSelectable={false}
                    minZoom={0.04}
                >
                    <Background />
                    <Controls showInteractive={false} />
                </ReactFlow>
            </div>
        </section>
    )
}

export default CourseGraphView
