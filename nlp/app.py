"""Keyword extraction + resume match microservice (optional; the API falls back to its own extractor)."""
from collections import Counter
import re

from fastapi import FastAPI
from pydantic import BaseModel, Field

from skills import extract

app = FastAPI(title="Job Tracker NLP", version="1.0.0")

STOP = set(
    """a an and are as at be by for from has have in is it of on or our the to we will with you your this that
    who what which their they us job role team work experience years year strong ability skills knowledge
    including etc using use good excellent preferred required requirements responsibilities plus""".split()
)


class JD(BaseModel):
    text: str = Field(default="", max_length=50_000)


class MatchIn(BaseModel):
    jd: str = Field(default="", max_length=50_000)
    resume: str = Field(default="", max_length=50_000)


def top_terms(text: str, n: int = 15) -> list[str]:
    words = [w for w in re.findall(r"[a-z][a-z+#.]{2,}", text.lower()) if w not in STOP]
    return [w for w, _ in Counter(words).most_common(n)]


@app.get("/health")
def health():
    return {"ok": True, "service": "nlp"}


@app.post("/keywords")
def keywords(jd: JD):
    return {"skills": extract(jd.text), "terms": top_terms(jd.text)}


@app.post("/match")
def match(body: MatchIn):
    need = extract(body.jd)
    have = set(extract(body.resume))
    matched = [s for s in need if s in have]
    missing = [s for s in need if s not in have]
    score = round(100 * len(matched) / len(need)) if need else 0
    return {"score": score, "matched": matched, "missing": missing}
