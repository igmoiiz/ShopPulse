"""Performance-model formulas (CLAUDE.md §11.1). Pure functions, standard library only."""


def speedup(t1, tp):
    """S(p) = T1 / Tp."""
    return t1 / tp


def efficiency(t1, tp, p):
    """E(p) = S(p) / p."""
    return speedup(t1, tp) / p


def amdahl(f, p):
    """Amdahl's law: fixed problem size, serial fraction f, p workers."""
    return 1 / (f + (1 - f) / p)


def gustafson(f, p):
    """Gustafson's law: problem grows with p; f = serial fraction of the scaled run."""
    return p - f * (p - 1)


def karp_flatt(s, p):
    """Experimentally determined serial fraction e = (1/S - 1/p) / (1 - 1/p), for p > 1."""
    return (1 / s - 1 / p) / (1 - 1 / p)


def shuffle_time(shuffle_bytes, nodes, bandwidth_bytes_s, blocks=0, latency_s=0.0):
    """Communication model T = n_blocks * alpha + B_remote * beta.

    With data spread evenly over `nodes`, a fraction (nodes - 1) / nodes of the shuffled
    bytes must cross the network; beta = 1 / bandwidth.
    """
    remote_bytes = shuffle_bytes * (nodes - 1) / nodes
    return blocks * latency_s + remote_bytes / bandwidth_bytes_s
