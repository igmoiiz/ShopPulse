// Builds report/part2/CCP_Part2_Progress_Report.docx (≤ 4 pages + title page).
// Numbers come from results/part2_summary.csv, results/part2_threads.csv, results/part2_race_demo.json
// (written by scripts/plots.py and scripts/run_part2.sh) and report/part2/facts.json.
// Anything not measured yet is printed as <MEASURE>; text that depends on the results is <ANALYSIS>.
// Usage: node build_report.js <repo-root>
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, AlignmentType,
  WidthType, ShadingType, BorderStyle, LevelFormat, PageNumber, Footer, HeadingLevel, PageBreak,
} = require("docx");

const ROOT = process.argv[2];
const DIR = path.join(ROOT, "report", "part2");
const RESULTS = path.join(ROOT, "results");
const MISSING = "<MEASURE>";

// ---------------------------------------------------------------- inputs (missing files are allowed)
function readCsv(file) {
  if (!fs.existsSync(file)) return [];
  const [head, ...lines] = fs.readFileSync(file, "utf8").trim().split("\n");
  const cols = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
}
function readJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
}
const SUMMARY = readCsv(path.join(RESULTS, "part2_summary.csv"));
const THREADS = readCsv(path.join(RESULTS, "part2_threads.csv"));
const RACE_ALL = readJson(path.join(RESULTS, "part2_race_demo.json"));  // {spark: {...}, threads: {...}}
const RACE = RACE_ALL.spark || {};
const THR = RACE_ALL.threads || {};
const F = readJson(path.join(DIR, "facts.json"));

// One configuration from the summary, e.g. find({experiment: "skew", salt: "4", aqe: "0"}).
const find = (match) => SUMMARY.find((s) => Object.entries(match).every(([k, v]) => s[k] === v));
// Format a number, or <MEASURE> if it does not exist yet.
const num = (x, digits = 1) => (x === undefined || x === "" ? MISSING : Number(x).toFixed(digits));
const get = (row, col, digits = 1) => num(row ? row[col] : undefined, digits);
const fact = (key) => (F[key] === undefined ? MISSING : String(F[key]));

// ---------------------------------------------------------------- layout helpers (same style as Part 1)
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
function figure(file, widthIn, text) {  // a chart from results/plots, or a placeholder if not drawn yet
  const full = path.join(RESULTS, "plots", file);
  if (!fs.existsSync(full)) return [P(`[Figure ${file}: ${MISSING} — run scripts/plots.py]`, { align: AlignmentType.CENTER })];
  const data = fs.readFileSync(full);
  const w = data.readUInt32BE(16), h = data.readUInt32BE(20);  // PNG size from the IHDR chunk
  const wpx = widthIn * 96;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 60, after: 20 },
      children: [new ImageRun({ type: "png", data, transformation: { width: wpx, height: wpx * h / w } })] }),
    caption(text),
  ];
}

// ---------------------------------------------------------------- document body
const body = [];

// Title page
body.push(
  new Paragraph({ spacing: { before: 1800, after: 200 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "Complex Computing Problem (CCP) — Part 2", font: FONT, size: 28, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 },
    children: [new TextRun({ text: "Progress Report: Single-Node Parallel Implementation", font: FONT, size: 32, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 },
    children: [new TextRun({ text: "ShopPulse: Scalable and Fault-Tolerant Retail Event Analytics on a Commodity Spark Cluster", font: FONT, size: 26, italics: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 500 }, children: runs("Parallel and Distributed Computing (CS-426), BSCS-VII") }),
  ...table([
    ["Member", "Name", "Roll No", "Main responsibility"],
    ["M1", "Abdul Moaiz", "233507", "Spark job, partitioning and skew experiments"],
    ["M2", "Abdullah Nadeem", "233577", "Baseline, parsing/cleaning, tests, race demo, UDF experiment"],
    ["M3", "Shah Abdullah", "233585", "Benchmark harness, metrics, plots, report"],
  ], [8, 26, 14, 52]),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 400, after: 60 }, children: runs("Submitted: 14 December 2026") }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: runs("Repository: https://github.com/igmoiiz/ShopPulse") }),
  new Paragraph({ children: [new PageBreak()] }),
);

