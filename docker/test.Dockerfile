FROM node:26

RUN apt-get update &&\
	apt-get install -y --no-install-recommends python3-venv ffmpeg mopidy gstreamer1.0-plugins-bad &&\
	rm -rf /var/lib/apt/lists/*

COPY backend/requirements /requirements
RUN python3 -m venv /venv &&\
	/venv/bin/pip install --no-cache-dir -r /requirements/frontend_build.txt -r /requirements/frontend_test.txt -r /requirements/backend_test.txt
ENV PATH="/venv/bin:$PATH" DOCKER=1

COPY frontend /frontend
COPY --exclude=static/admin backend /backend
COPY docker/entrypoint.sh /entrypoint.sh

RUN ADMIN_STATIC="$(python -c 'import django, pathlib; print(pathlib.Path(django.__file__).parent / "contrib/admin/static/admin")')" &&\
	mkdir -p backend/static &&\
	cp -a "$ADMIN_STATIC" /backend/static/

WORKDIR /frontend
RUN npm install
RUN npm run build
RUN npm run test

WORKDIR /backend

ENTRYPOINT ["/entrypoint.sh"]
CMD ["sh", "-c", "mopidy -o 'audio/output=fakesink sync=true' & sleep 2; exec python manage.py test --noinput --verbosity 2"]
