import { useMemo, useRef, useState } from 'react'

import {
    Background, //adds dotted grid behind the graph
    Controls, //adds zoom-in, zoom-out, fit-view buttons
    MarkerType, //provides arrowhead types
    Position,
    ReactFlow, //main graph canvas
    type Edge as FlowEdge, //TypeScript type for React Flow edge
    type Node as FlowNode, //TypeScript type for React Flow node
    type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import type {
    CourseGraph as CourseGraphData,
} from '../types/course'
import {
    getCourseGroups,
    layoutGraph,
    LEVEL_HEADING_HEIGHT,
    NODE_HEIGHT,
    NODE_WIDTH,
} from '../utils/graphLayout'
import { redundantPrerequisiteSources } from '../utils/redundantPrerequisites'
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

    const lanes = useMemo(() => layoutGraph(getCourseGroups(graph), graph.edges), [graph])
    const flowEdges = useMemo<FlowEdge[]>(() => graph.edges.map((edge) => ({
        id: `${edge.source}->${edge.target}`,
        source: edge.source,
        target: edge.target,
        style: edge.line_style === 'dashed' ? { strokeDasharray: '6 4' } : undefined,
    })), [graph.edges])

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
            for (const edge of flowEdges) {
                if (edge.target !== target) continue
                upstream.add(edge.id)
                if (!related.has(edge.source)) {
                    related.add(edge.source)
                    pending.push(edge.source)
                }
            }
        }

        for (const edge of flowEdges) {
            if (edge.source === selectedCode) {
                downstream.add(edge.id)
                related.add(edge.target)
            }
        }
        return { related, upstream, downstream }
    }, [flowEdges, selectedCode])

    const cards = lanes.flatMap((lane) => lane.cards)
    function selectFromSearch(code: string) {
        setSelectedCode(code)
        const position = cards.find(({ course }) => course.code === code)?.position
        const instance = flow.current
        if (!position || !instance) return
        void instance.setCenter(position.x + NODE_WIDTH / 2, position.y + NODE_HEIGHT / 2, {
            zoom: Math.max(0.65, instance.getZoom()),
            duration: 200,
        })
    }

    const headings: FlowNode[] = lanes.map((lane) => ({
        id: lane.id,
        className: 'course-level-heading',
        position: { x: lane.x, y: 0 },
        width: lane.width,
        height: LEVEL_HEADING_HEIGHT - 10,
        data: {
            label: (
                <div className="course-level-heading__content">
                    <h2>{lane.title}</h2>
                </div>
            ),
        },
    }))

    const nodes: FlowNode[] = [...headings, ...cards.map(({ course, position }) => {
        const isSelected = course.code === selectedCode
        const dimmed = selectedCode && !highlight.related.has(course.code)
        return {
            id: course.code,
            position,
            width: NODE_WIDTH,
            height: NODE_HEIGHT,
            sourcePosition: Position.Right,
            targetPosition: Position.Left,
            className: `course-flow-node ${isSelected ? 'course-flow-node--selected' : ''} ${dimmed ? 'dimmed' : ''}`,
            data: {
                label: (
                    <CourseNode
                        code={course.code}
                        title={course.data?.title}
                        isSelected={isSelected}
                        onSelect={course.is_external ? undefined : () => setSelectedCode(course.code)}
                    />
                ),
            },
        }
    })]

    const redundantSources = useMemo(
        () => redundantPrerequisiteSources(graph, selectedCode),
        [graph, selectedCode],
    )
    const edges: FlowEdge[] = flowEdges.filter(
        (edge) => !selectedCode || (
            (highlight.upstream.has(edge.id) || highlight.downstream.has(edge.id)) &&
            (edge.target !== selectedCode || !redundantSources.has(edge.source))
        ),
    ).map((edge) => {
        const direction = highlight.downstream.has(edge.id)
            ? 'downstream'
            : highlight.upstream.has(edge.id) ? 'upstream' : ''
        const color = direction === 'downstream'
            ? '#0b805e'
            : direction === 'upstream' ? '#1b65bf' : undefined

        return {
            ...edge,
            className: direction ? `course-edge--${direction}` : '',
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
                onSelect={selectFromSearch}
            />
            <div className="course-graph" ref={canvas}>
                <ReactFlow
                    nodes={nodes}
                    edges={edges}
                    onInit={(instance) => {
                        flow.current = instance
                        const width = canvas.current?.clientWidth ?? 0
                        const lastLane = lanes.at(-1)
                        const right = lastLane ? lastLane.x + lastLane.width : 1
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
                {selectedCourse && (
                    <div className="course-selection-overlay">
                        <CourseDetails course={selectedCourse} onClear={() => setSelectedCode(null)} />
                        <ul className="course-legend" aria-label="Highlighted edges">
                            <li className="course-legend__upstream">Prerequisite paths (including alternatives)</li>
                            <li className="course-legend__downstream">Direct dependents</li>
                        </ul>
                    </div>
                )}
            </div>
        </section>
    )
}

export default CourseGraphView
