"""The Pages _headers file must carry the launch security headers, and the build must ship it."""
import pathlib, re, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


def rules():
    text = (ROOT / '_headers').read_text(encoding='utf-8')
    block = re.search(r'^/\*\n((?:[ \t]+.+\n?)+)', text, re.M)
    assert block, 'no /* rule in _headers'
    return dict(l.strip().split(': ', 1) for l in block.group(1).splitlines() if l.strip())


class SecurityHeaders(unittest.TestCase):
    def test_required_headers(self):
        h = rules()
        self.assertRegex(h['Strict-Transport-Security'], r'max-age=\d{5,}')
        self.assertEqual(h['X-Frame-Options'], 'SAMEORIGIN')  # the globe embeds same-origin pages
        self.assertEqual(h['X-Content-Type-Options'], 'nosniff')
        self.assertIn('frame-ancestors', h['Content-Security-Policy'])
        self.assertIn("object-src 'none'", h['Content-Security-Policy'])
        self.assertIn('default-src', h['Content-Security-Policy-Report-Only'])
        # sources seen live on 8 Dec 2026 (consent-gated Inter font, Coinbase REST prices)
        for src in ('style-src \'self\' \'unsafe-inline\' https://fonts.googleapis.com', 'font-src \'self\' data: https://fonts.gstatic.com', 'https://api.coinbase.com'):
            self.assertIn(src, h['Content-Security-Policy-Report-Only'])

    def test_no_wildcard_scripts(self):
        for k in ('Content-Security-Policy', 'Content-Security-Policy-Report-Only'):
            src = re.search(r'script-src ([^;]*)', rules()[k])
            if src: self.assertNotRegex(src.group(1), r"(^|\s)(\*|https:)(\s|$)")

    def test_build_copies_headers(self):
        self.assertIn('"_headers"', (ROOT / 'build.py').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
