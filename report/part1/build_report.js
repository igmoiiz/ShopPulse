// Builds report/part1/CCP_Part1_Design_Report.docx from report/part1/numbers.json + facts.json.
// Usage: node build_report.js <repo-root>
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, AlignmentType,
  WidthType, ShadingType, BorderStyle, LevelFormat, PageNumber, Footer, HeadingLevel, PageBreak,
} = require("docx");

const ROOT = process.argv[2];
const DIR = path.join(ROOT, "report", "part1");
const N = JSON.parse(fs.readFileSync(path.join(DIR, "numbers.json"), "utf8"));
const F = JSON.parse(fs.readFileSync(path.join(DIR, "facts.json"), "utf8"));
const S = N.summary;

const FONT = "Times New Roman";
const BODY = 24;   // 12 pt
const SMALL = 20;  // 10 pt (tables, captions)
const PAGE_W = 11906, MARGIN = 1134; // A4, 2 cm margins
const TEXT_W = PAGE_W - 2 * MARGIN;

const f1 = (x) => Number(x).toFixed(1);
const f2 = (x) => Number(x).toFixed(2);
const pct = (x) => (100 * x).toFixed(1) + "%";
const int = (x) => Math.round(x).toLocaleString("en-US");

// "**bold** plain" -> TextRuns
function runs(text, size = BODY, extra = {}) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) =>
    part.startsWith("**")
      ? new TextRun({ text: part.slice(2, -2), bold: true, font: FONT, size, ...extra })
      : new TextRun({ text: part, font: FONT, size, ...extra }));
}
const P = (text, opts = {}) => new Paragraph({
  children: runs(text, opts.size || BODY), alignment: opts.align || AlignmentType.JUSTIFIED,
  spacing: { after: opts.after ?? 100, line: 240 }, keepNext: opts.keepNext,
});
const H1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text, font: FONT })] });
const H2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text, font: FONT })] });
const B = (text) => new Paragraph({
  children: runs(text), numbering: { reference: "bullets", level: 0 },
  alignment: AlignmentType.JUSTIFIED, spacing: { after: 40, line: 240 },
});
const caption = (text) => new Paragraph({
  children: runs(text, SMALL, { italics: true }), alignment: AlignmentType.CENTER, spacing: { after: 140 },
});

const border = { style: BorderStyle.SINGLE, size: 4, color: "808080" };
const borders = { top: border, bottom: border, left: border, right: border };
function table(rows, widthsPct, title) {
  const widths = widthsPct.map((w) => Math.round((w / 100) * TEXT_W));
  widths[widths.length - 1] = TEXT_W - widths.slice(0, -1).reduce((a, b) => a + b, 0);
  const out = [];
  if (title) out.push(new Paragraph({ children: runs(title, SMALL, { italics: true }), spacing: { before: 60, after: 40 }, keepNext: true }));
  out.push(new Table({
    width: { size: TEXT_W, type: WidthType.DXA }, columnWidths: widths,
    rows: rows.map((cells, r) => new TableRow({
      tableHeader: r === 0, cantSplit: true,
      children: cells.map((cell, c) => new TableCell({
        borders, width: { size: widths[c], type: WidthType.DXA },
        shading: r === 0 ? { fill: "DCE6F2", type: ShadingType.CLEAR, color: "auto" } : undefined,
        margins: { top: 30, bottom: 30, left: 80, right: 80 },
        children: [new Paragraph({ children: runs(r === 0 ? `**${cell}**` : String(cell), SMALL), spacing: { after: 0 } })],
      })),
    })),
  }));
  out.push(new Paragraph({ children: [], spacing: { after: 80 } }));
  return out;
}
function figure(file, widthIn, text) {
  const data = fs.readFileSync(path.join(DIR, file));
  // PNG size from the IHDR chunk, to keep the aspect ratio
  const w = data.readUInt32BE(16), h = data.readUInt32BE(20);
  const wpx = widthIn * 96;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 60, after: 20 },
      children: [new ImageRun({ type: "png", data, transformation: { width: wpx, height: wpx * h / w } })] }),
    caption(text),
  ];
}

