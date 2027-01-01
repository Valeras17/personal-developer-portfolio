#!/data/data/com.termux/files/usr/bin/bash
# ==============================================================================
# Portfolio Server Controller (~/portfolio.sh, symlinked at $PREFIX/bin/portfolio)
# Manages: PostgreSQL (:5432), Express API (:4000), Next.js (:3000),
#          Nginx (:8081), Cloudflare Tunnel
# ==============================================================================

set -uo pipefail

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
LOCK_FILE="$RUN_DIR/controller.lock"

mkdir -p "$LOG_DIR" "$RUN_DIR"

PGDATA="$PREFIX/var/lib/postgresql"
PGLOG="$LOG_DIR/postgres.log"
API_LOG="$LOG_DIR/api.log"
API_PID_FILE="$RUN_DIR/api.pid"
API_PROC_PATTERN='(^|[[:space:]/])node([[:space:]]|$)|dist/server\.js'
WEB_LOG="$LOG_DIR/web.log"
WEB_PID_FILE="$RUN_DIR/web.pid"
WEB_PROC_PATTERN='next-server|(^|[[:space:]/])node([[:space:]]|$)|server\.js'
NGINX_PID_FILE="$PREFIX/tmp/nginx.pid"
TUNNEL_LOG="$LOG_DIR/cloudflared.log"
TUNNEL_PID_FILE="$RUN_DIR/cloudflared.pid"
TUNNEL_PROC_PATTERN='cloudflared'
TUNNEL_URL_FILE="$RUN_DIR/tunnel_url.txt"

# Load full .env ONLY inside isolated subshells that require backend secrets.
load_env() {
    if [[ -f "$CONFIG_ENV" ]]; then
        set -a
        # shellcheck disable=SC1090
        . "$CONFIG_ENV"
        set +a
    fi
}

# Read a single variable from .env in a short-lived subshell so unrelated
# secrets never enter the controller shell or non-API service environments.
read_env_var() {
    local key="$1"
    (
        unset "$key" 2>/dev/null || true
        if [[ -f "$CONFIG_ENV" ]]; then
            # shellcheck disable=SC1090
            . "$CONFIG_ENV"
        fi
        printf '%s' "${!key:-}"
    )
}

unset_sensitive_env() {
    unset DATABASE_URL SESSION_SECRET CSRF_SECRET TOTP_ENCRYPTION_KEY MONGODB_URI CLOUDFLARE_TUNNEL_TOKEN TUNNEL_TOKEN
}

close_controller_lock_fd() {
    exec 9>&- 2>/dev/null || true
}

run_locked() {
    local action="$1"
    shift
    if command -v flock >/dev/null 2>&1; then
        exec 9>"$LOCK_FILE"
        if ! flock -n 9; then
            echo "ERROR: Another portfolio controller operation is already in progress." >&2
            exec 9>&-
            return 1
        fi
        local rc=0
        "$action" "$@" || rc=$?
        flock -u 9 2>/dev/null || true
        exec 9>&-
        return "$rc"
    fi

    local lock_dir="$RUN_DIR/controller.lock.d"
    if ! mkdir "$lock_dir" 2>/dev/null; then
        echo "ERROR: Another portfolio controller operation is already in progress." >&2
        return 1
    fi
    local rc=0
    "$action" "$@" || rc=$?
    rmdir "$lock_dir" 2>/dev/null || true
    return "$rc"
}

is_port_listening() {
    local port="$1"
    (exec 3<>/dev/tcp/127.0.0.1/"$port") 2>/dev/null && { exec 3>&-; return 0; } || return 1
}

is_pid_alive() {
    local pid="$1"
    [[ -n "$pid" && "$pid" =~ ^[0-9]+$ ]] || return 1
    if kill -0 "$pid" 2>/dev/null; then
        return 0
    fi
    local err
    err=$(kill -0 "$pid" 2>&1 || true)
    printf '%s\n' "$err" | grep -qi "Operation not permitted"
}

