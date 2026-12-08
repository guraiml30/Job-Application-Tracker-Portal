"""Skill dictionary (canonical name -> regex aliases). Keep in sync with apps/api/src/common/skills.ts."""
import re

SKILLS: dict[str, list[str]] = {
    "python": ["python"],
    "java": ["java"],
    "javascript": ["javascript", "js", "es6"],
    "typescript": ["typescript"],
    "c++": [r"c\+\+", "cpp"],
    "go": ["golang"],
    "sql": ["sql", "mysql", "postgres", "postgresql"],
    "nosql": ["nosql", "mongodb", "dynamodb", "cassandra"],
    "react": ["react", r"react\.js", "reactjs"],
    "next.js": [r"next\.js", "nextjs"],
    "node": ["node", r"node\.js", "nodejs"],
    "express": [r"express\.js", "expressjs"],
    "django": ["django"],
    "flask": ["flask"],
    "fastapi": ["fastapi"],
    "spring": ["spring", "spring boot"],
    "docker": ["docker"],
    "kubernetes": ["kubernetes", "k8s"],
    "aws": ["aws", "amazon web services"],
    "gcp": ["gcp", "google cloud"],
    "azure": ["azure"],
    "machine learning": ["ml", "machine learning"],
    "deep learning": ["deep learning", "pytorch", "tensorflow"],
    "data structures": ["data structures", "datastructures", "dsa"],
    "algorithms": ["algorithms"],
    "git": ["git", "github", "gitlab"],
    "rest": ["restful", "rest apis?"],
    "graphql": ["graphql"],
    "linux": ["linux", "unix"],
    "ci/cd": ["ci/cd", "ci", "jenkins", "github actions"],
    "redis": ["redis"],
    "kafka": ["kafka"],
    "tailwind": ["tailwind", "tailwindcss"],
    "html": ["html", "html5"],
    "css": ["css", "css3"],
    "testing": ["jest", "pytest", "unit testing", "playwright", "cypress"],
    "system design": ["system design", "distributed systems"],
}

PATTERNS = [
    (name, re.compile(r"(?<![\w+#])(?:" + "|".join(aliases) + r")(?![\w+#])", re.I))
    for name, aliases in SKILLS.items()
]


def extract(text: str) -> list[str]:
    if not text:
        return []
    return sorted(name for name, pat in PATTERNS if pat.search(text))