// ---------------------------------------------------------------- numbers used in the text
const pred = N.predictions;
const single = (p) => pred.find((r) => r.nodes === 1 && r.cores === p && r.scenario.startsWith("single"));
const cluster = (bw, n) => pred.find((r) => r.scenario.startsWith("cluster") && r.bandwidth_MBps === bw && r.nodes === n);
const BW = Object.values(N.assumed.bandwidth_MBps); // [12.5, 37.5, 110]
const fullMin = S.baseline_full_s / 60;
const parseShare = S.baseline_parse_s / S.baseline_pass_s;
const T = F.targets;

// ---------------------------------------------------------------- document body
const body = [];

// Title page
body.push(
  new Paragraph({ spacing: { before: 1800, after: 200 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "Complex Computing Problem (CCP) — Part 1", font: FONT, size: 28, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 },
    children: [new TextRun({ text: "Problem Analysis and Design Report", font: FONT, size: 32, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 },
    children: [new TextRun({ text: "ShopPulse: Scalable and Fault-Tolerant Retail Event Analytics on a Commodity Spark Cluster", font: FONT, size: 26, italics: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: runs("Parallel and Distributed Computing (CS-426), BSCS-VII") }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: runs("Scenario: Scalable and Fault-Tolerant Data Processing on a Commodity Cluster") }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 500 }, children: runs("Domain A — Retail / POS analytics") }),
  ...table([
    ["Member", "Name", "Roll No", "Main responsibility"],
    ["M1", "Abdul Moaiz", "233507", "Baseline, parsing/cleaning, tests and correctness"],
    ["M2", "Abdullah Nadeem", "233577", "Spark job, partitioning/skew, cluster and fault tolerance"],
    ["M3", "Shah Abdullah", "233585", "Benchmarking, metrics, plots, dashboard, report"],
  ], [8, 26, 14, 52]),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 400, after: 60 }, children: runs("Submitted: 7 December 2026") }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: runs("Repository: https://github.com/igmoiiz/ShopPulse") }),
  new Paragraph({ children: [new PageBreak()] }),
);

// 1. Problem
body.push(H1("1. Problem Definition"));
body.push(P(`An online multi-category store logs every customer action (product **view**, add to **cart**, **purchase**). One month of this log is ${f2(F.oct_gb)} GB (${int(F.oct_rows)} events). The store needs a conversion funnel, cart-abandonment figures, sales trends, top sellers, products that are viewed but never bought, and bot-like sessions. Our measured single-core Python baseline needs **${f1(fullMin)} minutes and ${f1(S.baseline_full_peak_mb / 1024)} GB of RAM** for one month, a crash means starting again, and adding the November file (${f2(F.nov_gb)} GB) more than doubles the work. ShopPulse produces the same answers with Apache Spark on three ordinary laptops and keeps running if one laptop is lost.`));
body.push(...table([
  ["Item", "Decision"],
  ["Dataset", `Kaggle “eCommerce behavior data from multi category store” (M. Kechinov; licence on Kaggle: “Data files © Original Authors”). Primary file 2019-Oct.csv: ${f2(F.oct_gb)} GB, ${int(F.oct_rows)} rows; 2019-Nov.csv: ${f2(F.nov_gb)} GB, ${int(F.nov_rows)} rows. Users are numeric ids only (pseudonymous, no personal data).`],
  ["Input", "CSV lines: event_time, event_type, product_id, category_id, category_code, brand, price, user_id, user_session (nulls in category, brand, session)."],
  ["Outputs", "Eight sorted CSV tables with integer values only: funnel by category and by brand, hourly trends, per-product stats, cart abandonment (+ summary), bot sessions, run summary. A dashboard derives rates and percentages."],
  ["Correctness", "Parallel output must be **byte-identical** to the sequential baseline (integer counts, prices in integer cents, no floating point)."],
  ["Assumptions", "Every node holds an identical copy of the input at the same path (no HDFS); at most one worker fails per run; the master/driver laptop does not fail; clocks need not be synchronised; duplicate rows are kept (measured rate " + F.dup_rate + ")."],
], [16, 84], "Table 1. Problem summary"));

