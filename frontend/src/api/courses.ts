import type { CourseGraph } from '../types/course'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

export async function fetchCourseGraph(
    signal?: AbortSignal,
): Promise<CourseGraph> {
    const response = await fetch(`${API_BASE_URL}/api/catalog`, { // waits response from backend
        signal,
    })

    if (!response.ok){
        throw new Error(`Catalog request failed with status ${response.status}`)
    } // if response failed -> throw error

    return response.json() as Promise<CourseGraph> //else, return the content of response as CourseGraph type
}