"""Exercise the offline server with real HTTP requests and an isolated fixture."""

from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from unittest import TestCase, mock

import serve


class LocalAppTests(TestCase):
    @classmethod
    def setUpClass(cls):
        store = TemporaryDirectory()
        cls.addClassCleanup(store.cleanup)
        root = Path(store.name) / 'dist'
        root.mkdir()
        (root / 'index.html').write_bytes(b'example')
        (root / 'test.wasm').write_bytes(bytes(range(16)))
        (root / '.private').write_bytes(b'ignored')
        (root.parent / 'unpublished').write_bytes(b'ignored')
        chosen = mock.patch.object(serve, 'ROOT', root.resolve())
        chosen.start()
        cls.addClassCleanup(chosen.stop)
        cls.httpd = ThreadingHTTPServer(('127.0.0.1', 0), serve.Handler)
        thread = Thread(target=cls.httpd.serve_forever, daemon=True)
        thread.start()
        cls.addClassCleanup(cls.httpd.server_close)
        cls.addClassCleanup(thread.join)
        cls.addClassCleanup(cls.httpd.shutdown)

    def request(self, path, method='GET', **headers):
        conn = HTTPConnection('127.0.0.1', self.httpd.server_port, timeout=5)
        try:
            conn.request(method, path, headers=headers)
            response = conn.getresponse()
            return response.status, response.headers, response.read()
        finally:
            conn.close()

    def test_isolated_page(self):
        code, headers, data = self.request('/?example=1')
        self.assertEqual((code, data), (200, b'example'))
        self.assertEqual(headers['Cross-Origin-Opener-Policy'], 'same-origin')
        self.assertEqual(headers['Cross-Origin-Embedder-Policy'], 'require-corp')
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertIn("frame-ancestors 'none'", headers['Content-Security-Policy'])
        self.assertEqual(headers['Referrer-Policy'], 'no-referrer')

    def test_no_uploads_or_off_site_hosts(self):
        self.assertEqual(self.request('/', 'POST')[0], 501)
        self.assertEqual(self.request('/', Host='unrelated.invalid')[0], 403)
        self.assertEqual(self.request('/', Host='localhost:'+str(self.httpd.server_port))[0], 200)

    def test_paths_outside_the_app_are_unavailable(self):
        for path in ['/../unpublished', '/%2e%2e%2funpublished', '/.private',
                     '/%00', '/%5c', '/C:/home', '/missing', '/nested//', '/.']:
            with self.subTest(path=path):
                self.assertEqual(self.request(path)[0], 404)

    def test_mime_and_partial_downloads(self):
        file = bytes(range(16))
        for header, start, stop in [('bytes=0-0', 0, 1), ('bytes=-2',14,16),
                                    ('bytes=5-9',5,10), ('bytes=13-',13,16),
                                    ('bytes=10-28',10,16), ('bytes=-100',0,16)]:
            with self.subTest(header=header):
                code, headers, data = self.request('/test.wasm', Range=header)
                self.assertEqual(code, 206)
                self.assertEqual(headers['Content-Range'], f'bytes {start}-{stop-1}/16')
                self.assertEqual(headers['Content-Type'], 'application/wasm')
                self.assertEqual(int(headers['Content-Length']), stop-start)
                self.assertEqual(data, file[start:stop])
        _, headers, data = self.request('/test.wasm', 'HEAD')
        self.assertEqual(headers['Content-Length'], '16')
        self.assertEqual(data,b'')

    def test_bad_ranges(self):
        for value in ['bytes=-','bytes=-0','bytes=12-11','bytes=16-','bytes=1-2,4-5','nonsense']:
            with self.subTest(value=value):
                code, headers, data = self.request('/test.wasm', Range=value)
                self.assertEqual(code,416)
                self.assertEqual(headers['Content-Range'],'bytes */16')
                self.assertEqual(data,b'')
