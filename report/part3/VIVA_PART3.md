# Viva guide, Part 3

Read this together with the final report. The Part 1 guide (Viva_Understanding) explains the basics in more detail.

## The project in one minute

ShopPulse reads one month of events of an online shop (views, carts, purchases) and answers six business questions: the sales funnel per category and per brand, sales per hour, figures per product, abandoned carts and bot sessions. A simple Python program gives the correct answers. Apache Spark does the same work on three machines, gives exactly the same files, and finishes even when one machine is lost.

## Who is who in the cluster

| Machine | What it is | Role |
|---|---|---|
| pc1 | Ubuntu laptop | Spark master, driver (the main program) and worker |
| pc2 | Windows 11 laptop with WSL2 | Worker, stopped in the failure test |
| pc3 | Virtual machine on a Windows 10 desktop PC | Worker |

## Key words

| Word | Meaning |
|---|---|
| Driver | The main program on pc1. It plans the job, hands out tasks and writes the result files |
| Executor | The Spark process on each machine that runs tasks, four at a time |
| Task | The work on one block of data. October has 43 blocks of 128 MB |
| Stage | A group of tasks that can run without waiting for other data |
| Shuffle | The exchange of data between machines, so that equal keys meet in one place |
| Lineage | The recorded steps that made the data. Spark repeats them to rebuild lost data |
| Serial fraction f | The share of the work that cannot be divided |

## PCAM in our project

| Step | What we did |
|---|---|
| Partitioning | Divide the data. The smallest task is one event line |
| Communication | None while cleaning, then an exchange by key, then the results go to pc1 |
| Agglomeration | Group the lines into 43 blocks and the keys into 48 partitions |
| Mapping | A pool of tasks. Each of the 12 cores takes the next one when it is free |

## The laws of speedup

| Law | Formula | Our value for 3 machines |
|---|---|---|
| Speedup | S(N) = T(1) / T(N) | 287 / 299 = 0.96 |
| Efficiency | E(N) = S(N) / N | 0.32 |
| Amdahl (same data) | S(N) = 1 / (f + (1 - f) / N) | f = 0.054, limit 2.71 |
| Gustafson (growing data) | S(N) = N - f(N - 1) | f = 0.144, limit 2.71 |
| Karp Flatt | e = (1/S - 1/N) / (1 - 1/N) | 1.06, so overhead and not serial code |

## The numbers to know

| What | Result |
|---|---|
| Data | October 2019, 5.67 GB, 42,448,764 events |
| Plain Python on pc1 | 373 s, 3.3 GB of memory |
| Spark on 1, 2, 3 machines (median of 5) | 287 s, 325 s, 299 s |
| Reading and cleaning on 1 and 3 machines | 146 s and 58 s, 2.5 times faster |
| Analyses (need the network) on 1 and 3 machines | 141 s and 241 s, slower |
| Weak scaling efficiency on 3 machines | 38% |
| Share of task time spent on the exchange, 3 machines | 51% |
| Wi-Fi speed measured | 2.9 and 5.5 MB/s (assumed in Part 1: 37.5) |
| Failure runs | 5 of 5 finished, all IDENTICAL, median 272 s |
| Targets met | 4 of 8: T1, T6, T7, T8 |

## Likely questions

**Your cluster is not faster than one machine. Did the project fail?**
No. The goal was a correct, fault tolerant, distributed system with measured behavior. It is correct in all 20 compared runs and survives a lost machine. The speed target was missed, and we can show why: the part without network use became 2.5 times faster, and the part that exchanges data became slower because of the Wi-Fi.

**How do you know that it is the network and not your code?**
Three facts. The step without communication scales well. Tasks on three machines spent 51% of their time on the exchange, and on one machine almost nothing. The measured Wi-Fi speed needs 76 to 145 s for the 416 MB that must cross it.

**How would you make it faster?**
Network cables and a Gigabit switch first. Then send less data, for example only the columns that the session questions need.

**Why did you change the session grouping for the cluster?**
Hashing all rows by session was the fastest way on one computer, but it exchanged 1,935 MB. Partial totals per session exchange 624 MB, about 3 times less. On a slow network that matters more.

**Can partial totals still be correct when a session is spread over several blocks?**
Yes. Each block makes a partial total for its part of the session. The shuffle brings all partial totals of one session together, and they are combined. Counts, minimum and maximum can be combined in any order.

**What does Amdahl's law say about your system?**
S(N) = 1 / (f + (1 - f) / N). Our serial time is 15.5 s of 287 s, so f = 0.054. The law allows 2.71 times on 3 machines and at most about 19 times on any number. We measured 0.96, so serial code is not the limit. The classic law ignores communication. With our network speed added, the limit is only 1.14 to 1.58.

**And Gustafson's law?**
S(N) = N - f(N - 1), for data that grows with the machines. For one third of the month f = 0.144, so the law allows 2.71 on 3 machines. We measured a scaled speedup of 1.13 (3 times the efficiency of 0.375). The serial time was 15.5 s for both data sizes, which is what Gustafson assumes.

**Why do Amdahl and Gustafson both give 2.71 for 3 machines?**
By chance. They use different serial fractions, because the same 15.5 s is a larger share of a shorter run.

**What is Karp Flatt, and why is yours above 1?**
It calculates the serial fraction back from the measured speedup. A real serial fraction is at most 1. Above 1 means that more machines made the job slower, so the cause is added overhead, here the network.

**What happened when pc2 was killed?**
Its connection closed, so Spark noticed at once. Four running tasks were lost, and in most runs also finished results that existed only on pc2. Spark ran them again on pc1 and pc3. In one run a later stage could not fetch data from pc2, so Spark repeated parts of two earlier stages from lineage.

**Why were the failure runs faster than the normal ones? (272 s and 299 s)**
They were not really faster. The ranges overlap (259 to 317 s and 197 to 365 s), so the difference is Wi-Fi noise. We say that the recovery cost was too small to measure, not that a failure helps.

**Is a virtual machine or WSL a real node?**
Each node runs on its own physical computer with its own processor, memory and disk. No two nodes share a machine. We state in the report that pc2 uses WSL2 and pc3 a virtual machine.

**What are the weak points of your measurements?**
The Wi-Fi speed changes, so runs vary a lot. The two machine runs of the full month used a slower power mode on pc2. The machines are not equal. All three points are in the report.

**What if pc1 fails?**
The job is lost. pc1 runs the master and the driver, and this was outside our failure model. A standby master would be the next step.
