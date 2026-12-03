import type { CourseGraph, PrereqGroup } from '../types/course'

type Prerequisite = string | PrereqGroup

function guaranteesCourse(requirement: Prerequisite, guarantees: ReadonlySet<string>): boolean {
    if (typeof requirement === 'string') return guarantees.has(requirement)
    if (requirement.operator === 'AND') {
        return requirement.items.some((item) => guaranteesCourse(item, guarantees))
    }
    return requirement.items.length > 0 &&
        requirement.items.every((item) => guaranteesCourse(item, guarantees))
}

function coursesThatGuarantee(
    source: string,
    requirements: ReadonlyMap<string, PrereqGroup>,
): Set<string> {
    // Start with the source itself and follow only relationships that establish it.
    // Repeating until stable handles transitive prerequisites and cycles.
    const guarantees = new Set([source])
    let previousSize = 0
    while (guarantees.size !== previousSize) {
        previousSize = guarantees.size
        for (const [code, requirement] of requirements) {
            if (!guarantees.has(code) && guaranteesCourse(requirement, guarantees)) {
                guarantees.add(code)
            }
        }
    }
    return guarantees
}

function needsDirectEdge(
    requirement: Prerequisite,
    source: string,
    coveringCourses: ReadonlySet<string>,
): boolean {
    if (typeof requirement === 'string') return requirement === source

    // An AND group can use a sibling requirement to cover the source. OR
    // alternatives must be checked independently because only one may be taken.
    if (requirement.operator === 'AND' && guaranteesCourse(requirement, coveringCourses)) {
        return false
    }
    return requirement.items.some((item) => needsDirectEdge(item, source, coveringCourses))
}

export function redundantPrerequisiteSources(graph: CourseGraph, selectedCode: string | null) {
    const redundant = new Set<string>()
    const selected = graph.nodes.find((node) => node.code === selectedCode)?.data?.pre_req
    if (!selected) return redundant

    const direct = graph.edges
        .filter((edge) => edge.target === selectedCode && edge.source !== selectedCode)
        .map((edge) => edge.source)
    if (direct.length < 2) return redundant

    const requirements = new Map<string, PrereqGroup>()
    for (const { code, data } of graph.nodes) {
        // A path back through the selected course cannot establish its prerequisite.
        if (code !== selectedCode && data?.pre_req) requirements.set(code, data.pre_req)
    }

    const guaranteesBySource = new Map(direct.map(
        (source) => [source, coursesThatGuarantee(source, requirements)],
    ))
    for (const [source, guarantees] of guaranteesBySource) {
        const coveringCourses = new Set(direct.filter((other) =>
            other !== source &&
            guarantees.has(other) &&
            // Preserve both edges if the courses require each other.
            !guaranteesBySource.get(other)?.has(source),
        ))
        if (coveringCourses.size && !needsDirectEdge(selected, source, coveringCourses)) {
            redundant.add(source)
        }
    }
    return redundant
}
