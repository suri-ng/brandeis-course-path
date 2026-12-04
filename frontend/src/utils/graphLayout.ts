import dagre from 'dagre'
import type { CourseGraph, Edge, Node } from '../types/course'

export const NODE_WIDTH = 220
export const NODE_HEIGHT = 56
export const LEVEL_HEADING_HEIGHT = 56
const ROWS_BEFORE_SPLIT = 9
const ROW_GAP = 8
const STACK_GAP = 16
const LEVEL_GAP = 56
const DOWNSTREAM_DEPTH = 3
const GROUPING_PASSES = 3
const GROUPING_WEIGHT = 12
const EDGE_DIRECTION_WEIGHT = 0.75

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

type CourseGroups = ReturnType<typeof getCourseGroups>

interface ColumnPlan {
    stacks: number
    connectedCount: number
    connectedSide: number
}

function planColumns(groups: CourseGroups, edgeBalance: ReadonlyMap<string, number>) {
    return groups.map(({ courses }): ColumnPlan => {
        const stacks = courses.length > ROWS_BEFORE_SPLIT ? 2 : 1
        const connected = courses.filter(({ code }) => edgeBalance.has(code))
        // Keep the connected part narrow when standalone courses make the level wide.
        const compact = stacks === 2 && connected.length <= ROWS_BEFORE_SPLIT &&
            courses.length - connected.length > connected.length
        const balance = connected.reduce((sum, { code }) => sum + (edgeBalance.get(code) ?? 0), 0)
        return {
            stacks,
            connectedCount: compact ? connected.length : 0,
            connectedSide: balance > 0 ? 1 : 0,
        }
    })
}

