# Viva guide, Part 3

Read this together with `report/part1/Viva_Understanding.pdf` (basics) and the final report.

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
