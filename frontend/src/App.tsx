import { useState, useEffect } from 'react'

import { fetchCourseGraph } from './api/courses'
import type { CourseGraph as CourseGraphData } from './types/course'
import SubjectRoadmap from './components/SubjectRoadmap'

import './App.css'

function App() {
  const [catalog, setCatalog] = useState<CourseGraphData | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  
  useEffect(() => {
    const controller = new AbortController()

    async function loadCatalog() {
      try {
        const courseGraph = await fetchCourseGraph(controller.signal)
        setCatalog(courseGraph)
      } catch (error: unknown) {
        if (
          error instanceof DOMException &&
          error.name === 'AbortError'
        ) {
          return
        }

        console.error('Could not load course catalog:', error)

        setErrorMessage(
          'Could not load the course catalog. Make sure the backend is running and the prepared catalog is available.',
        )
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      }
    }

    void loadCatalog()

    return () => {
      controller.abort()
    }
  }, [])

  if (isLoading){
    return (
      <main>
        <p role="status" aria-live="polite">
          Loading course catalog...
        </p>
      </main>
    )
  }

  if (errorMessage){
    return (
      <main>
        <h1>Brandeis Course Path</h1>

        <p role="alert">
          {errorMessage}
        </p>
      </main>
    )
  }

  return (
    <main>
      <h1>Brandeis Course Path</h1>

      {catalog && (
        <SubjectRoadmap catalog={catalog} />
      )}
    </main>
  )
}

export default App
