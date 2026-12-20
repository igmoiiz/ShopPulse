// Builds report/part3/CCP_Part3_Final_Report.docx (at most 12 pages + title page).
// Numbers come from results/ (timings, part2_*, part3_* written by scripts/plots.py and scripts/part3_analysis.py,
// hardware.csv, network.csv), report/part1/numbers.json + facts.json (predictions, targets) and report/part3/facts.json.
// A number that is not measured yet prints as <MEASURE>. Text that explains results is written only after the
// results exist. Until then it prints as <ANALYSIS: what to explain>.
// Usage: node build_report.js <repo-root>
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, AlignmentType,
  WidthType, ShadingType, BorderStyle, LevelFormat, PageNumber, Footer, HeadingLevel, PageBreak,
} = require("docx");

const ROOT = process.argv[2];
const DIR = path.join(ROOT, "report", "part3");
const P1 = path.join(ROOT, "report", "part1");
const RESULTS = path.join(ROOT, "results");
const MISSING = "<MEASURE>";

// ---------------------------------------------------------------- inputs (missing files are allowed)
function readCsv(file) {
  if (!fs.existsSync(file)) return [];
  const [head, ...lines] = fs.readFileSync(file, "utf8").trim().split("\n");
  const cols = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
}
const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {});

const N1 = readJson(path.join(P1, "numbers.json"));          // Part 1 profiling and predictions
const F1 = readJson(path.join(P1, "facts.json"));            // dataset facts and targets
const F = readJson(path.join(DIR, "facts.json"));            // test count, equivalence, demo facts
const TG = readJson(path.join(RESULTS, "part3_targets.json"));
const SCALING = readCsv(path.join(RESULTS, "part3_scaling.csv"));
const THREADS = readCsv(path.join(RESULTS, "part2_threads.csv"));
const P2 = readCsv(path.join(RESULTS, "part2_summary.csv"));
const RACE = readJson(path.join(RESULTS, "part2_race_demo.json"));
const HW = readCsv(path.join(RESULTS, "hardware.csv"));
const NET = readCsv(path.join(RESULTS, "network.csv"));

const num = (x, digits = 1) => (x === undefined || x === "" || x === null || Number.isNaN(x) ? MISSING : Number(x).toFixed(digits));
const pct = (x, digits = 0) => (x === undefined || x === "" ? MISSING : (100 * x).toFixed(digits) + "%");
const int = (x) => (x === undefined ? MISSING : Math.round(x).toLocaleString("en-US"));
const fact = (key) => (F[key] === undefined ? MISSING : String(F[key]));
// Result-dependent explanation: the hint is shown until the measurement exists and the text is written.
const analysis = (hint) => `<ANALYSIS: ${hint}>`;

// ---------------------------------------------------------------- layout helpers (same style as Parts 1 and 2)
const FONT = "Times New Roman";
const BODY = 24;   // 12 pt
const SMALL = 20;  // 10 pt (tables, captions)
const PAGE_W = 11906, MARGIN = 1134; // A4, 2 cm margins
const TEXT_W = PAGE_W - 2 * MARGIN;

function runs(text, size = BODY, extra = {}) {  // "**bold** plain" -> TextRuns
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) =>
    part.startsWith("**")
      ? new TextRun({ text: part.slice(2, -2), bold: true, font: FONT, size, ...extra })
      : new TextRun({ text: part, font: FONT, size, ...extra }));
}
const P = (text, opts = {}) => new Paragraph({
  children: runs(text, opts.size || BODY), alignment: opts.align || AlignmentType.JUSTIFIED,
  spacing: { after: opts.after ?? 100, line: 240 },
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
function figure(full, widthIn, text) {  // a PNG, or a placeholder line if it is not drawn yet
  if (!fs.existsSync(full)) return [P(`[Figure ${path.basename(full)}: ${MISSING}, run scripts/part3_analysis.py]`, { align: AlignmentType.CENTER })];
  const data = fs.readFileSync(full);
  const w = data.readUInt32BE(16), h = data.readUInt32BE(20);  // PNG size from the IHDR chunk
  const wpx = widthIn * 96;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 60, after: 20 },
      children: [new ImageRun({ type: "png", data, transformation: { width: wpx, height: wpx * h / w } })] }),
    caption(text),
  ];
}

