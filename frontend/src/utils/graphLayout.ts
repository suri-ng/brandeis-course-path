import dagre from 'dagre'
import type { CourseGraph, Node } from '../types/course'

export const NODE_WIDTH = 220
export const NODE_HEIGHT = 56
export const LEVEL_HEADING_HEIGHT = 56
const ROWS_BEFORE_SPLIT = 9
const ROW_GAP = 8
const STACK_GAP = 16
const LEVEL_GAP = 56

export function getCourseGroups(graph: CourseGraph) {
    const dependencies = new dagre.graphlib.Graph()
    for (const node of graph.nodes) dependencies.setNode(node.code, {})
    for (const { source, target } of graph.edges) dependencies.setEdge(source, target)

    // A cycle has no internal ordering. Give its courses one shared level.
    const cycleByCode = new Map<string, string[]>()
    for (const cycle of dagre.graphlib.alg.findCycles(dependencies)) {
        for (const code of cycle) cycleByCode.set(code, cycle)
    }

    const depthByCode = new Map<string, number>()
    function depth(code: string): number {
        const cached = depthByCode.get(code)
        if (cached !== undefined) return cached

        const group = cycleByCode.get(code) ?? [code]
        const inGroup = new Set(group)
        let level = 1
        for (const member of group) {
            for (const edge of dependencies.inEdges(member) ?? []) {
                if (!inGroup.has(edge.v)) level = Math.max(level, depth(edge.v) + 1)
            }
        }
        for (const member of group) depthByCode.set(member, level)
        return level
    }

    const levels = new Map<number, Node[]>()
    const standaloneByLevel = new Map<number, Node[]>([[1, []], [2, []]])
    const standaloneUpperLevel: Node[] = []
    for (const node of graph.nodes) {
        if (!dependencies.inEdges(node.code)?.length && !dependencies.outEdges(node.code)?.length) {
            const number = Number(node.code.match(/\s+(\d+)/)?.[1])
            if (node.data?.pre_req_text != null) {
                standaloneByLevel.get(2)?.push(node)
            } else if (number > 200 && node.data) {
                standaloneUpperLevel.push(node)
            } else {
                standaloneByLevel.get(1)?.push(node)
            }
            continue
        }
        const level = depth(node.code)
        const courses = levels.get(level) ?? []
        courses.push(node)
        levels.set(level, courses)
    }

    const byCode = new Intl.Collator(undefined, { numeric: true })
    const sortCourses = (courses: Node[]) => courses.sort(
        (left, right) => byCode.compare(left.code, right.code),
    )
    for (const [level, courses] of levels) levels.set(level, sortCourses(courses))
    for (const [level, courses] of standaloneByLevel) {
        if (courses.length) {
            levels.set(level, [...(levels.get(level) ?? []), ...sortCourses(courses)])
        }
    }

    const groups = [...levels.entries()]
        .sort(([left], [right]) => left - right)
        .map(([level, courses]) => ({ id: `level-${level}`, title: `Level ${level}`, courses }))

    if (standaloneUpperLevel.length) {
        groups.push({
            id: 'standalone-upper-level',
            title: 'Standalone courses above 200',
            courses: sortCourses(standaloneUpperLevel),
        })
    }

    return groups
}

export function layoutGraph(groups: ReturnType<typeof getCourseGroups>) {
    let x = 0
    return groups.map(({ id, title, courses }) => {
        const stacks = courses.length > ROWS_BEFORE_SPLIT ? 2 : 1
        const width = stacks * NODE_WIDTH + (stacks - 1) * STACK_GAP
        const cards = courses.map((course, index) => {
            // Fill across each row so trailing courses sit below the prerequisite chain.
            const stack = index % stacks
            const row = Math.floor(index / stacks)
            return {
                course,
                position: {
                    x: x + stack * (NODE_WIDTH + STACK_GAP),
                    y: LEVEL_HEADING_HEIGHT + row * (NODE_HEIGHT + ROW_GAP),
                },
            }
        })
        const lane = { id, title, x, width, cards }
        x += width + LEVEL_GAP
        return lane
    })
}
