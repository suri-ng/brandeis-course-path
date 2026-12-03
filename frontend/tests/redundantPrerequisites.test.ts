import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { CourseGraph, PrereqGroup } from '../src/types/course.ts'
import { redundantPrerequisiteSources } from '../src/utils/redundantPrerequisites.ts'

const and = (...items: PrereqGroup['items']): PrereqGroup => ({ operator: 'AND', items })
const or = (...items: PrereqGroup['items']): PrereqGroup => ({ operator: 'OR', items })

function references(group: PrereqGroup): string[] {
    return group.items.flatMap((item) => typeof item === 'string' ? [item] : references(item))
}

function graphFromRules(rules: Record<string, PrereqGroup>): CourseGraph {
    return {
        nodes: Object.entries(rules).map(([code, pre_req]) => ({
            code,
            is_external: false,
            data: { code, title: code, description: '', core_req: [], pre_req },
        })),
        edges: Object.entries(rules).flatMap(([target, rule]) =>
            [...new Set(references(rule))].map((source) => ({ source, target, line_style: 'solid' as const })),
        ),
    }
}

function hiddenFor(target: PrereqGroup, otherRules: Record<string, PrereqGroup>) {
    return redundantPrerequisiteSources(graphFromRules({ Target: target, ...otherRules }), 'Target')
}

test('hides the redundant ancestor in the actual PSYC 161a OR branch', () => {
    const catalog: CourseGraph = JSON.parse(
        readFileSync(new URL('../../backend/data/catalog.json', import.meta.url), 'utf8'),
    )
    const target = 'PSYC 161a'
    const hidden = redundantPrerequisiteSources(catalog, target)
    const remaining = catalog.edges
        .filter((edge) => edge.target === target && !hidden.has(edge.source))
        .map((edge) => edge.source)

    assert.deepEqual(hidden, new Set(['PSYC 10a']))
    assert.deepEqual(new Set(remaining), new Set(['PSYC 31a', 'PSYC 32a']))
    assert(catalog.edges.some((edge) => edge.source === 'PSYC 10a' && edge.target === 'PSYC 31a'))
})

test('still hides the shortcut in a flat AND group', () => {
    assert.deepEqual(hiddenFor(and('A', 'B'), { B: and('A') }), new Set(['A']))
})

test('keeps an independent OR alternative even when another alternative needs it', () => {
    assert.deepEqual(hiddenFor(or('A', 'B'), { B: and('A') }), new Set())
})

test('keeps the edge if any occurrence needs it in a different OR branch', () => {
    assert.deepEqual(hiddenFor(or(and('A', 'B'), and('A', 'C')), { B: and('A') }), new Set())
})

test('hides the edge when each occurrence is covered in its own branch', () => {
    assert.deepEqual(
        hiddenFor(or(and('A', 'B'), and('A', 'C')), { B: and('A'), C: and('A') }),
        new Set(['A']),
    )
})

test('keeps the edge if the indirect prerequisite is optional', () => {
    assert.deepEqual(hiddenFor(and('A', 'B'), { B: or('A', 'C') }), new Set())
})

test('follows a prerequisite guaranteed transitively by every alternative', () => {
    assert.deepEqual(
        hiddenFor(and('A', 'B'), { B: or('C', 'D'), C: and('A'), D: and('E'), E: and('A') }),
        new Set(['A']),
    )
})

test('uses an outer AND sibling to cover an occurrence inside a nested group', () => {
    assert.deepEqual(hiddenFor(and('B', or(and('A', 'C'), 'D')), { B: and('A') }), new Set(['A']))
})

test('keeps both direct edges in a mutual dependency', () => {
    assert.deepEqual(hiddenFor(and('A', 'B'), { A: and('B'), B: and('A') }), new Set())
})

test('does not infer a shortcut by walking back through the selected course', () => {
    assert.deepEqual(hiddenFor(and('A', 'B'), { B: and('Target') }), new Set())
})
