#!/bin/bash

if [[ "$1" == *"celery" ]]; then
	# do not seed the database when running celery workers
	exit 0
fi

if [ -z "$ADMIN_PASSWORD" ]; then
	echo "\$ADMIN_PASSWORD not set"
	echo "Do you have the .env in your directory?"
fi
ADMIN_PASSWORD="${ADMIN_PASSWORD:-admin}"
MOD_PASSWORD="${MOD_PASSWORD:-mod}"

echo "Performing migrations"
python3 manage.py migrate --noinput
echo "Ensuring user passwords"
python3 manage.py shell <<EOF
from django.contrib.auth.models import User

def ensure_user(username, password, admin=False):
    user, created = User.objects.get_or_create(
        username=username,
        defaults={"is_staff": admin, "is_superuser": admin},
    )
    changed = False
    if not created and not user.check_password(password):
        user.set_password(password)
        changed = True
    if changed:
        user.save()
ensure_user("admin", "$ADMIN_PASSWORD", admin=True)
ensure_user("mod", "$MOD_PASSWORD")
EOF

if [ "$ADMIN_PASSWORD" == "admin" ]; then
	echo 1>&2
	echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" 1>&2
	echo "! Warning! Default admin password used, change it! !" 1>&2
	echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!" 1>&2
	echo 1>&2
fi
if [ "$MOD_PASSWORD" == "mod" ]; then
	echo "! Warning! Default  mod  password used, change it! !" 1>&2
	echo 1>&2
fi