// 2. Targets
body.push(H1("2. Measurable Targets"));
body.push(P("Targets are derived from the profiling and prediction in Sections 3 and 7 (each is slightly below the predicted value to allow for model error). They are assessed in Part 3 with medians of five runs."));
body.push(...table([
  ["#", "Target", "Value", "Measured by"],
  ["T1", "Single node: speedup local[4] vs local[1]", `≥ ${T.single4}×`, "run_bench.py, 5 runs, median"],
  ["T2", "Strong scaling: 3 nodes vs 1 node, full October file", `≥ ${T.strong3}×`, "run_bench.py on cluster"],
  ["T3", "Execution time: full October file on 3 nodes", `≤ ${T.time3} min (baseline: ${f1(fullMin)} min)`, "total_s from the job"],
  ["T4", "Weak-scaling efficiency at 3 nodes (1/3, 2/3, 3/3 of the file)", `≥ ${T.weak3}%`, "make_subsets.py + run_bench.py"],
  ["T5", "Shuffle share of total time (3 nodes)", `≤ ${T.shuffle}%`, "Spark stage metrics (REST API)"],
  ["T6", "Skew: max/median task time after salting", "reduced by ≥ 50%", "stage metrics, before/after"],
  ["T7", "Worker killed mid-run", "finishes automatically; compare.py → IDENTICAL", "kill_worker.sh + compare.py"],
  ["T8", "Recovery overhead (T_fail − T_ok) / T_ok", `≤ ${T.recovery}%`, "median of 5 failure runs"],
], [5, 45, 25, 25], "Table 2. Performance, scalability and recovery targets"));

// 3. Profiling
body.push(H1("3. Sequential Prototype and Profiling"));
body.push(P(`The prototype (baseline/, standard library only) reads each line once, validates and cleans it, and updates eight dictionaries; per-session state is a 7-element list plus a set of carted products. It is verified against hand-computed answers for a 35-line test file containing malformed rows, nulls, duplicates, an abandoned cart and a bot session. Profiling used three inputs: a 1% sample (every 100th row), a 10% prefix subset (${int(F.subset_rows)} rows) and the full month. Each configuration had one untimed warm-up and five timed runs (median reported) on a Xeon E3-1270 v3 (4 cores / 8 threads, 32 GB RAM, SATA HDD).`));
body.push(...table([
  ["Run (median of 5 unless stated)", "Rows", "Total (s)", "Read + parse (s)", "Aggregate (s)", "Write (s)", "Peak RAM"],
  ["Baseline, 10% subset", int(F.subset_rows), f1(S.baseline_subset_s), f1(S.baseline_parse_s), f1(S.baseline_pass_s - S.baseline_parse_s), f2(S.baseline_write_s), `${int(S.baseline_subset_peak_mb)} MB`],
  ["Baseline, full October (1 run)", int(F.oct_rows), f1(S.baseline_full_s), "–", "–", "–", `${f1(S.baseline_full_peak_mb / 1024)} GB`],
  ["Spark local[1], 10% subset", int(F.subset_rows), f1(S.spark1_total_s), f1(S.spark1_read_clean_s), f1(S.spark1_analyses_s), f2(S.spark1_write_s), "–"],
  ["Spark local[2], 10% subset (pilot)", int(F.subset_rows), f1(S.spark2_total_s), "–", "–", "–", "–"],
], [28, 12, 10, 13, 13, 10, 14], "Table 3. Profiling results (raw data: results/timings.csv)"));
body.push(...figure("fig_profile.png", 6.0, "Figure 1. Where the time goes on the 10% subset (median of 5 runs)."));
body.push(P(`**Hotspots.** In the baseline, reading and parsing take ${pct(parseShare)} of the single pass and aggregation the rest; writing results is negligible. Function-level profiling (cProfile, 1% sample) puts the most time in ${F.hotspots}. Both hotspots are per-row and independent across rows, so they parallelise perfectly; the per-session dictionaries are the memory hotspot (${f1(S.baseline_full_peak_mb / 1024)} GB for one month).`));
body.push(P(`**Serial fraction.** With one Spark core, the sum of task run times is ${f1(S.spark1_compute_s)} s of ${f1(S.spark1_total_s)} s; the remaining **${f1(S.serial_s)} s** (query planning, job scheduling, collecting results, sorting and writing CSVs on the driver) cannot be parallelised, giving **f = ${f2(S.f_profile)}** on the 10% subset. Because this part is mostly fixed while task work grows with the data, f for the full month is estimated as **${f2(S.f_full)}**. A pilot local[2] run, however, reached only ${f2(S.pilot_speedup_2)}× (Karp–Flatt **e = ${f2(S.f_karp_flatt)}**): the summed task time rose from ${f1(S.spark1_compute_s)} s to ${f1(S.spark2_compute_s)} s, so each task ran **k = ${f2(S.k_task)}× slower** when two shared the machine (memory bandwidth, caches and JVM garbage collection). This contention, not serial code, is the main single-node overhead; it is built into the prediction (Section 7) and investigated in Part 2. Spark on one core is also slower than the baseline (task scheduling, building the cache, shuffle writes and nine separate result jobs), so speedups are reported against both.`));

