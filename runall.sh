#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  Job Application Tracker — one-command deploy for every service.
#
#    ./runall.sh            build + start everything in Docker, wait until healthy
#    ./runall.sh dev        infra in Docker, api/worker/web/nlp run locally (hot reload)
#    ./runall.sh test       run API unit tests + NLP tests
#    ./runall.sh status     health of every service
#    ./runall.sh logs [svc] follow logs (all, or one of: api worker web nlp db redis)
#    ./runall.sh restart    rebuild + restart
#    ./runall.sh down       stop (data kept)
#    ./runall.sh reset      stop and DELETE all data volumes
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(pwd)"

c_ok=$'\033[32m'; c_warn=$'\033[33m'; c_err=$'\033[31m'; c_dim=$'\033[2m'; c_b=$'\033[1m'; c_0=$'\033[0m'
info() { echo "${c_b}▶${c_0} $*"; }
ok()   { echo "  ${c_ok}✔${c_0} $*"; }
warn() { echo "  ${c_warn}!${c_0} $*"; }
die()  { echo "${c_err}✖ $*${c_0}" >&2; exit 1; }

# ── preflight ────────────────────────────────────────────────────────────────
compose_cmd() {
  if docker compose version >/dev/null 2>&1; then echo "docker compose"
  elif command -v docker-compose >/dev/null 2>&1; then echo "docker-compose"
  else return 1; fi
}

need_docker() {
  command -v docker >/dev/null 2>&1 || die "Docker is not installed. Get it from https://docs.docker.com/get-docker/"
  docker info >/dev/null 2>&1 || die "Docker is installed but not running. Start Docker Desktop / the docker daemon."
  DC="$(compose_cmd)" || die "Docker Compose v2 not found (docker compose)."
  COMPOSE="$DC -f infra/docker-compose.yml --env-file .env -p jobtracker"
}

ensure_env() {
  if [[ ! -f .env ]]; then
    cp .env.example .env
    local secret
    secret="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
    sed -i.bak "s/^JWT_SECRET=.*/JWT_SECRET=${secret}/" .env && rm -f .env.bak
    ok "created .env with a random JWT_SECRET"
  fi
  set -a; # shellcheck disable=SC1091
  source .env; set +a
}

