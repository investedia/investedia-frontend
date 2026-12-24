"""tools/fetch_history_shards.py: complete, hash-verified, atomic downloads; bounded retries; failures are never hidden."""
import hashlib, http.server, json, pathlib, tempfile, threading, unittest

from tools import fetch_history_shards as F


def shard(rows):
    body = json.dumps({"rows": [{"id": f"h{i:010x}"} for i in range(rows)]}, separators=(",", ":")).encode()
    return body, f"articles/2000-0-{hashlib.sha256(body).hexdigest()[:10]}.json"


class Server:
    def __init__(self, files, behaviour):
        self.files, self.behaviour, self.hits = files, behaviour, {}
        outer = self
        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def do_GET(self):
                path = self.path.split("/assets/history/", 1)[1]
                outer.hits[path] = outer.hits.get(path, 0) + 1
                body = outer.files.get(path)
                if body is None: return self.send_error(404)
                mode = outer.behaviour.get(path, lambda n: "ok")(outer.hits[path])
                if mode == "500": return self.send_error(500)
                if mode == "truncate":
                    self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers()
                    self.wfile.write(body[: len(body) // 2]); self.wfile.flush(); self.connection.close(); return
                if mode == "corrupt": body = b"x" + body[1:]
                self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
        self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.httpd.server_port}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
    def close(self): self.httpd.shutdown()


def bundle():
    b1, n1 = shard(3); b2, n2 = shard(5)
    idx = json.dumps({"articles": [{"file": n1, "rows": 3}, {"file": n2, "rows": 5}]}).encode()
    return {"index.json": idx, n1: b1, n2: b2}, n1, n2


class FetchShards(unittest.TestCase):
    def run_case(self, behaviour, retries=3):
        files, n1, n2 = bundle(); srv = Server(files, behaviour(n1, n2))
        try:
            with tempfile.TemporaryDirectory() as d:
                res = F.download(srv.url, d, retries=retries, workers=2, sleep=lambda s: None)
                present = sorted(p.name for p in pathlib.Path(d, "articles").glob("*")) if pathlib.Path(d, "articles").exists() else []
                return res, present, srv.hits, (n1, n2)
        finally: srv.close()

    def test_clean_download(self):
        res, present, hits, _ = self.run_case(lambda a, b: {})
        self.assertEqual((res["ok"], res["expected"], res["failed"]), (2, 2, {})); self.assertEqual(len(present), 2)

    def test_truncated_then_complete_is_retried(self):
        res, present, hits, (n1, _) = self.run_case(lambda a, b: {a: lambda n: "truncate" if n < 3 else "ok"})
        self.assertEqual(res["failed"], {}); self.assertEqual(hits[n1], 3); self.assertEqual(len(present), 2)

    def test_server_error_then_ok(self):
        res, _, hits, (_, n2) = self.run_case(lambda a, b: {b: lambda n: "500" if n == 1 else "ok"})
        self.assertEqual(res["failed"], {}); self.assertEqual(hits[n2], 2)

    def test_always_truncated_fails_loudly_and_leaves_no_partial_file(self):
        res, present, hits, (n1, _) = self.run_case(lambda a, b: {a: lambda n: "truncate"}, retries=2)
        self.assertIn(n1, res["failed"]); self.assertEqual(hits[n1], 3)  # bounded: 1 try + 2 retries
        self.assertEqual(res["ok"], 1); self.assertNotIn(pathlib.Path(n1).name, present); self.assertFalse([p for p in present if p.endswith(".part")])

    def test_corrupt_body_fails_the_hash_check_after_bounded_retries_and_is_not_written(self):
        res, present, hits, (n1, _) = self.run_case(lambda a, b: {a: lambda n: "corrupt"}, retries=1)
        self.assertIn(n1, res["failed"]); self.assertIn("sha256", res["failed"][n1]); self.assertEqual(hits[n1], 2); self.assertNotIn(pathlib.Path(n1).name, present)

    def test_corrupt_once_then_good_is_accepted(self):
        res, _, hits, (n1, _) = self.run_case(lambda a, b: {a: lambda n: "corrupt" if n == 1 else "ok"})
        self.assertEqual(res["failed"], {}); self.assertEqual(hits[n1], 2)

    def test_row_count_must_match_the_index(self):
        b, n = shard(4)
        idx = json.dumps({"articles": [{"file": n, "rows": 9}]}).encode(); srv = Server({"index.json": idx, n: b}, {})
        try:
            with tempfile.TemporaryDirectory() as d:
                res = F.download(srv.url, d, retries=0, sleep=lambda s: None)
            self.assertIn("rows", res["failed"][n])
        finally: srv.close()

    def test_client_error_is_not_retried(self):
        files, n1, n2 = bundle(); del files[n1]; srv = Server(files, {})
        try:
            with tempfile.TemporaryDirectory() as d:
                res = F.download(srv.url, d, retries=3, sleep=lambda s: None)
            self.assertIn(n1, res["failed"]); self.assertEqual(srv.hits[n1], 1)
        finally: srv.close()


if __name__ == "__main__":
    unittest.main()
