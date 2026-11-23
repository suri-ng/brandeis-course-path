interface CourseNodeProps {
    code: string
    title?: string 
}

function abbreviateTitle(
    title: string,
    maximumLength = 45,
): string {
    if (title.length <= maximumLength){
        return title
    }

    return `${title.slice(0,maximumLength - 1).trimEnd()}...`
}

function CourseNode({
    code,
    title,
}: CourseNodeProps) { 
    return (
        <article className="course-card">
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
        </article>
    )
}

export default CourseNode