// 4. Design
body.push(H1("4. Solution Design"));
body.push(H2("4.1 Decomposition and mapping"));
body.push(P(`We use **data decomposition**. The input file is split into byte ranges (43 splits of at most 128 MB for October); each split becomes one task that parses, cleans and **partially aggregates** its rows (map-side combine). Partial results are **shuffled by key** and merged by reduce tasks (48 shuffle partitions, 4× the 12 cores of the cluster). Analyses that need all events of one session (abandonment, bots) **hash-partition by user_session** once; the partitioned data is cached and reused by both. Final tables are small (below 50 000 rows), so they are collected to the driver, sorted and written as one CSV each.`));
body.push(...table([
  ["Level", "Unit of work", "Runs on", "Mechanism"],
  ["Distributed (inter-node)", "Task = one partition", "Executor on PC-1, PC-2, PC-3", "Spark standalone scheduler sends tasks over the LAN"],
  ["Shared memory (intra-node)", "Tasks of one executor", "4 task threads in one JVM per laptop", "Threads share the executor heap and cached blocks"],
  ["Driver (serial)", "Plan, schedule, collect, write", "PC-1", "Single Python + JVM process"],
], [22, 22, 28, 28], "Table 4. Mapping of work to threads and nodes"));
body.push(...figure("fig_architecture.png", 6.3, "Figure 2. Cluster architecture: one master/driver laptop and three executors (one per laptop)."));
body.push(...figure("fig_dataflow.png", 6.3, "Figure 3. Data flow of one run: narrow parse/clean, cached, then shuffles by analysis key and by session."));
body.push(H2("4.2 Communication"));
body.push(P(`Data never moves before the first stage: every laptop reads its splits from its own copy. Network traffic is (1) **shuffle blocks** between stages, (2) **task launch, status and heartbeat** messages, and (3) **collected results** (kilobytes). On the 10% subset the job shuffles **${f1(S.spark1_shuffle_MB)} MB** in total (measured from Spark's stage metrics), so about **${int(S.shuffle_full_MB)} MB** is expected for the full month. Shuffle volume is kept small by map-side partial aggregation, by caching the cleaned rows once, and by repartitioning by session only once for two analyses.`));
body.push(H2("4.3 Synchronisation"));
body.push(P("Tasks share no mutable state: each produces its own output partition, so no locks are needed. The only synchronisation points are **stage boundaries** (a shuffle stage starts when all map outputs exist) and the driver's **collect**, which waits for the final stage. Counters that must cross tasks use Spark **accumulators** read on the driver after an action; Part 2 demonstrates the race-like bug of updating a driver-side variable inside tasks and its fix. The output files are written only by the driver after every stage has succeeded."));
body.push(H2("4.4 Load balancing"));
body.push(P(`Many more partitions than cores plus Spark's dynamic scheduling (a free core pulls the next task) let faster laptops do more tasks, which absorbs the different laptop speeds. Two skew sources exist: dominant keys in the funnel (category “unknown”) and very long bot sessions in the session stage. Part 2 measures the max/median task time and applies **salting** (key + hash(session) mod K, aggregate, then merge), compared with Spark's adaptive execution (AQE), which is otherwise disabled so that its automatic re-partitioning does not hide what we measure.`));

