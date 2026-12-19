#!/bin/bash
# FabricTrack - update an existing EC2 install to the latest code.
# Run on the server:  bash /opt/fabrictrack/deploy_update.sh
set -e

APP_DIR="/opt/fabrictrack"
STAMP=$(date +%Y%m%d-%H%M%S)
BACKUP="$HOME/fabrictrack-backup-$STAMP"

cd "$APP_DIR"
echo ">> Backing up .env files and current code version to $BACKUP"
mkdir -p "$BACKUP"
cp backend/.env "$BACKUP/backend.env"
cp frontend/.env "$BACKUP/frontend.env"
git rev-parse HEAD > "$BACKUP/previous_commit.txt"

echo ">> Pulling latest code"
git pull --ff-only
cp "$BACKUP/backend.env" backend/.env
cp "$BACKUP/frontend.env" frontend/.env

echo ">> Backend packages"
cd "$APP_DIR/backend"
source venv/bin/activate
pip install -q -r requirements.txt --extra-index-url https://d33sy5i8bnduwe.cloudfront.net/simple/
python -c "import server; print('Backend import OK')"
deactivate

echo ">> Building frontend"
cd "$APP_DIR/frontend"
yarn install --network-timeout 600000
yarn build

echo ">> Restarting services"
PROGS=$(sudo supervisorctl status | awk '{print $1}' | grep -iE 'backend|fabrictrack|uvicorn|api' || true)
if [ -z "$PROGS" ]; then
  echo "!! Could not find the backend in supervisor. Programs found:"; sudo supervisorctl status
  echo "!! Restart it yourself: sudo supervisorctl restart <name>"; exit 1
fi
for P in $PROGS; do echo "   restarting $P"; sudo supervisorctl restart "$P"; done
sudo supervisorctl status
sudo nginx -t && sudo systemctl reload nginx

sleep 5
echo ">> Health check"
CODE=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8001/api/auth/me || true)
if [ "$CODE" = "401" ] || [ "$CODE" = "200" ]; then echo "Backend is up"; else echo "Backend NOT responding (HTTP $CODE) - see /var/log/fabrictrack/backend.err.log"; exit 1; fi
echo "Done. Previous version saved in $BACKUP/previous_commit.txt"
