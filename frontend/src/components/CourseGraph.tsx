import type { ReactNode } from 'react'
import {
    Background, //adds dotted grid behind the graph
    Controls, //adds zoom-in, zoom-out, fit-view buttons
    MarkerType, //provides arrowhead types
    ReactFlow, //main graph canvas
    type Edge as FlowEdge, //TypeScript type for React Flow edge
    type Node as FlowNode, //TypeScript type for React Flow node
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import type {
    CourseGraph as CourseGraphData,
} from '../types/course'
import CourseNode from './CourseNode'

interface CourseGraphProps {
    graph: CourseGraphData
}

type CourseFlowNode = FlowNode<{
    label: ReactNode
}>

function CourseGraph({
    graph,
}: CourseGraphProps) {
    const flowNodes: CourseFlowNode[] = graph.nodes.map((node, index) => ({
        id: node.code,

        position: {
            x: (index % 5) * 260,
            y: Math.floor(index / 5) * 130,
        },

        data: {
            label: (
                <CourseNode
                    code={node.code}
                    title={node.data?.title}
                />
            ),
        },
    }))

    const flowEdges: FlowEdge[] = graph.edges.map((edge) => ({
        id: `${edge.source}->${edge.target}`,
        source: edge.source,
        target: edge.target,

        marketEnd: {
            type: MarkerType.ArrowClosed,
        },

        style:
            edge.line_style ==='dashed'? { strokeDasharray: '6 4' }
            : undefined,
    }))

    return (
        <div className="course-graph">
            <ReactFlow
                defaultNodes={flowNodes}
                defaultEdges={flowEdges}
                fitView
            >
                <Background />
                <Controls />
            </ReactFlow>
        </div>
    )
}

export default CourseGraph