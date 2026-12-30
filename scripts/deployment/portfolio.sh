#!/data/data/com.termux/files/usr/bin/bash
# ==============================================================================
# Portfolio Server Controller (~/portfolio.sh, symlinked at $PREFIX/bin/portfolio)
# Manages: PostgreSQL (:5432), Express API (:4000), Next.js (:3000),
#          Nginx (:8081), Cloudflare Tunnel
# ==============================================================================

set -o pipefail

export PREFIX="/data/data/com.termux/files/usr"
export PATH="$PREFIX/bin:$PATH"
export HOME="/data/data/com.termux/files/home"
export TMPDIR="$PREFIX/tmp"

APP_ROOT="$HOME/portfolio/app"
API_DIR="$APP_ROOT/apps/api"
WEB_DIR="$APP_ROOT/apps/web"
CONFIG_ENV="$HOME/portfolio/config/.env"
LOG_DIR="$HOME/portfolio/data/logs"
RUN_DIR="$HOME/.portfolio_run"

mkdir -p "$LOG_DIR" "$RUN_DIR"

PGDATA="$PREFIX/var/lib/postgresql"
PGLOG="$LOG_DIR/postgres.log"
API_LOG="$LOG_DIR/api.log"
API_PID_FILE="$RUN_DIR/api.pid"
WEB_LOG="$LOG_DIR/web.log"
WEB_PID_FILE="$RUN_DIR/web.pid"
NGINX_PID_FILE="$PREFIX/tmp/nginx.pid"
TUNNEL_LOG="$LOG_DIR/cloudflared.log"
TUNNEL_PID_FILE="$RUN_DIR/cloudflared.pid"
TUNNEL_URL_FILE="$RUN_DIR/tunnel_url.txt"

load_env() {
    if [ -f "$CONFIG_ENV" ]; then
        set -a
        # shellcheck disable=SC1090
        . "$CONFIG_ENV"
        set +a
    fi
}

is_port_listening() {
    local port="$1"
    (exec 3<>/dev/tcp/127.0.0.1/"$port") 2>/dev/null && { exec 3>&-; return 0; } || return 1
}

is_pid_alive() {
    local pid="$1"
    [ -n "$pid" ] && [ "$pid" != "?" ] || return 1
    if kill -0 "$pid" 2>/dev/null; then
        return 0
    fi
    local err
    err=$(kill -0 "$pid" 2>&1 || true)
    echo "$err" | grep -qi "Operation not permitted"
}