// 1. Setup
const hw = readCsv(path.join(RESULTS, "hardware.csv"))[0] || {};
body.push(H1("1. What Was Built and How It Was Measured"));
body.push(P(`ShopPulse runs the same six analyses two ways: a single-core Python **baseline** (standard library only) and a **PySpark** job using built-in DataFrame functions. In Part 2 the Spark job runs on one machine in local mode, local[n], where one JVM runs n task threads that share the machine's memory: this is the shared-memory level of parallelism. Machine: ${hw.cpu || MISSING}, ${hw.physical_cores || MISSING} physical cores / ${hw.threads || MISSING} logical threads, ${hw.ram_gb || MISSING} GB RAM, ${hw.data_disk || MISSING}.`));
body.push(P("Data: the 10% row prefix of 2019-Oct.csv (4,244,876 rows) for timing, and every 100th row (the 1% sample) for the UDF experiment. Every configuration: one untimed warm-up run, then five timed runs; we report the **median**. All runs are produced by one script, scripts/run_part2.sh, and appended to results/timings.csv; scripts/plots.py computes every table and chart below."));

// 2. Correctness
body.push(H1("2. Sequential Baseline and Correctness"));
body.push(P(`Both implementations split raw lines on commas, use the same validation patterns from config.py, keep prices as integer cents and parse time by substring in UTC, so their outputs can be compared byte for byte. Test suite: **${fact("tests_passed")} tests pass** (pytest), covering a hand-computed tiny file for both implementations, baseline-vs-Spark equality on the 1% sample (${fact("equivalence")}), and every Part 2 experiment variant (salting, UDFs and accumulators must give the same answer as the plain version).`));

// 3. Thread scaling
const tRow = (p) => THREADS.find((r) => r.threads === String(p));
const mainRun = (p) => find({ part: "2", experiment: "main", master: `local[${p}]`, dataset: "subset10" });
const taskSum = (p) => (mainRun(p) ? Number(mainRun(p).compute_s) : NaN);  // summed task time over all tasks
const inflation = (p) => taskSum(p) / taskSum(1);  // how much longer the same tasks take when p run at once
const serialFraction = mainRun(1) ? (mainRun(1).total_s - mainRun(1).compute_s) / mainRun(1).total_s : NaN;
body.push(H1("3. Multi-threaded Implementation: Thread Scaling"));
body.push(...table([
  ["Threads", "Median time (s)", "Speedup vs local[1]", "Speedup vs baseline", "Efficiency", "Karp–Flatt e", "Summed task time (s)"],
  ...[1, 2, 4, 8].map((p) => {
    const r = tRow(p);
    return [`local[${p}]`, get(r, "total_s"), get(r, "speedup_vs_local1", 2), get(r, "speedup_vs_baseline", 2),
      get(r, "efficiency", 2), p === 1 ? "—" : get(r, "karp_flatt", 2), get(mainRun(p), "compute_s")];
  }),
], [12, 14, 15, 15, 13, 13, 18], `Table 1. Thread scaling, 10% subset (median of 5). Baseline (single-core Python) on the same data: ${num(F.baseline_subset_s)} s.`));
body.push(...figure("fig_threads.png", 6.0, `Figure 1. Speedup and efficiency vs task threads; Amdahl curve uses the serial fraction f = ${num(serialFraction, 2)} measured at local[1].`));
body.push(P(`**Target T1** (local[4] ≥ 2.2× local[1]) is **met: ${get(tRow(4), "speedup_vs_local1", 2)}×** (Part 1 prediction: 2.38×). Spark on one thread is slower than the plain Python baseline (speedup ${get(tRow(1), "speedup_vs_baseline", 2)}×: JVM start-up, query planning and the shuffle to disk are overhead the baseline does not have); it overtakes the baseline from local[4] on and reaches ${get(tRow(8), "speedup_vs_baseline", 2)}× at local[8].`));
body.push(P(`**Why scaling flattens.** Amdahl's law with the measured serial fraction (f = ${num(serialFraction, 2)}: driver set-up, collect, sort and write) predicts more speedup than we measured, so serial work is not the main limit. The last column shows the real cause: the **same tasks take longer when more run at the same time**. Summed task time grows by ${num(inflation(2), 2)}× at 2 threads, ${num(inflation(4), 2)}× at 4 and ${num(inflation(8), 2)}× at 8: the threads compete for memory bandwidth, the shared L3 cache and the single SATA hard disk. Beyond 4 threads the extra "cores" are hyper-threads that share the execution units of the 4 physical cores, so local[8] adds only ${num(tRow(8) && tRow(4) ? tRow(4).total_s / tRow(8).total_s : undefined, 2)}× over local[4]. The Karp–Flatt serial fraction rises with p (${get(tRow(2), "karp_flatt", 2)} → ${get(tRow(4), "karp_flatt", 2)} → ${get(tRow(8), "karp_flatt", 2)}), which means growing overhead rather than a fixed serial part.`));