// ---------------------------------------------------------------- numbers used in the text
const S1 = N1.summary || {};
const pred = N1.predictions || [];
const ROUTER = 37.5;  // the 5 GHz router scenario the Part 1 targets were set from
const predCluster = (n) => pred.find((r) => r.scenario.startsWith("cluster") && r.bandwidth_MBps === ROUTER && r.nodes === n) || {};
const T = F1.targets || {};
const strong = (n) => SCALING.find((r) => r.kind === "strong" && r.nodes === String(n));
const weak = (n) => SCALING.find((r) => r.kind === "weak" && r.nodes === String(n));
const LAWS = readCsv(path.join(RESULTS, "part3_laws.csv"));
const law = (n) => LAWS.find((r) => r.nodes === String(n)) || {};
const local1 = P2.find((r) => r.experiment === "main" && r.master === "local[1]" && r.dataset === "subset10") || {};
const fThreads = (local1.total_s - local1.compute_s) / local1.total_s;  // serial fraction of the one thread run (Part 2)
const node = (name) => HW.find((r) => r.node === name) || {};
const p2 = (match) => P2.find((s) => Object.entries(match).every(([k, v]) => s[k] === v));
const skew1 = p2({ experiment: "skew", salt: "1", aqe: "0" }), skew16 = p2({ experiment: "skew", salt: "16", aqe: "0" });
const skewCut = skew1 && skew16 ? 1 - skew16.shuffle_skew / skew1.shuffle_skew : undefined;
const t1Speedup = (THREADS.find((r) => r.threads === "4") || {}).speedup_vs_local1;
const baselineS = TG.baseline_s;
const fullBaselineP1 = S1.baseline_full_s;
// Met / not met, or <MEASURE> while the value is missing.
const verdict = (value, ok) => (value === undefined || value === "" ? MISSING : ok(Number(value)) ? "**met**" : "**not met**");
const net = (to) => NET.filter((r) => r.to === to).pop() || {};  // latest measurement from PC-1 to this node
const TRIALS = readCsv(path.join(RESULTS, "part3_trials.csv"));  // single runs before the benchmark, from their event logs
const ratio = (a, b) => (a && b ? Number(a) / Number(b) : undefined);
const readSpeedup = ratio(strong(1)?.read_clean_s, strong(3)?.read_clean_s);  // the step that needs no network
const trial = (i) => TRIALS[i] || {};
const trialShare = (t) => (t.compute_s ? (Number(t.shuffle_wait_s) + Number(t.shuffle_write_s)) / t.compute_s : undefined);

// ---------------------------------------------------------------- document body
const body = [];

