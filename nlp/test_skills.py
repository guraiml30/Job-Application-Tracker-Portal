from skills import extract


def test_aliases_and_boundaries():
    s = extract("React.js, Node.js, PostgreSQL, k8s and JavaScript. C++ is a plus.")
    assert {"react", "node", "sql", "kubernetes", "javascript", "c++"} <= set(s)
    assert "java" not in s


def test_no_false_positives():
    assert extract("Take the rest of the day and express yourself") == []


def test_api_match():
    try:
        from fastapi.testclient import TestClient
    except ImportError:  # fastapi not installed locally
        return
    from app import app

    c = TestClient(app)
    r = c.post("/match", json={"jd": "Python, SQL, Docker, AWS", "resume": "Python and SQL dev, Docker"})
    assert r.json() == {"score": 75, "matched": ["docker", "python", "sql"], "missing": ["aws"]}
