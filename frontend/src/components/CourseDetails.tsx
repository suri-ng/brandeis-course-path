import type { Course, PrereqGroup } from '../types/course'

function Prerequisites({ group }: { group: PrereqGroup }) {
    if (group.items.length === 1 && typeof group.items[0] === 'string') {
        return <p>{group.items[0]}</p>
    }

    return (
        <>
            <p><strong>{group.operator}</strong> ({group.operator === 'AND' ? 'all required' : 'choose one'})</p>
            <ul className="prerequisite-group">
                {group.items.map((item, index) => (
                    <li key={index}>
                        {typeof item === 'string' ? item : <Prerequisites group={item} />}
                    </li>
                ))}
            </ul>
        </>
    )
}

interface CourseDetailsProps {
    course: Course
    onClear: () => void
}

export default function CourseDetails({ course, onClear }: CourseDetailsProps) {
    return (
        <aside className="course-details" aria-label="Selected course">
            <button type="button" onClick={onClear}>Clear selection</button>
            <h2>{course.code} — {course.title}</h2>
            <p>{course.description || 'No description available.'}</p>
            <h3>Prerequisites</h3>
            {course.pre_req
                ? <Prerequisites group={course.pre_req} />
                : <p>{course.pre_req_text || 'No course prerequisites in the prepared catalog.'}</p>}
        </aside>
    )
}