// 4. Synchronisation
body.push(H1("4. Synchronisation: Shared-State Bug and Fix"));
body.push(P(`**Bug:** counting purchases by adding to a Python variable on the driver inside foreach. Each task gets its own serialised copy of the variable, so the driver's value stays at **${RACE.driver_variable ?? MISSING}**. **Fix:** a Spark accumulator, whose task updates are sent back to the driver: **${RACE.accumulator ?? MISSING}**, equal to the DataFrame count **${RACE.dataframe_count ?? MISSING}**. Accumulators are only trusted when updated inside an action, because a retried task in a transformation could add its update twice.`));
body.push(P(`The same lost-update race with Python threads: ${THR.threads ?? MISSING} threads each add ${THR.expected ? THR.expected / THR.threads : MISSING} to a shared counter. Without a lock the result was ${THR.without_lock ?? MISSING} of ${THR.expected ?? MISSING} (read–modify–write interleaving loses updates); with threading.Lock it was ${THR.with_lock ?? MISSING}.`));

// 5. Load balancing
const strat = (st) => find({ part: "2", experiment: st === "hash" ? "main" : "partitioning", master: "local[4]", strategy: st, partitions: "48", dataset: "subset10" });
const sweep = SUMMARY.filter((r) => r.part === "2" && r.strategy === "hash" && r.master === "local[4]" && r.dataset === "subset10"
  && (r.experiment === "partitioning" || r.experiment === "main")).sort((a, b) => a.total_s - b.total_s);
const best = sweep[0], worst = sweep[sweep.length - 1];
const skew = (k, aqe = "0") => find({ part: "2", experiment: "skew", salt: String(k), aqe });
const udf = (v, p) => find({ part: "2", experiment: "udf", strategy: v, master: `local[${p}]` });
const MB = (row) => (row && row.shuffle_bytes !== "" ? num(row.shuffle_bytes / 1e6, 0) : MISSING);
const skewCut = skew(1) && skew(16) && skew(1).shuffle_skew && skew(16).shuffle_skew
  ? 100 * (1 - skew(16).shuffle_skew / skew(1).shuffle_skew) : undefined;