read_pid_file() {
    local pid_file="$1"
    if [[ -f "$pid_file" ]]; then
        head -n 1 "$pid_file" 2>/dev/null | tr -cd '0-9' || true
    fi
}

is_expected_pid() {
    local pid="$1"
    local pattern="$2"
    is_pid_alive "$pid" || return 1
    local proc_info
    proc_info=$(ps -p "$pid" -o comm=,args= 2>/dev/null || true)
    [[ -n "$proc_info" ]] && printf '%s\n' "$proc_info" | grep -Eq "$pattern"
}

cleanup_failed_spawn() {
    local pid="$1"
    local pid_file="$2"
    local pattern="$3"
    if is_expected_pid "$pid" "$pattern"; then
        kill -15 "$pid" 2>/dev/null || true
        for _ in $(seq 1 5); do
            ! is_pid_alive "$pid" && break
            sleep 1
        done
        if is_expected_pid "$pid" "$pattern"; then
            kill -9 "$pid" 2>/dev/null || true
        fi
    fi
    rm -f "$pid_file"
}

check_postgres_status() {
    if is_port_listening 5432; then
        if pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
            echo "HEALTHY"; return 0
        fi
        echo "PORT_CONFLICT"; return 1
    elif [[ -f "$PGDATA/postmaster.pid" ]]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

check_api_status() {
    if is_port_listening 4000; then
        local code
        code=$(curl -s -m 3 -o /dev/null -w "%{http_code}" http://127.0.0.1:4000/api/health 2>/dev/null || true)
        if [[ "$code" = "200" ]]; then
            echo "HEALTHY"; return 0
        fi
        echo "PORT_CONFLICT"; return 1
    elif [[ -f "$API_PID_FILE" ]]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

check_web_status() {
    if is_port_listening 3000; then
        local code
        code=$(curl -s -m 3 -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/ 2>/dev/null || true)
        if [[ "$code" = "200" || "$code" = "307" || "$code" = "308" ]]; then
            echo "HEALTHY"; return 0
        fi
        echo "PORT_CONFLICT"; return 1
    elif [[ -f "$WEB_PID_FILE" ]]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

check_nginx_status() {
    if is_port_listening 8081; then
        local hdrs
        hdrs=$(curl -s -m 3 -I http://127.0.0.1:8081/api/health 2>/dev/null || true)
        if printf '%s\n' "$hdrs" | grep -qi '^Server:[[:space:]]*nginx'; then
            echo "HEALTHY"; return 0
        fi
        echo "PORT_CONFLICT"; return 1
    elif [[ -s "$NGINX_PID_FILE" ]]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

check_tunnel_status() {
    local pid
    pid=$(read_pid_file "$TUNNEL_PID_FILE")
    if [[ -n "$pid" ]] && is_expected_pid "$pid" "$TUNNEL_PROC_PATTERN"; then
        echo "HEALTHY"; return 0
    elif [[ -f "$TUNNEL_PID_FILE" ]]; then
        echo "STALE_PID"; return 2
    fi
    echo "STOPPED"; return 3
}

get_tunnel_url() {
    if [[ "$(check_tunnel_status)" != "HEALTHY" ]]; then
        return 0
    fi
    if [[ -f "$TUNNEL_URL_FILE" ]]; then
        head -n 1 "$TUNNEL_URL_FILE" 2>/dev/null | tr -d '\r\n ' || true
    elif [[ -f "$TUNNEL_LOG" ]]; then
        grep -o 'https://[-a-zA-Z0-9]*\.trycloudflare\.com' "$TUNNEL_LOG" | tail -n 1 2>/dev/null | tr -d '\r\n ' || true
    fi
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
    (
        close_controller_lock_fd
        pg_ctl -D "$PGDATA" -l "$PGLOG" start </dev/null >/dev/null 2>&1
    ) || true
    for _ in $(seq 1 15); do
        if [[ "$(check_postgres_status)" = "HEALTHY" ]]; then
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
    if [[ "$(check_postgres_status)" != "HEALTHY" ]]; then
        echo "FAILED (PostgreSQL dependency not healthy)"; return 1
    fi
    if [[ ! -f "$API_DIR/dist/server.js" ]]; then
        echo "FAILED (missing $API_DIR/dist/server.js — deploy build first)"; return 1
    fi
    if ! (
        close_controller_lock_fd
        load_env
        unset CLOUDFLARE_TUNNEL_TOKEN TUNNEL_TOKEN
        export NODE_ENV=production API_HOST=127.0.0.1 API_PORT=4000 HOST=127.0.0.1 PORT=4000
        export PUBLIC_SITE_URL_FILE="$TUNNEL_URL_FILE"
        cd "$API_DIR" || exit 1
        nohup node dist/server.js </dev/null >"$API_LOG" 2>&1 &
        echo $! >"$API_PID_FILE"
    ); then
        rm -f "$API_PID_FILE"
        echo "FAILED (unable to launch Express API — see $API_LOG)"; return 1
    fi

    local pid
    pid=$(read_pid_file "$API_PID_FILE")
    for _ in $(seq 1 20); do
        if [[ "$(check_api_status)" = "HEALTHY" ]]; then
            echo "READY"; return 0
        fi
        if [[ -z "$pid" ]] || ! is_pid_alive "$pid"; then
            rm -f "$API_PID_FILE"
            echo "FAILED (process exited early — see $API_LOG)"; return 1
        fi
        sleep 1
    done
    cleanup_failed_spawn "$pid" "$API_PID_FILE" "$API_PROC_PATTERN"
    echo "FAILED (readiness timeout — see $API_LOG)"; return 1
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
    if [[ "$(check_api_status)" != "HEALTHY" ]]; then
        echo "FAILED (Express API dependency not healthy)"; return 1
    fi
    if [[ ! -f "$WEB_DIR/server.js" ]]; then
        echo "FAILED (missing $WEB_DIR/server.js — deploy build first)"; return 1
    fi

    local internal_api_url public_site_url
    internal_api_url=$(read_env_var "INTERNAL_API_URL")
    public_site_url=$(read_env_var "PUBLIC_SITE_URL")

    if ! (
        close_controller_lock_fd
        unset_sensitive_env
        export NODE_ENV=production PORT=3000 HOSTNAME=127.0.0.1
        export INTERNAL_API_URL="${internal_api_url:-http://127.0.0.1:4000}"
        export PUBLIC_SITE_URL_FILE="$TUNNEL_URL_FILE"
        if [[ -n "$public_site_url" ]]; then
            export PUBLIC_SITE_URL="$public_site_url"
        fi
        cd "$WEB_DIR" || exit 1
        nohup node server.js </dev/null >"$WEB_LOG" 2>&1 &
        echo $! >"$WEB_PID_FILE"
    ); then
        rm -f "$WEB_PID_FILE"
        echo "FAILED (unable to launch Next.js App — see $WEB_LOG)"; return 1
    fi

    local pid
    pid=$(read_pid_file "$WEB_PID_FILE")
    for _ in $(seq 1 25); do
        if [[ "$(check_web_status)" = "HEALTHY" ]]; then
            echo "READY"; return 0
        fi
        if [[ -z "$pid" ]] || ! is_pid_alive "$pid"; then
            rm -f "$WEB_PID_FILE"
            echo "FAILED (process exited early — see $WEB_LOG)"; return 1
        fi
        sleep 1
    done
    cleanup_failed_spawn "$pid" "$WEB_PID_FILE" "$WEB_PROC_PATTERN"
    echo "FAILED (readiness timeout — see $WEB_LOG)"; return 1
}

start_nginx() {
    printf "4. Starting Nginx Proxy (127.0.0.1:8081)... "
    local st
    st=$(check_nginx_status)
    case "$st" in
        HEALTHY) echo "ALREADY RUNNING"; return 0 ;;
        PORT_CONFLICT) echo "FAILED (port 8081 occupied)"; return 1 ;;
        STALE_PID) rm -f "$NGINX_PID_FILE" ;;
    esac
    if [[ "$(check_api_status)" != "HEALTHY" || "$(check_web_status)" != "HEALTHY" ]]; then
        echo "FAILED (upstream API/Web dependencies not healthy)"; return 1
    fi
    if ! nginx -t >/dev/null 2>&1; then
        echo "FAILED (nginx -t error)"
        nginx -t
        return 1
    fi
    (
        close_controller_lock_fd
        unset_sensitive_env
        nginx </dev/null >/dev/null 2>&1
    ) || true
    for _ in $(seq 1 10); do
        if [[ "$(check_nginx_status)" = "HEALTHY" ]]; then
            local api_code web_code
            api_code=$(curl -s -m 3 -o /dev/null -w "%{http_code}" http://127.0.0.1:8081/api/health 2>/dev/null || true)
            web_code=$(curl -s -m 3 -o /dev/null -w "%{http_code}" http://127.0.0.1:8081/ 2>/dev/null || true)
            if [[ "$api_code" = "200" && ( "$web_code" = "200" || "$web_code" = "307" || "$web_code" = "308" ) ]]; then
                echo "READY"; return 0
            fi
        fi
        sleep 1
    done
    echo "FAILED (proxy readiness check failed)"; return 1
}

start_tunnel() {
    printf "5. Starting Cloudflare Tunnel... "
    local st
    st=$(check_tunnel_status)
    case "$st" in
        HEALTHY)
            local existing_url
            existing_url=$(get_tunnel_url)
            if [[ -n "$existing_url" ]]; then
                echo "ALREADY RUNNING ($existing_url)"
            else
                echo "ALREADY RUNNING"
            fi
            return 0
            ;;
        STALE_PID) rm -f "$TUNNEL_PID_FILE" "$TUNNEL_URL_FILE" ;;
    esac
    if [[ "$(check_nginx_status)" != "HEALTHY" ]]; then
        echo "FAILED (Nginx Proxy dependency not healthy)"; return 1
    fi

    rm -f "$TUNNEL_URL_FILE"
    : > "$TUNNEL_LOG"

    local has_named_token=0
    if [[ -n "$(read_env_var "CLOUDFLARE_TUNNEL_TOKEN")" ]]; then
        has_named_token=1
    fi

    if ! (
        close_controller_lock_fd
        tunnel_token=$(read_env_var "CLOUDFLARE_TUNNEL_TOKEN")
        unset_sensitive_env
        if [[ -n "$tunnel_token" ]]; then
            export TUNNEL_TOKEN="$tunnel_token"
            nohup cloudflared tunnel run </dev/null >"$TUNNEL_LOG" 2>&1 &
        else
            nohup cloudflared tunnel --url http://127.0.0.1:8081 </dev/null >"$TUNNEL_LOG" 2>&1 &
        fi
        echo $! >"$TUNNEL_PID_FILE"
    ); then
        rm -f "$TUNNEL_PID_FILE"
        echo "FAILED (unable to launch cloudflared — see $TUNNEL_LOG)"; return 1
    fi

    local pid
    pid=$(read_pid_file "$TUNNEL_PID_FILE")

    if [[ "$has_named_token" -eq 1 ]]; then
        sleep 2
        if is_expected_pid "$pid" "$TUNNEL_PROC_PATTERN"; then
            echo "READY (named tunnel)"
            return 0
        fi
        rm -f "$TUNNEL_PID_FILE"
        echo "FAILED (named tunnel exited early — see $TUNNEL_LOG)"; return 1
    fi

    local url=""
    for _ in $(seq 1 30); do
        if [[ -z "$pid" ]] || ! is_pid_alive "$pid"; then
            rm -f "$TUNNEL_PID_FILE" "$TUNNEL_URL_FILE"
            echo "FAILED (process exited early — see $TUNNEL_LOG)"; return 1
        fi
        url=$(grep -o 'https://[-a-zA-Z0-9]*\.trycloudflare\.com' "$TUNNEL_LOG" | tail -n 1 2>/dev/null | tr -d '\r\n ' || true)
        if [[ -n "$url" ]]; then
            printf '%s\n' "$url" > "$TUNNEL_URL_FILE"
            echo "READY ($url)"
            return 0
        fi
        sleep 1
    done
    cleanup_failed_spawn "$pid" "$TUNNEL_PID_FILE" "$TUNNEL_PROC_PATTERN"
    rm -f "$TUNNEL_URL_FILE"
    echo "FAILED (tunnel URL timeout — see $TUNNEL_LOG)"; return 1
}

stop_pid_port() {
    local label="$1" pid_file="$2" port="$3" pattern="$4"
    printf "Stopping %s... " "$label"
    local pid
    pid=$(read_pid_file "$pid_file")

    if [[ -z "$pid" ]]; then
        rm -f "$pid_file"
        if [[ -z "$port" ]] || ! is_port_listening "$port"; then
            echo "NOT RUNNING"
            return 0
        fi
        echo "SKIPPED (port $port occupied by unmanaged process)"
        return 1
    fi

    if ! is_pid_alive "$pid"; then
        rm -f "$pid_file"
        if [[ -n "$port" ]] && is_port_listening "$port"; then
            echo "SKIPPED (stale PID $pid; port $port occupied by unmanaged process)"
            return 1
        fi
        echo "NOT RUNNING (cleaned stale PID)"
        return 0
    fi

    if ! is_expected_pid "$pid" "$pattern"; then
        rm -f "$pid_file"
        if [[ -n "$port" ]] && is_port_listening "$port"; then
            echo "SKIPPED (PID $pid belongs to unrelated process; port $port still occupied)"
            return 1
        fi
        echo "NOT RUNNING (cleaned mismatched PID)"
        return 0
    fi

    kill -15 "$pid" 2>/dev/null || true
    for _ in $(seq 1 12); do
        if ! is_pid_alive "$pid" && { [[ -z "$port" ]] || ! is_port_listening "$port"; }; then
            rm -f "$pid_file"
            echo "STOPPED"
            return 0
        fi
        sleep 1
    done

    if is_expected_pid "$pid" "$pattern"; then
        kill -9 "$pid" 2>/dev/null || true
        for _ in $(seq 1 3); do
            if ! is_pid_alive "$pid" && { [[ -z "$port" ]] || ! is_port_listening "$port"; }; then
                rm -f "$pid_file"
                echo "STOPPED (forced after SIGTERM timeout)"
                return 0
            fi
            sleep 1
        done
    fi

    echo "FAILED (PID $pid still running)"
    return 1
}

stop_tunnel() {
    local rc=0
    stop_pid_port "Cloudflare Tunnel" "$TUNNEL_PID_FILE" "" "$TUNNEL_PROC_PATTERN" || rc=$?
    if [[ "$rc" -eq 0 ]]; then
        rm -f "$TUNNEL_URL_FILE"
    fi
    return "$rc"
}

stop_nginx() {
    printf "Stopping Nginx Proxy... "
    local st
    st=$(check_nginx_status)
    if [[ "$st" = "STOPPED" ]]; then
        rm -f "$NGINX_PID_FILE"
        echo "NOT RUNNING"; return 0
    fi
    if [[ "$st" = "STALE_PID" ]]; then
        rm -f "$NGINX_PID_FILE"
        echo "NOT RUNNING (cleaned stale PID)"; return 0
    fi
    if [[ "$st" = "PORT_CONFLICT" ]]; then
        echo "SKIPPED (port 8081 occupied by unmanaged process)"; return 1
    fi
    nginx -s quit >/dev/null 2>&1 || true
    for _ in $(seq 1 10); do
        if ! is_port_listening 8081; then
            rm -f "$NGINX_PID_FILE"
            echo "STOPPED"; return 0
        fi
        sleep 1
    done
    echo "FAILED (port 8081 still listening)"; return 1
}

stop_postgres() {
    printf "Stopping PostgreSQL... "
    if ! is_port_listening 5432 && [[ ! -f "$PGDATA/postmaster.pid" ]]; then
        echo "NOT RUNNING"; return 0
    fi
    if ! is_port_listening 5432 && [[ -f "$PGDATA/postmaster.pid" ]]; then
        rm -f "$PGDATA/postmaster.pid"
        echo "NOT RUNNING (cleaned stale PID)"; return 0
    fi
    if ! pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
        echo "SKIPPED (port 5432 occupied by unmanaged process)"; return 1
    fi
    pg_ctl -D "$PGDATA" stop -m fast >/dev/null 2>&1 || true
    for _ in $(seq 1 15); do
        if ! is_port_listening 5432 && [[ ! -f "$PGDATA/postmaster.pid" ]]; then
            echo "STOPPED"; return 0
        fi
        sleep 1
    done
    echo "FAILED (PostgreSQL still listening on 5432)"; return 1
}

start_all() {
    (
        close_controller_lock_fd
        termux-wake-lock </dev/null >/dev/null 2>&1
    ) || true
    start_postgres && start_api && start_web && start_nginx && start_tunnel
}

stop_all() {
    local rc=0
    stop_tunnel || rc=1
    stop_nginx || rc=1
    stop_pid_port "Next.js App" "$WEB_PID_FILE" "3000" "$WEB_PROC_PATTERN" || rc=1
    stop_pid_port "Express API" "$API_PID_FILE" "4000" "$API_PROC_PATTERN" || rc=1
    stop_postgres || rc=1
    if [[ "$rc" -eq 0 ]]; then
        (
            close_controller_lock_fd
            termux-wake-unlock </dev/null >/dev/null 2>&1
        ) || true
    fi
    return "$rc"
}

restart_all() {
    stop_all || return 1
    sleep 1
    start_all
}

show_status() {
    local tunnel_st tunnel_url=""
    tunnel_st=$(check_tunnel_status)
    if [[ "$tunnel_st" = "HEALTHY" ]]; then
        tunnel_url=$(get_tunnel_url)
    fi
    echo "PostgreSQL (5432):       $(check_postgres_status)"
    echo "Express API (4000):      $(check_api_status)"
    echo "Next.js App (3000):      $(check_web_status)"
    echo "Nginx Proxy (8081):      $(check_nginx_status)"
    if [[ -n "$tunnel_url" ]]; then
        echo "Cloudflare Tunnel:       $tunnel_st $tunnel_url"
    else
        echo "Cloudflare Tunnel:       $tunnel_st"
    fi
}

show_menu() {
    echo ""
    echo "================================"
    echo "       PORTFOLIO SERVER"
    echo "================================"
    echo ""
    echo "1. Start all services"
    echo "2. Stop all services"
    echo "3. Status"
    echo "0. Do not start / Exit to Termux shell"
    echo ""
    printf "Select an option [0-3]: "
    local choice=""
    if read -r choice; then
        case "$choice" in
            1) echo ""; run_locked start_all ;;
            2) echo ""; run_locked stop_all ;;
            3) echo ""; show_status ;;
            0|"")
                echo "Leaving services untouched. Dropping to Termux shell."
                return 0
                ;;
            *)
                echo "Invalid option. Run 'portfolio menu' or 'portfolio status' anytime."
                return 1
                ;;
        esac
    fi
}

case "${1:-menu}" in
    start) run_locked start_all ;;
    stop) run_locked stop_all ;;
    restart) run_locked restart_all ;;
    status) show_status ;;
    menu|prompt|auto-prompt) show_menu ;;
    *)
        echo "Usage: portfolio {start|stop|restart|status|menu}"
        exit 1
        ;;
esac
