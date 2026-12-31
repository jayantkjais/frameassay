"""Serve the packaged FrameAssay locally with no upload or directory endpoints."""

import argparse
from functools import partial
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import mimetypes
from pathlib import Path
import re
import threading
from urllib.parse import unquote, urlsplit
import webbrowser


ROOT = (Path(__file__).resolve().parent / 'dist').resolve()
CSP = (
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; "
    "connect-src 'self' blob:; img-src 'self' blob: data:; media-src 'self' blob:; "
    "style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; "
    "form-action 'none'; frame-ancestors 'none'"
)
MIME = {'.wasm': 'application/wasm', '.mjs': 'text/javascript',
        '.js': 'text/javascript', '.woff2': 'font/woff2', '.pem': 'text/plain',
        '.mp4': 'video/mp4', '.onnx': 'application/octet-stream'}


def byte_range(value, size):
    match = re.fullmatch(r'bytes=([0-9]{0,18})-([0-9]{0,18})', value)
    if not match or not any(match.groups()) or size <= 0:
        raise ValueError
    first, last = match.groups()
    if first:
        start, end = int(first), min(int(last), size - 1) if last else size - 1
    else:
        start, end = max(size - int(last), 0), size - 1
    if start > end:
        raise ValueError
    return start, end


class Handler(BaseHTTPRequestHandler):
    server_version = 'FrameAssay'
    sys_version = ''

    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', CSP)
        self.send_header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_HEAD(self):
        self.serve_asset(False)

    def do_GET(self):
        self.serve_asset(True)

    def serve_asset(self, with_body):
        port = self.server.server_port
        if self.headers.get('Host') not in (f'127.0.0.1:{port}', f'localhost:{port}'):
            return self.send_error(HTTPStatus.FORBIDDEN)
        try:
            relative = unquote(urlsplit(self.path).path).lstrip('/') or 'index.html'
            parts = relative.split('/')
            if any(not x or x.startswith('.') or '\\' in x or ':' in x for x in parts):
                raise ValueError
            path = ROOT.joinpath(*parts).resolve()
            path.relative_to(ROOT)
            if not path.is_file():
                raise ValueError
            size = path.stat().st_size
        except (OSError, ValueError, RuntimeError):
            return self.send_error(HTTPStatus.NOT_FOUND)

        requested = self.headers.get('Range')
        start, end = 0, size-1
        if requested is not None:
            try:
                start, end = byte_range(requested, size)
            except ValueError:
                self.send_response(416)
                self.send_header('Content-Range', f'bytes */{size}')
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
            self.send_response(206)
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        else:
            self.send_response(200)
        mime = MIME.get(path.suffix) or mimetypes.guess_type(path.name)[0]
        self.send_header('Content-Type', mime or 'application/octet-stream')
        count = end - start + 1
        self.send_header('Content-Length', str(count))
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()
        if not with_body:
            return
        try:
            with path.open('rb') as stream:
                stream.seek(start)
                while count:
                    chunk = stream.read(min(count, 256*1024))
                    if not chunk:
                        return
                    self.wfile.write(chunk)
                    count -= len(chunk)
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            pass  # Users can cancel an inspection or move the video playhead.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--open', action='store_true', help='open the default browser')
    parser.add_argument('--port', type=int, default=0, help='default: use a free local port')
    args = parser.parse_args()
    if not (ROOT / 'index.html').is_file():
        parser.error('Missing dist/index.html. Run npm run build or unpack the complete app.')
    with ThreadingHTTPServer(('127.0.0.1', args.port), Handler) as server:
        url = f'http://127.0.0.1:{server.server_port}/'
        print(url, flush=True)
        print('FrameAssay is running on this computer. Press Ctrl+C to quit.', flush=True)
        if args.open:
            threading.Timer(0.3, partial(webbrowser.open, url)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