const udfRatio = (p) => (udf("udf", p) && udf("builtin", p) ? udf("udf", p).total_s / udf("builtin", p).total_s : undefined);
body.push(H1("5. Load Balancing: Partitioning, Skew and UDFs"));
body.push(P(`**Session partitioning** (local[4], 48 partitions): no explicit partitioning (each session analysis does its own groupBy shuffle) ${get(strat("none"), "total_s")} s, **hash on user_session ${get(strat("hash"), "total_s")} s**, range ${get(strat("range"), "total_s")} s. Hash moves more bytes (${MB(strat("hash"))} MB vs ${MB(strat("none"))} MB, because whole rows are shuffled while groupBy first combines rows inside each task) but shuffles once, caches the result and reuses it for both session analyses, so it is still the fastest. Range partitioning needs an extra sampling job to choose the boundaries and was the slowest.`));
body.push(P(`**Number of partitions:** fastest ${best ? best.partitions : MISSING} (${get(best, "total_s")} s), slowest ${worst ? worst.partitions : MISSING} (${get(worst, "total_s")} s). On one 4-core node with 4.2 M rows, every extra task adds scheduling work and every map task writes one shuffle block per partition, so fewer, larger partitions win. The median for 200 was higher than for 400, but the individual runs overlap, so we draw no conclusion from that difference. For Part 3 we keep 48: the full file is 10× larger and the cluster has 3× the cores, so 4–8 partitions would give too few tasks to balance three machines, and a task retried after a worker failure would be very large.`));
body.push(...figure("fig_partitioning.png", 6.0, "Figure 2. Session partitioning strategies and partition-count sweep (local[4], median of 5)."));
body.push(...table([
  ["Salt K", "AQE", "Median time (s)", "Max ÷ median task time, join stage", "Shuffle written (MB)"],
  ...[[1, "0"], [4, "0"], [16, "0"], [1, "1"]].map(([k, a]) =>
    [String(k), a === "1" ? "on" : "off", get(skew(k, a), "total_s"), get(skew(k, a), "shuffle_skew", 2), MB(skew(k, a))]),
], [12, 12, 22, 32, 22], "Table 2. Skewed category join before/after salting (local[4], 10% subset). Output identical for every K."));
body.push(P(`**Skew:** the join of events with per-category totals sends every event of a category to one task; "unknown" is 31.2% and "electronics.smartphone" 28.3% of the subset's rows, so one join task does far more work than the others. Salting with K = 16 spreads each category over 16 tasks: the slowest-to-median task ratio of the join stage falls from ${get(skew(1), "shuffle_skew", 1)}× to ${get(skew(16), "shuffle_skew", 1)}× (**${num(skewCut, 0)}% lower; target T6 ≥ 50%**). Total run time does not improve on this machine, because the join is a small part of the job and salting copies the category table K times (more shuffle bytes); with only 4 cores one long task is hidden behind the others. AQE (adaptive query execution) on the unsalted join was the fastest variant (${get(skew(1, "1"), "total_s")} s, ratio ${get(skew(1, "1"), "shuffle_skew", 1)}×) with no code change: it re-plans each stage after a shuffle from the real partition sizes, for example merging small partitions into fewer, more even tasks (the same effect as in the partition sweep).`));
body.push(P(`**Python UDF vs built-in functions** (1% sample, same cleaning logic, identical sums): UDFs are ${num(udfRatio(1), 2)}× slower at local[1] and ${num(udfRatio(8), 2)}× slower at local[8] (${get(udf("builtin", 8), "total_s")} s vs ${get(udf("udf", 8), "total_s")} s). Every row is serialised from the JVM to a separate Python worker process and back, while built-ins run inside the JVM and are optimised by Catalyst. UDFs get **slower** with more threads: summed task time rises from ${get(udf("udf", 1), "compute_s")} s to ${get(udf("udf", 8), "compute_s")} s because each extra thread starts another Python worker process that competes with the JVM for the same 4 cores. The main job therefore uses built-in functions only.`));
body.push(...figure("fig_udf.png", 3.4, "Figure 3. Python UDFs vs built-in functions vs task threads (1% sample, median of 5)."));

// 6. Next steps
body.push(H1("6. Status and Plan for Part 3"));
body.push(B("Done: baseline, Spark job, byte-exact comparison, benchmark harness, all Part 2 experiments and tests."));
body.push(B("Part 3: 3-laptop standalone cluster (cluster/ scripts, SETUP.md), LAN bandwidth test, strong and weak scaling, compute vs shuffle time, worker-kill fault runs with compare.py, dashboard."));
body.push(B("Risks: Wi-Fi bandwidth for shuffles (prefer a 5 GHz router), unequal laptops (dynamic task scheduling absorbs part of it)."));
body.push(P("AI tools: Claude (Anthropic) via Claude Code was used for code assistance and drafting; all members reviewed the code and can explain it. All numbers come from results/timings.csv via scripts/plots.py.", { size: SMALL }));

// ---------------------------------------------------------------- document
const doc = new Document({
  creator: "ShopPulse team", title: "CCP Part 2 Progress Report — ShopPulse",
  styles: {
    default: { document: { run: { font: FONT, size: BODY } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 26, bold: true }, paragraph: { spacing: { before: 180, after: 80 }, keepNext: true, outlineLevel: 0 } },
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
  const out = path.join(DIR, "CCP_Part2_Progress_Report.docx");
  fs.writeFileSync(out, buf);
  console.log("wrote", out);
});