// 5. Fault tolerance
body.push(H1("5. Fault Tolerance"));
body.push(...table([
  ["Aspect", "Design"],
  ["Failure model", "Crash-stop of one worker laptop or its executor at any time during a run (process killed or machine switched off). A worker cut off by the network is treated as crashed. The master/driver (PC-1) is assumed reliable; no Byzantine faults."],
  ["Detection", "A killed executor closes its connection and is reported at once; otherwise the driver misses executor heartbeats (every 10 s, timeout spark.network.timeout = 120 s) and the master misses worker heartbeats (spark.worker.timeout = 60 s)."],
  ["Recovery", "Task reassignment: tasks of the lost executor are rerun on the surviving executors (up to spark.task.maxFailures = 4 attempts). Lost shuffle output causes a fetch failure; Spark resubmits the parent stage and recomputes only the missing partitions from **lineage**, re-reading the input from the surviving nodes' local copies. Lost cached partitions are recomputed the same way."],
  ["Consistency", "Tasks are deterministic and side-effect free, and all values are integers, so a re-executed task gives exactly the same partial result and the order of merging does not matter. The driver writes outputs only after the whole job succeeds, so there are no partial or duplicated files. Each failure run is checked with compare.py against the baseline (must print IDENTICAL)."],
  ["Overhead", "No checkpointing or replication, so a failure-free run pays nothing; a failure costs the recomputation of lost work plus the detection delay. Target T8 bounds it at ≤ " + T.recovery + "% of the failure-free time."],
], [16, 84], "Table 5. Failure model, detection, recovery and consistency"));

// 6. Alternatives
body.push(H1("6. Candidate Designs"));
body.push(...table([
  ["Criterion", "A. MPI master/worker (C++)", "B. Spark, hash by session (selected)", "C. Spark, partition by time"],
  ["Fault tolerance", "Standard MPI aborts the whole job when a process fails; would need hand-written checkpoint/restart", "Built-in task retry and lineage recomputation", "Same as B"],
  ["Session correctness", "Hand-written all-to-all exchange by session key", "One hash shuffle puts every session in one partition", `Sessions crossing a boundary are split: ${F.cross_hour_pct} of sessions span more than one hour and ${F.cross_date_pct} more than one date (10% subset), so extra merge logic is needed`],
  ["Load balance", "Static, manual", "Many partitions, dynamic scheduling, salting", "Balanced by time, but busy hours are skewed"],
  ["Effort / risk", "High (parsing, shuffle, recovery by hand)", "Low–medium", "Medium"],
], [16, 26, 29, 29], "Table 6. Comparison of candidate designs"));
body.push(P(`Design B is selected: it meets the fault-tolerance requirement without custom recovery code, gives correct per-session results with one shuffle, and its correctness has already been demonstrated (Spark output is byte-identical to the baseline on the 35-line test file under hash, range and no session partitioning, and on the 1% sample). Its costs, the single-core overhead and task contention (Section 3) and the shuffle traffic, are measured and bounded by targets T1–T5.`));

