"""Hand-checked values for the performance formulas."""
import pytest

from scripts.metrics import amdahl, efficiency, gustafson, karp_flatt, shuffle_time, speedup


def test_speedup_and_efficiency():
    assert speedup(100, 25) == 4
    assert efficiency(100, 25, 8) == 0.5


def test_amdahl_and_gustafson():
    assert amdahl(0.0, 8) == 8
    assert amdahl(0.1, 4) == pytest.approx(1 / (0.1 + 0.9 / 4))  # 3.0769...
    assert gustafson(0.1, 4) == pytest.approx(3.7)


def test_karp_flatt_recovers_amdahl_fraction():
    # If the run follows Amdahl exactly, Karp-Flatt gives back the same f.
    assert karp_flatt(amdahl(0.2, 4), 4) == pytest.approx(0.2)


def test_shuffle_time():
    # 3 nodes: 2/3 of 300 MB crosses the network at 100 MB/s -> 2 s, plus 10 blocks * 0.01 s.
    assert shuffle_time(300e6, 3, 100e6, blocks=10, latency_s=0.01) == pytest.approx(2.1)
    assert shuffle_time(300e6, 1, 100e6) == 0  # one node: nothing crosses the network