check_postgres_status() {
    if is_port_listening 5432; then
        if pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
            echo "HEALTHY"; return 0
        fi
        echo "PORT_CONFLICT"; return 1
    elif [ -f "$PGDATA/postmaster.pid" ]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

check_api_status() {
    if is_port_listening 4000; then
        local code
        code=$(curl -s -m 3 -o /dev/null -w "%{http_code}" http://127.0.0.1:4000/api/health 2>/dev/null || true)
        if [ "$code" = "200" ]; then
            echo "HEALTHY"; return 0
        fi
        echo "PORT_CONFLICT"; return 1
    elif [ -f "$API_PID_FILE" ]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

check_web_status() {
    if is_port_listening 3000; then
        local code
        code=$(curl -s -m 3 -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/ 2>/dev/null || true)
        if [ "$code" = "200" ] || [ "$code" = "307" ] || [ "$code" = "308" ]; then
            echo "HEALTHY"; return 0
        fi
        echo "PORT_CONFLICT"; return 1
    elif [ -f "$WEB_PID_FILE" ]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

check_nginx_status() {
    if is_port_listening 8081; then
        local hdrs
        hdrs=$(curl -s -m 3 -I http://127.0.0.1:8081/ 2>/dev/null || true)
        if echo "$hdrs" | grep -qi '^Server:[[:space:]]*nginx'; then
            echo "HEALTHY"; return 0
        fi
        echo "PORT_CONFLICT"; return 1
    elif [ -s "$NGINX_PID_FILE" ]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

get_tunnel_url() {
    if [ -f "$TUNNEL_URL_FILE" ]; then
        head -n 1 "$TUNNEL_URL_FILE" 2>/dev/null | tr -d '\r\n ' || true
    elif [ -f "$TUNNEL_LOG" ]; then
        grep -o 'https://[-a-zA-Z0-9]*\.trycloudflare\.com' "$TUNNEL_LOG" | tail -n 1 2>/dev/null | tr -d '\r\n ' || true
    fi
}

check_tunnel_status() {
    local pid=""
    [ -f "$TUNNEL_PID_FILE" ] && pid=$(cat "$TUNNEL_PID_FILE" 2>/dev/null || true)
    if [ -n "$pid" ] && is_pid_alive "$pid"; then
        echo "HEALTHY"; return 0
    elif [ -f "$TUNNEL_PID_FILE" ]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

start_postgres() {
    printf "1. Starting PostgreSQL (127.0.0.1:5432)... "
    local st
    st=$(check_postgres_status)
    case "$st" in
        HEALTHY) echo "ALREADY RUNNING"; return 0 ;;
        PORT_CONFLICT) echo "FAILED (port 5432 occupied)"; return 1 ;;
        STALE_PID) rm -f "$PGDATA/postmaster.pid" ;;
    esac
    pg_ctl -D "$PGDATA" -l "$PGLOG" start >/dev/null 2>&1 || true
    for _ in $(seq 1 15); do
        if [ "$(check_postgres_status)" = "HEALTHY" ]; then
            echo "READY"; return 0
        fi
        sleep 1
    done
    echo "FAILED (see $PGLOG)"; return 1
}

start_api() {
    printf "2. Starting Express API (127.0.0.1:4000)... "
    local st
    st=$(check_api_status)
    case "$st" in
        HEALTHY) echo "ALREADY RUNNING"; return 0 ;;
        PORT_CONFLICT) echo "FAILED (port 4000 occupied)"; return 1 ;;
        STALE_PID) rm -f "$API_PID_FILE" ;;
    esac
    if [ ! -f "$API_DIR/dist/server.js" ]; then
        echo "FAILED (missing $API_DIR/dist/server.js — deploy build first)"; return 1
    fi
    load_env
    export NODE_ENV=production PORT=4000 HOST=127.0.0.1
    cd "$API_DIR" || return 1
    nohup node dist/server.js > "$API_LOG" 2>&1 &
    echo $! > "$API_PID_FILE"
    for _ in $(seq 1 20); do
        if [ "$(check_api_status)" = "HEALTHY" ]; then
            echo "READY"; return 0
        fi
        sleep 1
    done
    echo "FAILED (see $API_LOG)"; return 1
}

start_web() {
    printf "3. Starting Next.js App (127.0.0.1:3000)... "
    local st
    st=$(check_web_status)
    case "$st" in
        HEALTHY) echo "ALREADY RUNNING"; return 0 ;;
        PORT_CONFLICT) echo "FAILED (port 3000 occupied)"; return 1 ;;
        STALE_PID) rm -f "$WEB_PID_FILE" ;;
    esac
    if [ ! -f "$WEB_DIR/server.js" ]; then
        echo "FAILED (missing $WEB_DIR/server.js — deploy build first)"; return 1
    fi
    load_env
    export NODE_ENV=production PORT=3000 HOSTNAME=127.0.0.1
    export INTERNAL_API_URL="${INTERNAL_API_URL:-http://127.0.0.1:4000}"
    cd "$WEB_DIR" || return 1
    nohup node server.js > "$WEB_LOG" 2>&1 &
    echo $! > "$WEB_PID_FILE"
    for _ in $(seq 1 25); do
        if [ "$(check_web_status)" = "HEALTHY" ]; then
            echo "READY"; return 0
        fi
        sleep 1
    done
    echo "FAILED (see $WEB_LOG)"; return 1
}

start_nginx() {
    printf "4. Starting Nginx Proxy (127.0.0.1:8081)... "
    local st
    st=$(check_nginx_status)
    case "$st" in
        HEALTHY) nginx -s reload >/dev/null 2>&1 || true; echo "ALREADY RUNNING"; return 0 ;;
        PORT_CONFLICT) echo "FAILED (port 8081 occupied)"; return 1 ;;
        STALE_PID) rm -f "$NGINX_PID_FILE" ;;
    esac
    nginx -t >/dev/null 2>&1 || { echo "FAILED (nginx -t error)"; nginx -t; return 1; }
    nginx >/dev/null 2>&1 || true
    for _ in $(seq 1 10); do
        if [ "$(check_nginx_status)" = "HEALTHY" ]; then
            echo "READY"; return 0
        fi
        sleep 1
    done
    echo "FAILED"; return 1
}

