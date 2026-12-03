import type { CourseGraph, Node } from '../types/course'

const subjectsByPrefix: Record<string, { id: string; name: string }> = {
    COSI: { id: 'cosi', name: 'Computer Science' },
    PSYC: { id: 'psyc', name: 'Psychology' },
    NPSY: { id: 'psyc', name: 'Psychology' },
}

export function createSubjectViews(catalog: CourseGraph) {
    const subjects = new Map<string, { name: string; nodes: Node[] }>()

    for (const node of catalog.nodes) {
        if (node.is_external || !node.data) continue
        const prefix = node.code.split(' ')[0]
        const subject = subjectsByPrefix[prefix] ?? { id: prefix, name: prefix }
        const existing = subjects.get(subject.id)
        if (existing) {
            existing.nodes.push(node)
        } else {
            subjects.set(subject.id, { name: subject.name, nodes: [node] })
        }
    }

    return Array.from(subjects, ([id, subject]) => {
        const listedCodes = new Set(subject.nodes.map((node) => node.code))
        const edges = catalog.edges.filter((edge) => listedCodes.has(edge.target))
        const outsideCodes = new Set(edges.map((edge) => edge.source))
        const nodes = [...subject.nodes]
        for (const code of outsideCodes) {
            if (!listedCodes.has(code)) {
                nodes.push({ code, data: null, is_external: true })
            }
        }
        return { id, name: subject.name, graph: { nodes, edges } }
    }).sort((left, right) => left.name.localeCompare(right.name))
}