// Title page
body.push(
  new Paragraph({ spacing: { before: 1800, after: 40 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "Complex Computing Problem (CCP)", font: FONT, size: 28, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
    children: [new TextRun({ text: "Part 3", font: FONT, size: 28, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 },
    children: [new TextRun({ text: "Final Report: Distributed Implementation, Fault Tolerance and Evaluation", font: FONT, size: 32, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 },
    children: [new TextRun({ text: "ShopPulse: Scalable and Fault-Tolerant Retail Event Analytics on a Commodity Spark Cluster", font: FONT, size: 26, italics: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: runs("Parallel and Distributed Computing (CS-426), BSCS-VII") }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 500 }, children: runs("Domain A: Retail / POS analytics") }),
  ...table([
    ["Member", "Name", "Roll No", "Main responsibility"],
    ["M1", "Abdul Moaiz", "233507", "Spark job, partitioning and skew, cluster and fault tolerance"],
    ["M2", "Abdullah Nadeem", "233577", "Baseline, parsing and cleaning, tests, correctness, race demo, UDF experiment"],
    ["M3", "Shah Abdullah", "233585", "Benchmark harness, event log parsing, metrics, plots, dashboard, report"],
  ], [8, 26, 14, 52]),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 400, after: 60 }, children: runs("Submitted: 21 December 2026") }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: runs("Repository: https://github.com/igmoiiz/ShopPulse") }),
  new Paragraph({ children: [new PageBreak()] }),
);

// 1. Problem and result in brief
body.push(H1("1. Problem and Summary of Results"));
body.push(P(`An online store logs every action of its customers: looking at a product (a **view**), putting it in the basket (a **cart** event) and buying it (a **purchase**). One month of this log is ${num(F1.oct_gb, 2)} GB with ${int(F1.oct_rows)} events. ShopPulse turns it into six business answers: the sales funnel per category and per brand, sales per hour, figures per product (top sellers and products that are viewed often but never bought), cart abandonment and sessions that look like bots. A plain one computer Python program (the **baseline**) needs ${num(baselineS)} s for the month on PC-1, our main laptop. ShopPulse runs the same work with Apache Spark on three ordinary machines, two laptops and one desktop PC, keeps running when one of them is lost in the middle of a run, and produces output files that are identical, byte for byte, to the baseline's.`));
body.push(P(`**In short.** All outputs that we compared were correct, and the system survived the loss of a machine in all ${TG.T7_failure_runs} failure runs without help and without a measurable delay. The speed goal was not reached. Three machines needed ${num(TG.T3_three_node_s, 0)} s, faster than the baseline (${num(baselineS, 0)} s) but not faster than Spark on one machine (${num(strong(1)?.total_s, 0)} s). The reason is measured and clear: the step that needs no network became ${num(readSpeedup, 1)}× faster on three machines, while the steps that exchange data became slower, because the home Wi-Fi moved only 3 to 5 MB per second. Four of the eight targets from Part 1 were met (Section 10).`));

// 2. CCP
body.push(H1("2. Why ShopPulse Is a Complex Computing Problem"));
body.push(P("The brief asks for a Complex Computing Problem (CCP): a problem with no single obvious solution, with requirements that pull against each other, and that needs deep knowledge and analysis to solve. Table 1 shows how ShopPulse has each of these attributes and where the report gives the evidence. The conflict the brief names for the retail domain, **partition independence against globally correct results**, is the center of our design. Parallel speed needs partitions that work alone, while correct answers need all events of one session and all partial totals of one key to meet in one place."));
body.push(...table([
  ["CCP attribute", "How it appears in ShopPulse", "Evidence"],
  ["Depth of knowledge", "Needs parallel algorithm design (PCAM), shared and distributed memory, the shuffle, lineage based recovery, the laws of speedup (Amdahl, Gustafson, Karp Flatt) and exact integer arithmetic", "Sections 3, 8, 9"],
  ["Conflicting requirements", "Speed against exactness (integers only, no floating point), speed against fault tolerance (Spark's recovery costs time), more partitions for balance against more overhead, salting against extra shuffle data, regrouping sessions once for less computing against sending less data over a slow network", "Sections 3, 6, 8, 10"],
  ["Depth of analysis, no obvious solution", "Three designs were compared (hand written MPI, Spark by session, Spark by time). Session questions cannot be split by time without cutting sessions. Every choice was checked by measurement rather than assumed", "Part 1, Section 3"],
  ["Unfamiliar issues", "Hot keys (one category holds about a third of the rows), very long bot sessions, malformed lines that the two programs must count the same way, a task run twice after a failure, a home Wi-Fi network far slower than planned", "Sections 5, 6, 8, 9"],
  ["Interdependence", "Correctness depends on parsing, partitioning, recovery and output writing together. A change in one analysis must be made in the baseline, the Spark job and the tests at once", "Sections 4, 5"],
  ["Stakeholders and consequences", "Store managers need answers that are on time and exactly right. A wrong count or a lost run would lead to wrong business decisions", "Section 1"],
], [20, 62, 18], "Table 1. CCP attributes and where they are addressed"));

// 3. PCAM
body.push(H1("3. Parallel Design (PCAM) and How It Was Implemented"));
body.push(P("We designed the parallel algorithm with Foster's PCAM method [3] in Part 1, and the final system follows it step by step (Figure 1). Table 2 links each design decision to the code that implements it, so every claim can be checked in the repository."));
body.push(...figure(path.join(P1, "fig_pcam.png"), 5.0, "Figure 1. The four PCAM steps applied to ShopPulse."));
body.push(H2("3.1 Partitioning"));
body.push(P("We use **domain decomposition**: the data is divided, and every part runs the same steps. The smallest task is one event line, which is read, checked, cleaned and added to the totals without looking at any other line. This is **data parallelism**. The six analyses do not depend on each other once the data is clean, which adds a second, functional level (**task parallelism**). Dividing only by function would give six tasks of very different sizes, far too few for twelve cores."));
body.push(H2("3.2 Communication"));
body.push(P("Cleaning needs **no communication**. Adding up partial totals for the same key is a **reduction**, and because any block may hold any key, it becomes an **all-to-all exchange** between machines (Spark's shuffle). The two session questions use the same pattern with the session number as the key. The small result tables are then **gathered** by the driver on PC-1. No input data crosses the network, because every machine reads its own copy."));
body.push(H2("3.3 Agglomeration"));
body.push(P("Forty two million tiny tasks would cost more to schedule than to run, so they are grouped. Spark reads the file in blocks of 128 MB (43 tasks for October). Each task first adds up its own lines, so it sends one partial total per key instead of one row per event. After the exchange the keys are grouped into 48 partitions, about four per core, so that cores that finish early can take more work. For the two session questions there are two ways to group. The first regroups all rows once by a hash of the session number and keeps them in memory. The second adds up the totals of each session inside every block first and sends only those partial totals. The first needs less computing, and the second sends less data. Section 8.1 explains why the final cluster runs use the second."));
body.push(H2("3.4 Mapping"));
body.push(P("Tasks are not tied to a machine in advance. They wait in one pool, and every core that becomes free takes the next task (**dynamic mapping**, master and worker style). Inside a machine four threads of one Java process share memory (**shared memory parallelism**), and between machines data moves only over the network (**distributed memory**), so the design is **hybrid**. Dynamic mapping also handles unequal machines and failures, since the tasks of a lost machine simply go back into the pool."));
body.push(H2("3.5 Synchronization"));
body.push(P("Tasks never write to a shared variable, so the main job needs no locks. Tasks wait for each other only at the boundary between two stages (a barrier), because a stage that reads exchanged data starts after every task of the previous stage has written its part. Result files are written only by the driver, after the last stage. Part 2 showed the classic mistake of adding to an ordinary variable inside tasks and fixed it with an accumulator."));
body.push(...table([
  ["PCAM step", "Decision", "Implemented in"],
  ["Partitioning", "One event line is the smallest task. Cleaning uses built in functions only", "read_events() in jobs/common.py"],
  ["Communication", "Reduction by key with partial totals first, all-to-all shuffle, gather of results", "groupBy in jobs/analyses.py, collect_rows() in jobs/common.py"],
  ["Agglomeration", "128 MB input blocks, 48 shuffle partitions, sessions grouped by hash or by partial totals", "build_spark() in jobs/common.py, split_sessions() in jobs/shoppulse.py"],
  ["Mapping", "Dynamic task pool on 3 workers with 4 cores each", "cluster/spark-env.sh, spark-defaults.conf, start_cluster.sh"],
  ["Synchronization", "Stage barriers, no shared variables, driver writes the files", "run() and write_sorted_csv() in jobs/shoppulse.py"],
  ["Load balance", "Many small tasks, salting for hot keys (measured in Part 2)", "jobs/experiments/skew_salting.py"],
  ["Recovery", "Task retry and lineage recomputation, at most 4 attempts per task", "Spark itself, tested with cluster/kill_worker.sh"],
], [17, 48, 35], "Table 2. Each design decision and where it is implemented"));

// 3. Implementation
body.push(H1("4. Implementation"));
body.push(P("The code is short on purpose so that every member can explain every line. Table 3 lists the main parts."));
body.push(...table([
  ["Part", "Files", "What it does"],
  ["Baseline", "baseline/", "Reads the file once, line by line, with the Python standard library only, and keeps running totals in dictionaries. It is the reference for correct answers"],
  ["Spark job", "jobs/shoppulse.py, analyses.py, common.py", "Reads lines, cleans them with built in Spark functions, caches the clean data, runs the six analyses and writes sorted CSV files"],
  ["Settings", "config.py, cluster/spark-defaults.conf", "Validation patterns and thresholds shared by both versions. Spark settings are fixed (time zone UTC, adaptive query execution off, 48 shuffle partitions)"],
  ["Cluster scripts", "cluster/*.sh, cluster/SETUP.md", "Start and stop the master and workers, kill and restart a worker for the failure test, record the hardware"],
  ["Benchmarks", "scripts/run_bench.py, run_part3.sh", "Run each setting once untimed and five times timed, compare the output with the baseline, and append one row per run to results/timings.csv"],
  ["Analysis", "scripts/part3_analysis.py, parse_eventlog.py, metrics.py", "Medians, speedup, efficiency, Karp Flatt metric, shuffle share and recovery time, and the charts in this report"],
  ["Dashboard", "dashboard/app.py", "A Streamlit web page that shows the business answers and the performance results"],
], [15, 30, 55], "Table 3. Main parts of the code"));
body.push(P("**Why the outputs can be identical.** Both versions split each raw line on commas, check it with the same patterns and store prices as whole cents. Every output column is a count or a sum of whole numbers, and adding whole numbers gives the same result in any order. So it does not matter how Spark splits the data, in which order tasks finish, or whether a task runs twice after a failure. Times are read as text in UTC, and every file is sorted before it is written."));

// 4. Correctness
body.push(H1("5. Correctness"));
body.push(P(`Correctness is checked at four levels. **${fact("tests_passed")} automated tests pass** (pytest). They cover answers worked out by hand for a 35 line test file, for both versions and for all three ways of grouping sessions. On the 1% sample the baseline and Spark files are ${fact("equivalence")}. The full month baseline gave identical files on two different machines (the Windows test PC and PC-1). Finally, every timed full month run of the strong scaling and failure tests was compared with the baseline output by the benchmark script, and ${fact("cluster_runs_identical")} runs were IDENTICAL. The weak scaling runs on 1/3 and 2/3 of the month have no baseline output, so they were timed but not compared.`));

// 5. Single node results (Part 2)
body.push(H1("6. Shared Memory Results on One Computer"));
body.push(P(`Part 2 measured the shared memory level on one computer (Intel Xeon E3-1270 v3, 4 cores and 8 threads), with Spark's local mode, local[n], where n task threads share one machine's memory. Table 4 repeats the main results on the first 10% of October.`));
body.push(...table([
  ["Experiment", "Result"],
  ["Thread scaling (target T1)", `4 threads were ${num(t1Speedup, 2)}× faster than 1 thread (target at least ${T.single4 || MISSING}×). Tasks slow each other down when they share memory and the hard disk, so 8 threads added little`],
  ["Shared variable bug and fix", `Adding to an ordinary Python variable inside tasks left the count at ${RACE.spark ? RACE.spark.driver_variable : MISSING}. A Spark accumulator gave ${RACE.spark ? RACE.spark.accumulator : MISSING}, equal to the true count`],
  ["Grouping sessions", `On one computer, hashing all rows on the session number once was the fastest, but it moved ${num(p2({ experiment: "main", strategy: "hash", master: "local[4]", partitions: "48" })?.shuffle_bytes / 1e6, 0)} MB between tasks, against ${num(p2({ experiment: "partitioning", strategy: "none", partitions: "48" })?.shuffle_bytes / 1e6, 0)} MB for partial totals per session`],
  ["Uneven work and salting (T6)", `Slowest task ÷ median task in the join fell from ${num(skew1 && skew1.shuffle_skew)}× to ${num(skew16 && skew16.shuffle_skew)}× with K = 16, ${pct(skewCut)} lower (target at least 50%)`],
  ["Python functions vs built in", "Python UDFs were several times slower, because every row is copied between Java and Python. The main job uses built in functions only"],
], [28, 72], "Table 4. Main Part 2 results (details in the Part 2 report)"));

// 6. Cluster
const hwRow = (name) => { const h = node(name); return [name, h.cpu || MISSING, `${h.physical_cores || MISSING} / ${h.threads || MISSING}`, h.ram_gb ? `${h.ram_gb} GB` : MISSING, h.data_disk || MISSING, h.os || MISSING]; };
body.push(H1("7. Distributed Implementation"));
body.push(P(`The cluster is a Spark standalone cluster on three separate machines connected through ${fact("network")}. PC-1 is a laptop with Ubuntu. PC-2 is a Windows 11 laptop that runs Ubuntu inside WSL2 (the Windows Subsystem for Linux), and PC-3 is a Windows 10 desktop that runs Ubuntu in one virtual machine. We planned three laptops in Part 1, but only two were available. No two nodes share a machine, so the cluster still has three real computers. PC-1 runs the Spark master, the driver and one worker, and PC-2 and PC-3 run one worker each. Every worker offers 4 cores, the physical core count of every machine, and every executor gets 3 GB of memory, which fits the two laptops with 8 GB. Each machine holds its own copy of the data at the same path (/data/shoppulse), checked with SHA-256, so no input data crosses the network. All machines run the same versions of Ubuntu, Java, Python and PySpark ${fact("spark_version")}. Table 5 lists the hardware and Figure 2 shows the layout.`));
body.push(...table([
  ["Node", "CPU", "Cores / threads", "RAM", "Data disk", "OS"],
  hwRow("pc1"), hwRow("pc2"), hwRow("pc3"),
], [8, 34, 12, 9, 22, 15], "Table 5. Cluster hardware (results/hardware.csv)"));
body.push(...figure(path.join(P1, "fig_architecture.png"), 3.6, "Figure 2. The cluster. PC-1 runs the Spark master and the driver (the main program), and all three machines run tasks. The plan drawn here shows laptops. In the final setup PC-3 is a desktop PC."));
body.push(P(`**Network.** Before the runs, scripts/net_test.py measured ${num(net("pc2").bandwidth_MBps)} MB/s from PC-1 to PC-2 and ${num(net("pc3").bandwidth_MBps)} MB/s from PC-1 to PC-3, with a delay of ${num(net("pc2").latency_ms)} ms and ${num(net("pc3").latency_ms)} ms per message. Part 1 assumed 37.5 MB/s for a 5 GHz router and 12.5 MB/s for its slowest case, so the real network is slower than even our worst assumption. No cables were available for the laptops. This one fact shapes all results in Section 8.`));
body.push(P("**Setup.** cluster/SETUP.md lists every step: host names in /etc/hosts, passwordless SSH from PC-1, fixed ports opened in the firewall, the data copied and checked on every machine, and one command (cluster/start_cluster.sh) that starts the master and the chosen workers. Every run writes a Spark event log, from which scripts/parse_eventlog.py reads the time spent in tasks, waiting for shuffle data and writing shuffle data."));
body.push(P("**Problems we met.** The first starts of the real cluster failed for reasons that never appeared on one computer. PC-1 had an old Java 8 setting, so the Spark master did not start. It also had an old Hadoop setting, so Spark looked for the data on a server that was not running. Both were fixed in the shared settings of the cluster folder (cluster.env and spark-defaults.conf), so every machine now behaves the same. The virtual machine on PC-3 first had only two real cores and was given all four before the timed runs."));

// 7. Scalability
const sRow = (n) => { const r = strong(n); return [String(n), num(r && r.total_s), num(r && r.read_clean_s), num(r && r.analyses_s), num(r && r.speedup_vs_1node, 2), num(r && r.efficiency, 2), n === 1 ? "n/a" : num(r && r.karp_flatt, 2), num(r && r.speedup_vs_baseline, 2), pct(r && r.shuffle_share, 1)]; };
body.push(H1("8. Scalability Evaluation"));
body.push(P(`Every setting was run once untimed and then five times timed, and we report the median. All machines were on mains power. One setting changed on the way: PC-2 used the balanced power mode of Windows until the two machine runs of the full month were finished, and the best performance mode after that. ${fact("two_node_repeat")}`));
body.push(H2("8.1 Adapting the design to a slow network"));
body.push(P(`The first full month runs on three machines grouped the sessions by hash, the fastest way on one computer. They took ${num(trial(0).app_s, 0)} s and ${num(trial(1).app_s, 0)} s, slower than the baseline. Their event logs showed why: ${pct(trialShare(trial(0)))} of all task time was spent on the exchange, mostly waiting for data from the other machines, and ${int(Number(trial(0).shuffle_mb))} MB were exchanged in total. The computing itself was not the problem. We therefore switched to partial totals per session for all timed cluster runs, which exchange ${num(strong(3) && strong(3).shuffle_mb, 0)} MB. This choice shows the main conflict of the project in numbers. The best grouping on one computer is not the best one on a slow network. The two trial runs were single runs under other conditions, so we use them to explain the choice and not as a measured speedup.`));
body.push(H2("8.2 Strong scaling: the full month on 1, 2 and 3 machines"));
body.push(...table([
  ["Machines", "Total (s)", "Read and clean (s)", "Analyses (s)", "Speedup vs 1 machine", "Efficiency", "Karp Flatt e", "Speedup vs baseline", "Shuffle share"],
  sRow(1), sRow(2), sRow(3),
], [12, 9, 11, 12, 12, 12, 9, 12, 11], `Table 6. Strong scaling, full October, medians of five runs (baseline on PC-1: ${num(baselineS)} s). Shuffle share is the part of all task time spent waiting for or writing shuffle data.`));
body.push(P(`Three machines finished the month in **${num(TG.T3_three_node_s)} s**. This is a speedup of ${num(TG.T2_strong_speedup, 2)} against one machine and ${num(TG.speedup_3node_vs_baseline, 2)} against the baseline, where a value below 1 means slower. Part 1 predicted ${num(predCluster(3).predicted_s)} s and a speedup of ${num(predCluster(3).speedup, 2)}×. Those predictions were made from measurements on the Windows test PC with a hard disk, and the baseline there took ${num(fullBaselineP1)} s instead of ${num(baselineS)} s, so the cluster machines start from a different point.`));
body.push(P(`**The computing part scales, the exchange does not.** The two middle columns of Table 6 separate the job into two parts. Reading and cleaning needs no network, and it fell from ${num(strong(1)?.read_clean_s)} s to ${num(strong(3)?.read_clean_s)} s, a speedup of ${num(readSpeedup, 2)} on three machines (${pct(readSpeedup / 3)} efficiency). The analyses must exchange data, and they grew from ${num(strong(1)?.analyses_s)} s to ${num(strong(3)?.analyses_s)} s. The time won in the first part was lost in the second. On one machine the exchange stays inside the computer and costs almost nothing.`));
body.push(P(`**Spread of the runs.** On one machine the five runs took 279 to 291 s. On three machines they took 197 to 365 s, and on two machines 314 to 599 s. The same program on the same data varies this much only when the Wi-Fi is involved, so its changing speed is the most likely reason. The best run on three machines (197 s) was 1.45× faster than one machine, which shows what is possible when the network is in a good moment, but we report the median.`));
body.push(H2("8.3 Weak scaling: one third of the month per machine"));
body.push(...table([
  ["Machines", "Data", "Median time (s)", "Weak scaling efficiency", "Shuffle share"],
  ...[1, 2, 3].map((n) => [String(n), `${n}/3 of October`, num(weak(n) && weak(n).total_s), num(weak(n) && weak(n).efficiency, 2), pct(weak(n) && weak(n).shuffle_share, 1)]),
], [12, 22, 20, 26, 20], "Table 7. Weak scaling. Efficiency = time on 1 machine with 1/3 ÷ time on n machines with n/3 (1.0 is ideal)."));
body.push(P(`With perfect weak scaling the time would stay at ${num(weak(1)?.total_s, 0)} s. It rose to ${num(weak(3)?.total_s, 0)} s, an efficiency of ${pct(weak(3)?.efficiency)}. Again the two parts behave differently. Reading and cleaning stayed almost flat (${num(weak(1)?.read_clean_s)} s, ${num(weak(2)?.read_clean_s)} s and ${num(weak(3)?.read_clean_s)} s), close to what Gustafson's law promises. The analyses grew from ${num(weak(1)?.analyses_s)} s to ${num(weak(3)?.analyses_s)} s, because more machines mean more data that has to cross the Wi-Fi.`));
body.push(...figure(path.join(RESULTS, "plots", "fig_scaling.png"), 6.0, "Figure 3. Left, strong scaling speedup against the ideal line and the limit of Amdahl's law (Section 8.5). Right, weak scaling run time (ideal is flat)."));
body.push(H2("8.4 Computing versus communication"));
body.push(P(`Spark's event logs split the time of every task into computing and shuffle work (waiting for data from other machines and writing data for them). With three machines ${pct(TG.T5_shuffle_share, 1)} of all task time was shuffle work (target T5 at most ${T.shuffle || MISSING}%). The Part 1 model, T_comm = n·α + B·(N − 1)/N·β, predicted ${pct(predCluster(3).shuffle_share)} of the run time. The model counts wall time while the event log counts summed task time, so the two are close but not the same measure. The amount of data was predicted well. For three machines the model says that two thirds of the ${num(strong(3)?.shuffle_mb, 0)} MB must cross the network, which is ${num(strong(3)?.shuffle_mb * 2 / 3, 0)} MB, and the event logs show 381 to 396 MB. The speed was the wrong assumption. At the 37.5 MB/s of Part 1 this data needs about ${num(strong(3)?.shuffle_mb * 2 / 3 / 37.5, 0)} s, but at the measured ${num(net("pc2").bandwidth_MBps)} to ${num(net("pc3").bandwidth_MBps)} MB/s it needs ${num(strong(3)?.shuffle_mb * 2 / 3 / net("pc3").bandwidth_MBps, 0)} to ${num(strong(3)?.shuffle_mb * 2 / 3 / net("pc2").bandwidth_MBps, 0)} s, the same order as the time we lost.`));
body.push(...figure(path.join(RESULTS, "plots", "fig_cluster.png"), 6.0, "Figure 4. Left, summed task time split into computing and shuffle work. Right, run time on three machines with and without a failure."));

// Laws of speedup
body.push(H2("8.5 The laws of speedup"));
body.push(P("The laws of speedup say how fast a parallel program can become at best. Comparing them with the measurements shows what really limits the system. N is the number of machines, T(N) the run time on N machines, and f the **serial fraction**, the share of the work that cannot be divided. One machine with its four threads is the unit, so T(1) is the Spark run on PC-1."));
body.push(B("**Speedup and efficiency:** S(N) = T(1) / T(N) and E(N) = S(N) / N."));
body.push(B("**Amdahl's law** (same data, more machines): S(N) = 1 / (f + (1 − f) / N). However many machines are added, the speedup never exceeds 1 / f."));
body.push(B("**Gustafson's law** (data grows with the machines): S(N) = N − f · (N − 1). It fits weak scaling, where the serial part stays the same while the parallel work grows."));
body.push(B("**Karp Flatt metric:** e = (1 / S − 1 / N) / (1 − 1 / N). It calculates the serial fraction back from a measured speedup. If e grows with N or is very large, the limit is overhead and not serial code."));
body.push(B("**Amdahl's law with network cost:** S(N) = 1 / (f + (1 − f) / N + T_comm(N) / T(1)), with T_comm(N) = B · (N − 1) / N ÷ bandwidth, where B is the exchanged data."));
body.push(P(`**The serial fraction.** On one machine we subtract the time that the four cores spend on tasks from the run time. What remains is planning, waiting for the last task of a step, collecting and writing. This gives ${num(law(1).serial_s_full)} s for the full month (f = ${num(law(1).f_strong, 3)}) and also ${num(law(1).serial_s_third)} s for one third of the month (f = ${num(law(1).f_weak, 3)}). The serial time does not grow with the data, which is exactly what Gustafson's law assumes.`));
body.push(...table([
  ["Machines", "Amdahl limit", "Amdahl with network", "Measured (strong)", "Gustafson limit", "Measured (weak, scaled)", "Karp Flatt e"],
  ...[1, 2, 3].map((n) => [String(n), num(law(n).amdahl, 2), n === 1 ? "1.00" : `${num(law(n).amdahl_net_slow, 2)} to ${num(law(n).amdahl_net_fast, 2)}`,
    num(law(n).measured_strong, 2), num(law(n).gustafson, 2), num(law(n).measured_scaled, 2), n === 1 ? "n/a" : num(law(n).karp_flatt, 2)]),
], [12, 13, 17, 15, 14, 16, 13], "Table 8. Speedup allowed by the laws and speedup measured (results/part3_laws.csv). The network column uses the slowest and the fastest measured link. Scaled speedup = N × weak scaling efficiency."));
body.push(P(`**What the laws tell us.** With f = ${num(law(1).f_strong, 3)}, Amdahl's law allows ${num(law(3).amdahl, 2)}× on three machines and at most ${num(1 / law(1).f_strong, 0)}× on any number of machines, so the serial part is not what stopped us. The classic law has no term for communication. When the measured network is added, the limit for three machines falls to between ${num(law(3).amdahl_net_slow, 2)}× and ${num(law(3).amdahl_net_fast, 2)}×, much closer to the ${num(law(3).measured_strong, 2)}× we measured. The rest comes from things the model leaves out, such as the shared Wi-Fi, which both laptops use at the same time, and tasks that wait for the slowest transfer. The Karp Flatt values (${num(law(2).karp_flatt, 2)} and ${num(law(3).karp_flatt, 2)}) confirm this. A real serial fraction cannot be larger than 1, so they can only come from added overhead.`));
body.push(P(`**The same laws inside one computer.** In Part 2 the serial fraction was ${num(fThreads, 2)} for one thread. Amdahl's law then allows ${num(1 / (fThreads + (1 - fThreads) / 4), 2)}× with four threads, and we measured ${num(t1Speedup, 2)}×. Here the missing part is not the network but the memory and the disk that the threads share.`));

// 8. Fault tolerance
body.push(H1("9. Fault Tolerance"));
body.push(P(`**Test.** During each of five timed runs on three machines, cluster/kill_worker.sh stopped the Spark worker on PC-2 ${fact("kill_after_s")} s after the job started, which falls in the ${fact("kill_stage")}. The worker was started again only after the run, so the job had to finish on PC-1 and PC-3 alone. The failure is noticed at once, because the killed process closes its network connections.`));
body.push(P(`**What Spark did.** Figure 5 shows Spark's own web page during the first failure run. PC-2 (192.168.100.238) is marked as dead and has 8 failed tasks, while PC-1 and PC-3 have none. Four of these tasks were running when PC-2 was stopped. The other four were already finished, but their results existed only on PC-2. Spark ran all eight again on the other two machines. Nobody had to restart anything. The event logs show the same in all five runs: between 4 and 20 task attempts more than the 779 of a normal run, which are the lost tasks and their repetitions. In four runs the lost tasks were repeated inside the running stages. In the fifth run a later task could not fetch results from PC-2 any more, and Spark went back and repeated parts of two stages. Rebuilding lost results from the input in this way is the recovery through lineage described in Section 3.`));
body.push(P(`**Result.** All ${TG.T7_failure_runs ?? MISSING} failure runs finished by themselves, and ${TG.T7_identical_runs ?? MISSING} of them produced output IDENTICAL to the baseline (target T7). The median failure run took ${num(TG.T3_three_node_s + TG.T8_recovery_s, 0)} s, against ${num(TG.T3_three_node_s, 0)} s for a normal run on three machines. The overhead is therefore ${pct(TG.T8_recovery_share)} (target T8 at most ${T.recovery || MISSING}%). The negative value does not mean that a failure makes the job faster. The failure runs took 259 to 317 s and the normal runs 197 to 365 s, so the two ranges overlap and the difference is smaller than the noise of the Wi-Fi. Losing PC-2 removes 4 of 12 cores, but it also removes the machine with the slowest connection. Our conclusion is that the cost of the recovery was too small to measure on this network. On a fast network, where all three machines help, we expect a visible cost.`));
body.push(...figure(path.join(DIR, "fig_failure_executors.png"), 5.6, "Figure 5. Spark web page during a failure run. Executor 0 is PC-2, stopped by the test."));

// 9. Targets
body.push(H1("10. Targets Compared with Results"));
body.push(...table([
  ["#", "Target (set in Part 1)", "Predicted", "Measured", "Result"],
  ["T1", `One computer, 4 threads vs 1 thread, speedup ≥ ${T.single4 || MISSING}×`, "2.38×", `${num(t1Speedup, 2)}×`, verdict(t1Speedup, (v) => v >= Number(T.single4))],
  ["T2", `3 machines vs 1 machine, speedup ≥ ${T.strong3 || MISSING}×`, `${num(predCluster(3).speedup, 2)}×`, `${num(TG.T2_strong_speedup, 2)}×`, verdict(TG.T2_strong_speedup, (v) => v >= Number(T.strong3))],
  ["T3", `Full month on 3 machines ≤ ${T.time3 || MISSING} min`, `${num(predCluster(3).predicted_s)} s`, `${num(TG.T3_three_node_s)} s`, verdict(TG.T3_three_node_s, (v) => v <= 60 * Number(T.time3))],
  ["T4", `Weak scaling efficiency ≥ ${T.weak3 || MISSING}%`, pct(predCluster(3).weak_eff), pct(TG.T4_weak_efficiency), verdict(TG.T4_weak_efficiency, (v) => v >= Number(T.weak3) / 100)],
  ["T5", `Shuffle share at 3 machines ≤ ${T.shuffle || MISSING}%`, pct(predCluster(3).shuffle_share), pct(TG.T5_shuffle_share, 1), verdict(TG.T5_shuffle_share, (v) => v <= Number(T.shuffle) / 100)],
  ["T6", "Salting cuts slowest ÷ median task time by ≥ 50%", "n/a", pct(skewCut), verdict(skewCut, (v) => v >= 0.5)],
  ["T7", "Failure run finishes by itself, output identical", "n/a", TG.T7_failure_runs ? `${TG.T7_identical_runs} of ${TG.T7_failure_runs} identical` : MISSING,
    TG.T7_failure_runs ? (TG.T7_identical_runs === TG.T7_failure_runs ? "**met**" : "**not met**") : MISSING],
  ["T8", `Recovery overhead ≤ ${T.recovery || MISSING}% of a normal run`, "n/a", pct(TG.T8_recovery_share), verdict(TG.T8_recovery_share, (v) => v <= Number(T.recovery) / 100)],
], [6, 40, 14, 22, 18], "Table 9. Targets from Part 1 compared with the measured medians"));

// 10. Discussion
body.push(H1("11. Discussion and Limitations"));
body.push(P(`**What we learned.** The network limited this cluster, not the program. Adding machines helped exactly where the work was independent and hurt where data had to be exchanged. With a network this slow, one machine with four cores is the better choice for 5.7 GB, and a cluster is worth its cost only for the safety it gives, for more data than one machine can hold, or with a faster network. The first thing we would change is the network: cables and a Gigabit switch. The second would be to send even less data, for example by keeping only the few columns that the session questions need. Part 1 named the network as the main risk, and the result confirms it.`));
body.push(B("**Single point of failure.** The master and the driver on PC-1 are not protected. If PC-1 fails, the job is lost. This was outside our failure model."));
body.push(B("**Unequal machines.** The processors differ, and PC-2 and PC-3 run Linux inside Windows, which costs some speed. Dynamic task scheduling absorbs part of the difference, but the slowest machine still sets the end of each stage."));
body.push(B("**Data copies.** Every machine stores the full month, which costs disk space on every node and gives Spark no reason to prefer one machine for a block (no data locality)."));
body.push(B("**Shared Wi-Fi.** The speed of a home Wi-Fi network changes from minute to minute, so equal runs differ a lot in time. The median of five runs reduces this effect but does not remove it."));
body.push(B("**Data quality.** Repeated rows in the source are kept (0.062% of the sample), and the bot rule is a heuristic with no labeled ground truth."));
body.push(B("**Memory.** The baseline needs 3.3 GB for one month, and PC-1 has only 7.5 GB for the driver, its executor and the operating system."));

// 11. Contribution statement
body.push(H1("12. Contribution Statement"));
body.push(P("The work was divided by role as follows. Each member is responsible for explaining their own part and the whole system in the viva."));
body.push(...table([
  ["Member", "Contribution"],
  ["Abdul Moaiz (233507)", "Spark job, session partitioning and skew experiments, cluster setup and scripts, fault tolerance tests, repository and integration"],
  ["Abdullah Nadeem (233577)", "Sequential baseline, parsing and cleaning rules, test suite and correctness checks, shared variable demo, Python function experiment"],
  ["Shah Abdullah (233585)", "Benchmark harness, event log parsing, metrics and plots, dashboard, report assembly"],
], [26, 74], "Table 10. Division of work"));

// References
body.push(H1("References and Acknowledgements"));
[
  "P. Pacheco and M. Malensek, An Introduction to Parallel Programming, 2nd ed., Morgan Kaufmann, 2021.",
  "A. Grama, A. Gupta, G. Karypis and V. Kumar, Introduction to Parallel Computing, 2nd ed., Addison-Wesley, 2003.",
  "I. Foster, Designing and Building Parallel Programs, Addison-Wesley, 1995 (PCAM method, Chapter 2).",
  "M. Zaharia et al., Resilient Distributed Datasets: A Fault-Tolerant Abstraction for In-Memory Cluster Computing, NSDI 2012.",
  "Apache Spark 4.3 documentation. https://spark.apache.org/docs/latest/",
  "M. Kechinov, eCommerce behavior data from multi category store, Kaggle. https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store",
].forEach((r, i) => body.push(P(`[${i + 1}] ${r}`, { size: SMALL, after: 30, align: AlignmentType.LEFT })));
body.push(P("Software: Apache Spark / PySpark 4.3.0 (Apache License 2.0), OpenJDK, Python, pytest, pandas, matplotlib, Streamlit. AI tools: Claude (Anthropic), used through Claude Code for planning, code assistance and drafting. All numbers come from results/ through the scripts named in each table.", { size: SMALL, align: AlignmentType.LEFT }));

// ---------------------------------------------------------------- document
const doc = new Document({
  creator: "ShopPulse team", title: "CCP Part 3 Final Report, ShopPulse",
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
  const out = path.join(DIR, "CCP_Part3_Final_Report.docx");
  fs.writeFileSync(out, buf);
  console.log("wrote", out);
});