start_tunnel() {
    printf "5. Starting Cloudflare Tunnel... "
    local st
    st=$(check_tunnel_status)
    case "$st" in
        HEALTHY) echo "ALREADY RUNNING ($(get_tunnel_url))"; return 0 ;;
        STALE_PID) rm -f "$TUNNEL_PID_FILE" ;;
    esac
    load_env
    : > "$TUNNEL_LOG"
    if [ -n "${CLOUDFLARE_TUNNEL_TOKEN:-}" ]; then
        nohup cloudflared tunnel run --token "$CLOUDFLARE_TUNNEL_TOKEN" > "$TUNNEL_LOG" 2>&1 &
        echo $! > "$TUNNEL_PID_FILE"
        echo "READY (named tunnel)"
        return 0
    fi
    nohup cloudflared tunnel --url http://127.0.0.1:8081 > "$TUNNEL_LOG" 2>&1 &
    echo $! > "$TUNNEL_PID_FILE"
    local url=""
    for _ in $(seq 1 30); do
        url=$(grep -o 'https://[-a-zA-Z0-9]*\.trycloudflare\.com' "$TUNNEL_LOG" | tail -n 1 2>/dev/null | tr -d '\r\n ' || true)
        if [ -n "$url" ]; then
            echo "$url" > "$TUNNEL_URL_FILE"
            echo "READY ($url)"
            return 0
        fi
        sleep 1
    done
    echo "FAILED (see $TUNNEL_LOG)"; return 1
}

stop_pid_port() {
    local label="$1" pid_file="$2" port="$3"
    printf "Stopping %s... " "$label"
    local pid=""
    [ -f "$pid_file" ] && pid=$(cat "$pid_file" 2>/dev/null || true)
    if [ -z "$pid" ] && { [ -z "$port" ] || ! is_port_listening "$port"; }; then
        rm -f "$pid_file"
        echo "NOT RUNNING"
        return 0
    fi
    if [ -n "$pid" ]; then
        kill -15 "$pid" 2>/dev/null || true
    fi
    for _ in $(seq 1 12); do
        if [ -n "$port" ]; then
            ! is_port_listening "$port" && break
        else
            ! is_pid_alive "$pid" && break
        fi
        sleep 1
    done
    rm -f "$pid_file"
    echo "STOPPED"
}

stop_tunnel() {
    stop_pid_port "Cloudflare Tunnel" "$TUNNEL_PID_FILE" ""
    rm -f "$TUNNEL_URL_FILE"
}

stop_nginx() {
    printf "Stopping Nginx Proxy... "
    if [ "$(check_nginx_status)" = "STOPPED" ]; then
        rm -f "$NGINX_PID_FILE"
        echo "NOT RUNNING"; return 0
    fi
    nginx -s quit >/dev/null 2>&1 || true
    for _ in $(seq 1 10); do
        ! is_port_listening 8081 && break
        sleep 1
    done
    rm -f "$NGINX_PID_FILE"
    echo "STOPPED"
}

stop_postgres() {
    printf "Stopping PostgreSQL... "
    if ! is_port_listening 5432 && [ ! -f "$PGDATA/postmaster.pid" ]; then
        echo "NOT RUNNING"; return 0
    fi
    pg_ctl -D "$PGDATA" stop -m fast >/dev/null 2>&1 || true
    for _ in $(seq 1 10); do
        ! is_port_listening 5432 && break
        sleep 1
    done
    echo "STOPPED"
}

start_all() {
    termux-wake-lock 2>/dev/null || true
    start_postgres && start_api && start_web && start_nginx && start_tunnel
}

stop_all() {
    stop_tunnel
    stop_nginx
    stop_pid_port "Next.js App" "$WEB_PID_FILE" "3000"
    stop_pid_port "Express API" "$API_PID_FILE" "4000"
    stop_postgres
    termux-wake-unlock 2>/dev/null || true
}

show_status() {
    echo "PostgreSQL (5432):       $(check_postgres_status)"
    echo "Express API (4000):      $(check_api_status)"
    echo "Next.js App (3000):      $(check_web_status)"
    echo "Nginx Proxy (8081):      $(check_nginx_status)"
    echo "Cloudflare Tunnel:       $(check_tunnel_status) $(get_tunnel_url)"
}

show_menu() {
    echo ""
    echo "================================"
    echo "       PORTFOLIO SERVER"
    echo "================================"
    echo ""
    echo "1. Start all services"
    echo "2. Stop all services"
    echo ""
    printf "Select an option: "
    local choice=""
    if read -r choice; then
        case "$choice" in
            1) echo ""; start_all ;;
            2) echo ""; stop_all ;;
            "") ;;
            *) echo "Invalid option. Run 'portfolio menu' or 'portfolio status' anytime." ;;
        esac
    fi
}

case "${1:-menu}" in
    start) start_all ;;
    stop) stop_all ;;
    restart) stop_all; sleep 1; start_all ;;
    status) show_status ;;
    menu|prompt|auto-prompt) show_menu ;;
    *)
        echo "Usage: portfolio {start|stop|restart|status|menu}"
        exit 1
        ;;
esac
