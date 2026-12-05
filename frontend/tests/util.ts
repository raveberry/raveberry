import * as child from 'child_process';
import * as fs from 'fs';

export function renderTemplate(
    template: string, options?: Record<string, unknown>) {
  const context = JSON.stringify(options) || '';
  const p = child.spawnSync(
      'python3',
      ['../backend/manage.py', 'rendertemplate', template, 'head.html',
        'body.html', context],
      {env: {...process.env, SQLITE: '1'}});
  if (p.error) {
    throw p.error;
  }
  if (p.status != 0) {
    throw new Error(p.stderr.toString());
  }
}

export function prepareDocument() {
  const head = fs.readFileSync('head.html', 'utf8');
  const body = fs.readFileSync('body.html', 'utf8');
  const css = fs.readFileSync('../backend/static/style.css', 'utf8');
  document.head.innerHTML = head;
  document.body.innerHTML = body;
  document.querySelectorAll('script:not([src])').forEach((script) => {
    new Function(script.textContent)();
  });
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = css;
  document.head.appendChild(style);
}

export function jsonResponse(body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: {
      get: (name: string) =>
        name.toLowerCase() == 'content-type' ? 'application/json' : null,
    },
    text: async () => text,
    json: async () => body,
  } as Response;
}
