import { useMemo, useState } from 'react'
import type { CourseGraph } from '../types/course'
import { createSubjectViews } from '../utils/subjectViews'
import CourseGraphView from './CourseGraph'

export default function SubjectRoadmap({ catalog }: { catalog: CourseGraph }) {
    const subjects = useMemo(() => createSubjectViews(catalog), [catalog])
    const [subjectId, setSubjectId] = useState<string | null>(null)
    const active = subjects.find((subject) => subject.id === subjectId) ?? subjects[0]

    if (!active) return <p>No subject courses in the prepared catalog.</p>

    return (
        <>
            <nav className="subject-switcher" aria-label="Catalog subject">
                {subjects.map((subject) => (
                    <button
                        key={subject.id}
                        type="button"
                        aria-pressed={subject.id === active.id}
                        onClick={() => setSubjectId(subject.id)}
                    >
                        {subject.name}
                    </button>
                ))}
            </nav>
            <CourseGraphView key={active.id} graph={active.graph} />
        </>
    )
}
