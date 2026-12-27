// Zero-dependency static server for the Gradus PWA on Cloud Run (Antigravity Apps).
// Mirrors the Caddyfile: SPA fallback, immutable caching, no-cache SW/manifest.
// CSP is delivered via the <meta> tag in index.html (src/app.html), so not duplicated here.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'site');
const types = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
	'.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
	'.webmanifest': 'application/manifest+json'
};

function resolve(urlPath) {
	const p = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
	for (const c of [p, join(p, 'index.html'), p + '.html']) {
		const f = join(root, c);
		if (f.startsWith(root)) {
			try { if (statSync(f).isFile()) return f; } catch {}
		}
	}
	return join(root, 'index.html'); // SPA fallback
}

createServer((req, res) => {
	const url = new URL(req.url, 'http://x');
	const file = resolve(url.pathname);
	const headers = {
		'Content-Type': types[extname(file)] ?? 'application/octet-stream',
		'X-Content-Type-Options': 'nosniff',
		'X-Frame-Options': 'DENY',
		'Referrer-Policy': 'strict-origin-when-cross-origin',
		'Permissions-Policy': 'geolocation=(self)',
		'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
		'Cache-Control': url.pathname.startsWith('/_app/immutable/')
			? 'public, max-age=31536000, immutable'
			: /\/(sw\.js|manifest\.webmanifest)$/.test(file) ? 'no-cache' : 'public, max-age=300'
	};
	res.writeHead(200, headers);
	if (req.method === 'HEAD') return res.end();
	createReadStream(file).pipe(res);
}).listen(Number(process.env.PORT) || 8080);
