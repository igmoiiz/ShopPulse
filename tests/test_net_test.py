"""scripts/net_test.py: latency and bandwidth over a real TCP connection (localhost)."""
import socket
import threading

from scripts.net_test import client, serve_once


def test_client_measures_against_server():
    with socket.create_server(("127.0.0.1", 0)) as listener:
        port = listener.getsockname()[1]
        thread = threading.Thread(target=serve_once, args=(listener,))
        thread.start()
        latency_ms, mbps = client("127.0.0.1", megabytes=20, port=port)
        thread.join(timeout=10)
    assert latency_ms > 0 and mbps > 0
    assert not thread.is_alive()  # the server received everything and replied