function placeCards(groups: CourseGroups, plans: readonly ColumnPlan[]) {
    let x = 0
    return groups.map(({ id, title, courses }, laneIndex) => {
        const { stacks, connectedCount, connectedSide } = plans[laneIndex]
        const width = stacks * NODE_WIDTH + (stacks - 1) * STACK_GAP
        const cards = courses.map((course, index) => {
            const compactCard = index < connectedCount
            const offset = index - connectedCount
            const stack = compactCard ? connectedSide : offset % stacks
            const row = compactCard ? index : connectedCount + Math.floor(offset / stacks)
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

type PositionedLanes = ReturnType<typeof placeCards>

function placementScore(lanes: PositionedLanes, edges: readonly Edge[]) {
    const positions = new Map(lanes.flatMap(({ cards }) =>
        cards.map(({ course, position }) => [course.code, position] as const),
    ))
    const lines = edges.flatMap(({ source, target }) => {
        const start = positions.get(source)
        const end = positions.get(target)
        if (!start || !end || start.x + NODE_WIDTH >= end.x) return []
        return [{ source, target, start, end }]
    })

    // Estimate crossings with straight segments between the actual card slots.
    // The renderer can still use curves, so this is a layout score only.
    let crossings = 0
    const yAt = ({ start, end }: (typeof lines)[number], x: number) =>
        start.y + (end.y - start.y) * (x - start.x - NODE_WIDTH) / (end.x - start.x - NODE_WIDTH)
    for (const [index, first] of lines.entries()) {
        for (let next = index + 1; next < lines.length; next++) {
            const second = lines[next]
            if (first.source === second.source || first.target === second.target) continue
            const left = Math.max(first.start.x, second.start.x) + NODE_WIDTH
            const right = Math.min(first.end.x, second.end.x)
            if (left >= right) continue
            const leftDifference = yAt(first, left) - yAt(second, left)
            const rightDifference = yAt(first, right) - yAt(second, right)
            if (leftDifference * rightDifference < 0) crossings++
        }
    }

    return {
        crossings,
        verticalDistance: lines.reduce((sum, { start, end }) => sum + Math.abs(end.y - start.y), 0),
    }
}

interface RelatedPair {
    left: string
    right: string
    strength: number
}

function sharedDownstreamCourses(groups: CourseGroups, edges: readonly Edge[]) {
    const dependents = new Map<string, string[]>()
    for (const { source, target } of edges) {
        const destinations = dependents.get(source) ?? []
        destinations.push(target)
        dependents.set(source, destinations)
    }

    function distancesFrom(source: string) {
        const distances = new Map([[source, 0]])
        const pending = [{ code: source, distance: 0 }]
        for (const { code, distance } of pending) {
            if (distance === DOWNSTREAM_DEPTH) continue
            for (const target of dependents.get(code) ?? []) {
                if (distances.has(target)) continue
                distances.set(target, distance + 1)
                pending.push({ code: target, distance: distance + 1 })
            }
        }
        distances.delete(source)
        return distances
    }

    return groups.map(({ courses }) => {
        const pairs: RelatedPair[] = []
        if (courses.length <= ROWS_BEFORE_SPLIT) return pairs

        const reach = courses
            .filter(({ code }) => dependents.has(code))
            .map(({ code }) => ({ code, distances: distancesFrom(code) }))

        for (const [index, left] of reach.entries()) {
            for (const right of reach.slice(index + 1)) {
                let strength = 0
                for (const [target, distance] of left.distances) {
                    const otherDistance = right.distances.get(target)
                    if (otherDistance !== undefined) {
                        // Common immediate dependents count most. Distant paths count less.
                        strength += 0.5 ** (distance + otherDistance - 2)
                    }
                }
                if (strength) pairs.push({ left: left.code, right: right.code, strength })
            }
        }
        return pairs
    })
}

function columnAffinity(courses: readonly Node[], pairs: readonly RelatedPair[]) {
    const slots = new Map(courses.map(({ code }, index) => [code, index]))
    let affinity = 0
    for (const { left, right, strength } of pairs) {
        const a = slots.get(left)!
        const b = slots.get(right)!
        if (a % 2 !== b % 2) continue
        const rowGap = Math.abs(a - b) / 2
        // The reward falls off with distance so sharing a column only helps
        // when the cards are also close enough to read together.
        affinity += strength / rowGap
    }
    return affinity
}

function rightColumnBalance(courses: readonly Node[], edgeBalance: ReadonlyMap<string, number>) {
    return courses.reduce((sum, { code }, slot) =>
        slot % 2 ? sum + (edgeBalance.get(code) ?? 0) : sum, 0)
}

function refineColumns(
    groups: CourseGroups,
    lanes: PositionedLanes,
    edges: readonly Edge[],
    edgeBalance: ReadonlyMap<string, number>,
    plans: readonly ColumnPlan[],
) {
    const relatedByGroup = sharedDownstreamCourses(groups, edges)
    // Use edge direction as a preference alongside grouping. Both are weighed
    // against how many crossings and vertical jumps the swap would create.
    const layoutCost = (layout: PositionedLanes) => {
        const { crossings, verticalDistance } = placementScore(layout, edges)
        return crossings + verticalDistance / ((NODE_HEIGHT + ROW_GAP) * 10)
    }
    let currentCost = layoutCost(lanes)
    for (let pass = 0; pass < GROUPING_PASSES; pass++) {
        let moved = false
        for (const [index, pairs] of relatedByGroup.entries()) {
            if (plans[index].stacks < 2 || plans[index].connectedCount) continue
            const group = groups[index]
            const original = group.courses
            const connectedSlots = original.flatMap(({ code }, slot) => edgeBalance.has(code) ? [slot] : [])
            const startingAffinity = columnAffinity(original, pairs)
            const startingBalance = rightColumnBalance(original, edgeBalance)
            let best = { courses: original, lanes, cost: currentCost, gain: 0 }

            for (const [position, left] of connectedSlots.entries()) {
                for (const right of connectedSlots.slice(position + 1)) {
                    const courses = [...original]
                    courses[left] = original[right]
                    courses[right] = original[left]
                    const affinityGain = columnAffinity(courses, pairs) - startingAffinity
                    const directionGain = rightColumnBalance(courses, edgeBalance) - startingBalance
                    if (affinityGain <= 0 && directionGain <= 0) continue

                    groups[index] = { ...group, courses }
                    const candidate = placeCards(groups, plans)
                    const cost = layoutCost(candidate)
                    const gain = affinityGain * GROUPING_WEIGHT + directionGain * EDGE_DIRECTION_WEIGHT
                        - (cost - currentCost)
                    if (gain > best.gain) best = { courses, lanes: candidate, cost, gain }
                }
            }

            groups[index] = { ...group, courses: best.courses }
            if (best.gain > 0) {
                lanes = best.lanes
                currentCost = best.cost
                moved = true
            }
        }
        if (!moved) break
    }
    return lanes
}

export function layoutGraph(groups: CourseGroups, edges: readonly Edge[] = []) {
    const neighbors = new Map<string, Set<string>>()
    const edgeBalance = new Map<string, number>()
    const levelByCode = new Map(groups.flatMap(({ id, courses }) =>
        courses.map(({ code }) => [code, id] as const),
    ))
    function addNeighbor(code: string, other: string) {
        const existing = neighbors.get(code)
        if (existing) existing.add(other)
        else neighbors.set(code, new Set([other]))
    }
    for (const { source, target } of edges) {
        if (source === target) continue
        addNeighbor(source, target)
        addNeighbor(target, source)
        // Edges within one level (cycles) give neither card a side preference.
        const weight = levelByCode.get(source) === levelByCode.get(target) ? 0 : 1
        edgeBalance.set(source, (edgeBalance.get(source) ?? 0) + weight)
        edgeBalance.set(target, (edgeBalance.get(target) ?? 0) - weight)
    }

    const plans = planColumns(groups, edgeBalance)
    let lanes = placeCards(groups, plans)
    if (!edges.length) return lanes

    const ordered = [...groups]
    let score = placementScore(lanes, edges)
    for (let sweep = 0; sweep < 4; sweep++) {
        let improved = false
        const indices = ordered.map((_, index) => index)
        if (sweep % 2) indices.reverse()

        for (const index of indices) {
            const group = ordered[index]
            const connected = group.courses.filter((course) => neighbors.has(course.code))
            if (connected.length < 2) continue

            const rows = new Map(lanes.flatMap(({ cards }) =>
                cards.map(({ course, position }) => [course.code, position.y] as const),
            ))
            const averageRow = new Map(connected.map(({ code }) => {
                const adjacentRows = [...(neighbors.get(code) ?? [])].flatMap((neighbor) => {
                    const row = rows.get(neighbor)
                    return row === undefined ? [] : [row]
                })
                const mean = adjacentRows.length
                    ? adjacentRows.reduce((sum, row) => sum + row, 0) / adjacentRows.length
                    : rows.get(code) ?? 0
                return [code, mean]
            }))
            connected.sort((left, right) => averageRow.get(left.code)! - averageRow.get(right.code)!)
            const standalone = group.courses.filter((course) => !neighbors.has(course.code))
            const courses = [...connected, ...standalone]
            if (courses.every((course, slot) => course === group.courses[slot])) continue

            ordered[index] = { ...group, courses }
            const candidate = placeCards(ordered, plans)
            const candidateScore = placementScore(candidate, edges)
            if (
                candidateScore.crossings < score.crossings ||
                (candidateScore.crossings === score.crossings &&
                    candidateScore.verticalDistance < score.verticalDistance)
            ) {
                lanes = candidate
                score = candidateScore
                improved = true
            } else {
                ordered[index] = group
            }
        }
        if (!improved) break
    }

    return refineColumns(ordered, lanes, edges, edgeBalance, plans)
}
