#!/bin/sh
# Sauvegarde quotidienne chiffrée de la base. À planifier : crontab -e →
#   0 3 * * * /chemin/tombola/backend/scripts/backup.sh >> /var/log/tombola-backup.log 2>&1
# Requiert : BACKUP_PASSPHRASE dans l'environnement, gpg installé. Conserve 14 jours.
set -eu
cd "$(dirname "$0")/.."
DIR=${BACKUP_DIR:-/var/backups/tombola}
mkdir -p "$DIR"
FILE="$DIR/tombola-$(date +%Y%m%d-%H%M).sql.gz.gpg"
docker compose exec -T db pg_dump -U tombola -d tombola --no-owner \
  | gzip | gpg --batch --yes --pinentry-mode loopback --passphrase "$BACKUP_PASSPHRASE" -c -o "$FILE"
find "$DIR" -name 'tombola-*.gpg' -mtime +14 -delete
echo "$(date) sauvegarde OK : $FILE"
# Recommandé : copier aussi hors du serveur, ex. rclone copy "$FILE" r2:tombola-backups
