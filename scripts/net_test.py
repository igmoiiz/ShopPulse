"""Measure LAN latency and bandwidth between two laptops (CLAUDE.md §11.1, communication model).

alpha (latency) = median round-trip time of a 1-byte message / 2
beta  (1 / bandwidth) from sending --mb megabytes over one TCP connection
Standard library only (socket), so no extra tools are needed on the laptops.

Usage:
    python scripts/net_test.py server                 # on PC-2 (listens on port 5201)
    python scripts/net_test.py client pc2 --mb 500    # on PC-1; appends a row to results/network.csv
"""
import argparse
import csv
import socket
import statistics
import time
from pathlib import Path

PORT = 5201
CHUNK = 1 << 20  # 1 MiB per send
PINGS = 50
RESULTS = Path(__file__).resolve().parent.parent / "results" / "network.csv"


def recv_exactly(conn, n):
    """Read exactly n bytes (recv may return fewer)."""
    data = b""
    while len(data) < n:
        part = conn.recv(n - len(data))
        if not part:
            raise ConnectionError("connection closed early")
        data += part
    return data


def serve_once(listener):
    """Answer one client: echo PINGS single bytes, then read the bulk data and reply when done."""
    conn, _ = listener.accept()
    with conn:
        for _ in range(PINGS):
            conn.sendall(recv_exactly(conn, 1))
        total = int(recv_exactly(conn, 16).decode())  # how many bytes will follow
        received = 0
        while received < total:
            part = conn.recv(min(CHUNK, total - received))
            if not part:
                break
            received += len(part)
        conn.sendall(b"k")  # tells the client that every byte has arrived


def server(port=PORT):
    with socket.create_server(("", port)) as listener:
        print(f"listening on port {port}; Ctrl+C to stop")
        while True:
            serve_once(listener)


def client(host, megabytes, port=PORT):
    """Return (latency_ms, bandwidth_MBps) measured against a running server."""
    with socket.create_connection((host, port)) as conn:
        conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)  # send 1-byte pings at once
        rtts = []
        for _ in range(PINGS):
            t0 = time.perf_counter()
            conn.sendall(b"x")
            recv_exactly(conn, 1)
            rtts.append(time.perf_counter() - t0)

        total = megabytes * CHUNK
        conn.sendall(str(total).rjust(16).encode())
        block = bytes(CHUNK)
        t0 = time.perf_counter()
        for _ in range(megabytes):
            conn.sendall(block)
        recv_exactly(conn, 1)  # wait until the server has everything
        seconds = time.perf_counter() - t0

    latency_ms = statistics.median(rtts) / 2 * 1000
    return latency_ms, total / seconds / 1e6


def main():
    parser = argparse.ArgumentParser(description="LAN latency and bandwidth test")
    parser.add_argument("mode", choices=["server", "client"])
    parser.add_argument("host", nargs="?", help="client: the server's host name, e.g. pc2")
    parser.add_argument("--mb", type=int, default=500, help="client: megabytes to send")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()

    if args.mode == "server":
        return server(args.port)
    latency_ms, mbps = client(args.host, args.mb, args.port)
    row = {"from": socket.gethostname(), "to": args.host, "latency_ms": round(latency_ms, 3),
           "bandwidth_MBps": round(mbps, 2), "megabytes": args.mb, "recorded": time.strftime("%Y-%m-%d %H:%M")}
    new_file = not RESULTS.exists()
    with open(RESULTS, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(row), lineterminator="\n")
        if new_file:
            writer.writeheader()
        writer.writerow(row)
    print(row)


if __name__ == "__main__":
    main()