// 7. Prediction
body.push(H1("7. Performance Prediction"));
body.push(P(`**Amdahl (fixed size).** S(p) = 1 / (f + (1 − f)/p). With f = ${f2(S.f_profile)} alone, 4 threads would give ${f2(1 / (S.f_profile + (1 - S.f_profile) / 4))}×. Adding the measured task slowdown, T(p) = T_serial + k·W/p, gives the prediction we use: **${f2(single(2).speedup)}× at 2 and ${f2(single(4).speedup)}× at 4 threads** (k = ${f2(S.k_task)} measured at 2 threads is assumed to hold at 4; Part 2 checks this). 8 threads are hyper-threads on 4 physical cores, so no further gain is predicted. For the full month (f = ${f2(S.f_full)}) the 12-core Amdahl limit is ${f2(S.amdahl_full_12)}×; contention and communication keep the real value far lower.`));
body.push(P(`**Gustafson (scaled size).** S(N) = N − f(N − 1). When the data grows with the number of nodes (weak scaling), f = ${f2(S.f_full)} gives a scaled speedup of ${f2(S.gustafson_3)}× at 3 nodes in the absence of communication; Table 7 adds the shuffle cost, which grows with both data and nodes.`));
body.push(P(`**Communication model.** For each shuffle T_comm = n_blocks·α + B_remote·β, where B_remote = B·(N − 1)/N is the share of shuffled bytes that leaves its node and β = 1/bandwidth (α is negligible for our tens of large blocks). The cluster time is T(N) = T_serial + k·W/(4N) + T_comm(N), with T_serial = ${f1(S.serial_s)} s, W = ${int(S.t1_full_pred_s - S.serial_s)} s of one-core task work and B ≈ ${int(S.shuffle_full_MB)} MB for the full month (both 10 × the measured subset values, since row counts are exactly 10×). LAN bandwidth and 4 cores per laptop are **assumptions** until measured in Part 3, so three network scenarios are shown.`));
body.push(...table([
  ["Scenario (assumed bandwidth)", "1 node", "2 nodes", "3 nodes", "Strong speedup 3 vs 1", "Shuffle share (3)", "Weak eff. (3)"],
  ...Object.entries(N.assumed.bandwidth_MBps).map(([name, bw]) => [
    `${name}, ${bw} MB/s`, `${f1(cluster(bw, 1).predicted_s)} s`, `${f1(cluster(bw, 2).predicted_s)} s`,
    `${f1(cluster(bw, 3).predicted_s)} s`, `${f2(cluster(bw, 3).speedup)}×`, pct(cluster(bw, 3).shuffle_share), pct(cluster(bw, 3).weak_eff)]),
], [28, 11, 11, 11, 14, 12, 13], `Table 7. Predicted full-month run times (baseline measured: ${f1(S.baseline_full_s)} s)`));
body.push(...figure("fig_prediction.png", 6.3, "Figure 4. Predicted speedup: (a) threads on one node, (b) nodes for three network scenarios."));
body.push(P(`The model shows the main design risk: on a phone hotspot, half of the 3-node run would be shuffle traffic and the speedup only ${f2(cluster(BW[0], 3).speedup)}×, so the cluster will use a dedicated router (5 GHz or Ethernet). Targets T1–T5 are set slightly below the router-scenario predictions; there, 3 nodes are predicted to finish the month in ${f1(cluster(BW[1], 3).predicted_s)} s, ${f1(S.baseline_full_s / cluster(BW[1], 3).predicted_s)}× faster than the sequential baseline.`));