check_ports() {
  local busy=()
  for p in 3000 3001 5432 6379 8000; do
    if (exec 3<>"/dev/tcp/127.0.0.1/$p") 2>/dev/null; then
      exec 3>&- 3<&-
      # fine if it's our own container already holding it
      $COMPOSE ps --format '{{.Ports}}' 2>/dev/null | grep -q ":$p->" || busy+=("$p")
    fi
  done
  ((${#busy[@]} == 0)) || warn "ports already in use by something else: ${busy[*]} (stop those apps if startup fails)"
}

http_ok() {
  if command -v curl >/dev/null 2>&1; then curl -fsS -o /dev/null --max-time 3 "$1"
  else wget -q -O /dev/null -T 3 "$1"; fi
}

wait_for() { # name url timeout_seconds
  local name=$1 url=$2 t=${3:-180} i=0
  printf "  %-8s " "$name"
  until http_ok "$url" 2>/dev/null; do
    ((i += 2)); ((i > t)) && { echo "${c_err}timeout${c_0}  (./runall.sh logs ${name})"; return 1; }
    printf "."; sleep 2
  done
  echo " ${c_ok}up${c_0}  ${c_dim}${url}${c_0}"
}

wait_container_healthy() { # service timeout
  local svc=$1 t=${2:-120} i=0 state
  printf "  %-8s " "$svc"
  while :; do
    state="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$($COMPOSE ps -q "$svc")" 2>/dev/null || echo starting)"
    [[ $state == healthy || $state == running ]] && break
    ((i += 2)); ((i > t)) && { echo "${c_err}${state}${c_0}"; return 1; }
    printf "."; sleep 2
  done
  echo " ${c_ok}${state}${c_0}"
}

summary() {
  cat <<EOF

${c_ok}${c_b}All pipelines are up.${c_0}
  Web app        http://localhost:3000        (demo: demo@jobtracker.dev / demo1234)
  API            http://localhost:3001/health
  NLP service    http://localhost:8000/docs
  Postgres       localhost:5432  db=${POSTGRES_DB:-jobtracker}
  Redis          localhost:6379  (BullMQ reminder queue → worker)

  ${c_dim}./runall.sh logs | status | down | reset${c_0}
EOF
}

# ── commands ─────────────────────────────────────────────────────────────────
cmd_up() {
  need_docker; ensure_env; check_ports
  info "Building images (first run takes a few minutes)…"
  $COMPOSE build
  info "Starting infrastructure: postgres, redis"
  $COMPOSE up -d db redis
  for s in db redis; do wait_container_healthy "$s" 120 || die "$s failed to start"; done
  info "Starting services: nlp → api (schema sync + seed) → worker → web"
  $COMPOSE up -d nlp api worker web
  wait_for nlp    "http://localhost:8000/health" 120 || die "NLP service failed"
  wait_for api    "http://localhost:3001/health" 240 || { $COMPOSE logs --tail 40 api; die "API failed"; }
  wait_container_healthy worker 60               || { $COMPOSE logs --tail 40 worker; die "worker failed"; }
  wait_for web    "http://localhost:3000/login"  240 || { $COMPOSE logs --tail 40 web; die "Web failed"; }
  summary
}

cmd_status() {
  need_docker; ensure_env
  $COMPOSE ps
  echo
  for pair in "nlp http://localhost:8000/health" "api http://localhost:3001/health" "web http://localhost:3000/login"; do
    set -- $pair
    if http_ok "$2" 2>/dev/null; then ok "$1  $2"; else warn "$1  $2 (not responding)"; fi
  done
}

cmd_dev() {
  need_docker; ensure_env
  command -v node >/dev/null || die "Node.js 20+ is required for dev mode"
  command -v python3 >/dev/null || die "Python 3.10+ is required for dev mode"
  mkdir -p .logs
  info "Starting infrastructure in Docker"
  $COMPOSE up -d db redis
  for s in db redis; do wait_container_healthy "$s" 120; done

  export DATABASE_URL="postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@localhost:5432/${POSTGRES_DB}"
  export REDIS_HOST=localhost REDIS_PORT=6379 NLP_URL=http://localhost:8000
  export STORAGE_DRIVER="${STORAGE_DRIVER:-local}" UPLOAD_DIR="$ROOT/.logs/uploads"
  export REMINDER_DIR="$ROOT/.logs/reminders" API_URL=http://localhost:3001

  PIDS=()
  cleanup() { echo; info "Stopping local services"; kill "${PIDS[@]}" 2>/dev/null || true; wait 2>/dev/null || true; }
  trap cleanup EXIT INT TERM

  info "NLP (FastAPI)"
  ( cd apps/nlp && { [[ -d .venv ]] || python3 -m venv .venv; } && . .venv/bin/activate \
      && pip install -q -r requirements.txt && exec uvicorn app:app --reload --port 8000 ) > .logs/nlp.log 2>&1 &
  PIDS+=($!)

  info "API (NestJS) — installing deps, syncing schema, seeding"
  ( cd apps/api && npm install --silent && npx prisma generate >/dev/null && npx prisma db push --skip-generate && npm run -s seed ) \
    || die "API setup failed"
  ( cd apps/api && exec npm run start:dev ) > .logs/api.log 2>&1 &  PIDS+=($!)
  ( cd apps/api && exec npm run worker:dev ) > .logs/worker.log 2>&1 & PIDS+=($!)

  info "Web (Next.js)"
  ( cd apps/web && npm install --silent && exec npm run dev ) > .logs/web.log 2>&1 & PIDS+=($!)

  wait_for nlp "http://localhost:8000/health" 180 || warn "NLP not up — API falls back to local extractor (see .logs/nlp.log)"
  wait_for api "http://localhost:3001/health" 240 || die "API failed — see .logs/api.log"
  wait_for web "http://localhost:3000/login"  300 || die "Web failed — see .logs/web.log"
  summary
  echo "  Logs: .logs/{api,worker,web,nlp}.log — press Ctrl+C to stop."
  wait
}

cmd_test() {
  info "API unit tests (Jest)"
  ( cd apps/api && { [[ -d node_modules ]] || npm install --silent; } && npx jest )
  info "NLP tests (pytest)"
  ( cd apps/nlp && python3 -m pytest -q )
  ok "all tests passed"
}

case "${1:-up}" in
  up|start|deploy) cmd_up ;;
  dev)             cmd_dev ;;
  status|ps)       cmd_status ;;
  logs)            need_docker; ensure_env; $COMPOSE logs -f --tail 100 ${2:-} ;;
  restart)         need_docker; ensure_env; $COMPOSE down; cmd_up ;;
  down|stop)       need_docker; ensure_env; $COMPOSE down; ok "stopped (data kept)" ;;
  reset)           need_docker; ensure_env
                   read -r -p "Delete ALL data (database, files, queue)? [y/N] " a
                   [[ $a =~ ^[Yy]$ ]] && $COMPOSE down -v --remove-orphans && ok "all data removed" ;;
  test)            cmd_test ;;
  -h|--help|help)  sed -n '3,12p' "$0" | sed 's/^# \{0,1\}//' ;;
  *)               die "unknown command '$1' (try: ./runall.sh help)" ;;
esac
