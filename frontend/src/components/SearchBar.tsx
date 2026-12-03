import { useState } from 'react'
import type { Course } from '../types/course'

interface SearchBarProps {
    courses: Course[]
    selectedCode: string | null
    onSelect: (code: string) => void
}

export default function SearchBar({ courses, selectedCode, onSelect }: SearchBarProps) {
    const [query, setQuery] = useState('')
    const term = query.trim().toLowerCase()
    const compactTerm = term.replace(/\s+/g, '')
    const results = term
        ? courses.filter((course) =>
            course.code.toLowerCase().replace(/\s+/g, '').includes(compactTerm) ||
            course.title.toLowerCase().includes(term),
        )
        : []

    return (
        <section className="course-search" aria-label="Course search">
            <label htmlFor="course-search">Search by course code or title</label>
            <input
                id="course-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="COSI 136a or speech recognition"
            />
            {term && (
                <p role="status">
                    {results.length ? `${results.length} matching courses` : 'No matching courses.'}
                </p>
            )}
            {results.length > 0 && (
                <ul className="course-search__results" aria-label="Search results">
                    {results.map((course) => (
                        <li key={course.code}>
                            <button
                                type="button"
                                aria-pressed={selectedCode === course.code}
                                onClick={() => onSelect(course.code)}
                            >
                                <strong>{course.code}</strong> {course.title}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