// 8. Plans
body.push(H1("8. Test Plan, Experiment Plan and Work Plan"));
body.push(...table([
  ["Test", "Data", "Pass condition"],
  ["test_baseline.py (18 tests)", "tests/data/tiny.csv (35 hand-checked lines)", "Equals hand-computed tests/expected/ byte for byte; rule edge cases"],
  ["test_spark.py (27 tests)", "tiny.csv, Spark local[2], hash / range / none", "Equals tests/expected/ for every partitioning strategy"],
  ["test_equivalence.py", "1% sample (424,488 rows)", "Baseline output dir == Spark output dir"],
  ["Full-run and failure-run checks", "Full October file on the cluster", "compare.py prints IDENTICAL (also after a worker is killed)"],
], [27, 33, 40], "Table 8. Test plan (all tests already pass)"));
body.push(...table([
  ["Experiment (part)", "Configurations", "Metric"],
  ["Thread scaling (P2)", "local[1, 2, 4, 8], 10% subset and full file", "Speedup vs local[1] and vs baseline, efficiency"],
  ["Partitioning strategies (P2)", "none / hash / range; shuffle partitions 8–400", "Time, max/median task time"],
  ["Race demo (P2)", "Driver variable vs accumulator in foreach", "Wrong vs correct count"],
  ["Python UDF vs built-in (P2)", "Cleaning step both ways, local[1..8]", "Time, explanation of serialisation"],
  ["Skew and salting (P2)", "K = 1, 4, 16; AQE off/on", "Max/median task time (T6)"],
  ["Strong / weak scaling (P3)", "1, 2, 3 nodes; full file; 1/3, 2/3, 3/3 subsets", "Speedup, efficiency, Karp–Flatt (T2–T4)"],
  ["Compute vs communication (P3)", "Every cluster run", "Task time vs shuffle wait/write time and bytes (T5)"],
  ["Fault tolerance (P3)", "Kill PC-2 worker at ~50% of the session stage", "Recovery overhead, IDENTICAL output (T7–T8)"],
], [28, 40, 32], "Table 9. Experiment plan (each configuration: 1 warm-up + 5 runs, median)"));
body.push(...table([
  ["Dates", "Work", "Owner"],
  ["30 Nov – 7 Dec", "Design, baseline, Spark job, tests, profiling, this report; design review", "All"],
  ["8 – 14 Dec", "Thread scaling, partitioning, race demo, UDF vs built-in, skew/salting; progress report", "M1: race, UDF · M2: partitioning, skew · M3: benchmarks, metrics, plots"],
  ["15 – 21 Dec", "3-laptop cluster, strong/weak scaling, fault runs, dashboard, final report, demo", "M2: cluster, faults · M3: scaling, dashboard · M1: correctness, report"],
], [16, 50, 34], "Table 10. Work plan and division of work (Git history records contributions)"));

// References
body.push(H1("References and Acknowledgements"));
[
  "P. Pacheco and M. Malensek, An Introduction to Parallel Programming, 2nd ed., Morgan Kaufmann, 2021.",
  "A. Grama, A. Gupta, G. Karypis and V. Kumar, Introduction to Parallel Computing, 2nd ed., Addison-Wesley, 2003.",
  "M. Kleppmann and C. Riccomini, Designing Data-Intensive Applications, 2nd ed., O'Reilly, 2026.",
  "Apache Spark 4.3 documentation (configuration, standalone mode, monitoring REST API). https://spark.apache.org/docs/latest/",
  "M. Kechinov, eCommerce behavior data from multi category store, Kaggle. https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store",
].forEach((r, i) => body.push(P(`[${i + 1}] ${r}`, { size: SMALL, after: 30, align: AlignmentType.LEFT })));
body.push(P("Software: Apache Spark / PySpark 4.3.0 (Apache License 2.0), OpenJDK 21, Python 3.14, pytest, matplotlib. AI tools: Claude (Anthropic), used through Claude Code for planning, code assistance and drafting this report; all members reviewed the code and text and can explain them. All numbers in this report were produced by the scripts in the repository (results/timings.csv, report/part1/predict.py).", { size: SMALL, align: AlignmentType.LEFT }));

// ---------------------------------------------------------------- document
const doc = new Document({
  creator: "ShopPulse team", title: "CCP Part 1 Design Report — ShopPulse",
  styles: {
    default: { document: { run: { font: FONT, size: BODY } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 26, bold: true }, paragraph: { spacing: { before: 180, after: 80 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 24, bold: true, italics: true }, paragraph: { spacing: { before: 100, after: 40 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 400, hanging: 220 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } }, titlePage: true },
    footers: {
      default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: SMALL })] })] }),
      first: new Footer({ children: [] }),
    },
    children: body,
  }],
});
Packer.toBuffer(doc).then((buf) => {
  const out = path.join(DIR, "CCP_Part1_Design_Report.docx");
  fs.writeFileSync(out, buf);
  console.log("wrote", out);
});
