interface CourseNodeProps {
    code: string
    title?: string
    onSelect?: () => void
    isSelected?: boolean
}

function abbreviateTitle(
    title: string,
    maximumLength = 45,
): string {
    if (title.length <= maximumLength){
        return title
    }

    return `${title.slice(0, maximumLength - 1).trimEnd()}…`
}

function CourseNode({
    code,
    title,
    onSelect,
    isSelected = false,
}: CourseNodeProps) {
    if (!onSelect) {
        return (
            <article className="course-card course-card--external" aria-label={`External prerequisite ${code}`}>
                <strong className="course-card__code">{code}</strong>
            </article>
        )
    }

    return (
        <button
            type="button"
            className="course-card nodrag"
            aria-label={title ? `${code} — ${title}` : code}
            aria-pressed={isSelected}
            onClick={onSelect}
        >
            <strong className="course-card__code">
                {code}
            </strong>

            {title && (
                <span
                    className="course-card__title"
                    title={title}
                >
                    {abbreviateTitle(title)}
                </span>
            )}
        </button>
    )
}

export default CourseNode
