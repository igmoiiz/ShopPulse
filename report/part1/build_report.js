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
  new Paragraph({ spacing: { before: 1800, after: 40 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "Complex Computing Problem (CCP)", font: FONT, size: 28, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
    children: [new TextRun({ text: "Part 1", font: FONT, size: 28, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 },
    children: [new TextRun({ text: "Problem Analysis and Design Report", font: FONT, size: 32, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 },
    children: [new TextRun({ text: "ShopPulse: Scalable and Fault-Tolerant Retail Event Analytics on a Commodity Spark Cluster", font: FONT, size: 26, italics: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: runs("Parallel and Distributed Computing (CS-426), BSCS-VII") }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: runs("Scenario: Scalable and Fault-Tolerant Data Processing on a Commodity Cluster") }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 500 }, children: runs("Domain A: Retail / POS analytics") }),
  ...table([
    ["Member", "Name", "Roll No", "Main responsibility"],
    ["M1", "Abdul Moaiz", "233507", "Spark job, partitioning/skew, cluster and fault tolerance"],
    ["M2", "Abdullah Nadeem", "233577", "Baseline, parsing/cleaning, tests and correctness"],
    ["M3", "Shah Abdullah", "233585", "Benchmarking, metrics, plots, dashboard, report"],
  ], [8, 26, 14, 52]),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 400, after: 60 }, children: runs("Submitted: 7 December 2026") }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: runs("Repository: https://github.com/igmoiiz/ShopPulse") }),
  new Paragraph({ children: [new PageBreak()] }),
);

// 1. Problem
body.push(H1("1. Problem Definition"));
body.push(P(`An online store records every action of its customers: looking at a product (a **view**), adding it to the basket (a **cart** event) and buying it (a **purchase**). One month of these records is ${f2(F.oct_gb)} GB, or ${int(F.oct_rows)} events. From this log the store wants answers to simple business questions: which product categories turn visits into sales, at what times of day and week people buy, which products sell best, which products are viewed many times but never bought, how often customers leave items in the basket without buying (cart abandonment), and which sessions look like automated bots rather than people.`));
body.push(P(`At present the analysis runs as one program on one computer. We measured such a program: it needs **${f1(fullMin)} minutes and ${f1(S.baseline_full_peak_mb / 1024)} GB of memory** for one month of data, and for several years of data the same work becomes a huge computational load. If the computer crashes, the work starts again from the beginning, and adding another month's file (in our case November, ${f2(F.nov_gb)} GB) would more than double the time. ShopPulse spreads the same work over three ordinary laptops using Apache Spark, a widely used framework for processing data on several machines, so that the answers arrive sooner and the job still finishes when one laptop fails.`));
body.push(P(`**Understanding the problem.** Looking closely at the work shows why it suits parallel processing. First, every event line can be read, checked and cleaned without looking at any other line, so this part has no dependencies at all. Second, every business question is a count or a sum, and counts and sums can be computed separately on parts of the data and added together afterwards in any order with the same result. Third, only two questions (cart abandonment and bots) need all events of one session together, so the data must be regrouped by session once. Fourth, the answers are small tables of a few thousand rows, while the input has millions of rows. The expensive work is therefore spread across the data, and the only coordination needed is the regrouping and the final collection of results.`));
body.push(...table([
  ["Item", "Decision"],
  ["Dataset", `Public Kaggle dataset “eCommerce behavior data from multi category store” (M. Kechinov, licence on Kaggle: “Data files © Original Authors”). Main file 2019-Oct.csv: ${f2(F.oct_gb)} GB, ${int(F.oct_rows)} rows (2019-Nov.csv: ${f2(F.nov_gb)} GB, ${int(F.nov_rows)} rows). Customers appear only as numbers, so the data holds no personal details.`],
  ["Input", "A text file with one event per line: time, event type, product, category, brand, price, customer number and session number. Some lines have empty fields (no category, brand or session)."],
  ["Outputs", "Eight small result tables (CSV files): sales funnel by category and by brand, sales per hour, figures per product, cart abandonment (with a summary), bot sessions and a run summary. They hold whole numbers only, and percentages are calculated later in a dashboard."],
  ["Correctness", "The parallel version must produce **exactly the same files**, byte for byte, as the simple one computer program. To make this possible, prices are stored as whole cents and no decimal arithmetic is used."],
  ["Assumptions", "Each laptop keeps its own copy of the data at the same location. At most one worker laptop fails during a run, and the main laptop that controls the job does not fail. Repeated rows in the data are kept, not removed (measured rate " + F.dup_rate + ")."],
], [16, 84], "Table 1. Problem summary"));
body.push(...table([
  ["Term", "Meaning in this report"],
  ["Core / thread", "A core is one processing unit of a CPU, while a thread is one stream of work running on a core. Our test computer has 4 cores and can run 8 threads."],
  ["Speedup, efficiency", "Speedup = time on one unit ÷ time on p units (how many times faster). Efficiency = speedup ÷ p (1.0 means no time is wasted)."],
  ["Serial fraction (f)", "The share of the work that cannot be split up and must run on one processor. It limits the possible speedup."],
], [20, 80], "Table 2. Key terms"));

// 2. Targets
body.push(H1("2. Measurable Targets"));
body.push(P("We set eight measurable targets. They come from the measurements in Section 3 and the predictions in Section 7, and each is set slightly below the prediction to allow for error. They will be checked in Parts 2 and 3 using the median of five runs."));
body.push(...table([
  ["#", "Target", "Value", "How it is checked"],
  ["T1", "One laptop: 4 threads compared with 1 thread", `speedup ≥ ${T.single4}×`, "Five timed runs each, median"],
  ["T2", "Three laptops compared with one laptop, full month (strong scaling)", `speedup ≥ ${T.strong3}×`, "Timed runs on the cluster"],
  ["T3", "Time for the full month on three laptops", `≤ ${T.time3} min (one computer: ${f1(fullMin)} min)`, "Total run time"],
  ["T4", "Weak scaling: 1/3, 2/3 and all of the data on 1, 2 and 3 laptops, and the time should stay nearly the same", `efficiency ≥ ${T.weak3}%`, "Data subsets, timed runs"],
  ["T5", "Share of task time spent sending and waiting for data between laptops", `≤ ${T.shuffle}%`, "Spark's task statistics"],
  ["T6", "Uneven work: slowest task ÷ typical task, after the fix (salting)", "reduced by ≥ 50%", "Task statistics, before and after"],
  ["T7", "One laptop stopped during a run", "job finishes by itself, output still identical", "Fault test + output comparison"],
  ["T8", "Extra time caused by that failure", `≤ ${T.recovery}% of a normal run`, "Median of five failure runs"],
], [5, 45, 25, 25], "Table 3. Performance, scalability and recovery targets"));

// 3. Profiling
body.push(H1("3. Sequential Prototype and Profiling"));
body.push(P(`Before designing the parallel version we wrote a simple one computer program in plain Python, called the **baseline**. It reads the file once, line by line, checks and cleans each line and keeps running totals for every question. It is also our reference for correct answers: it was checked against answers worked out by hand for a 35 line test file that contains broken lines, empty fields, repeated rows, an abandoned basket and a bot session.`));
body.push(P(`We then measured where its time goes (**profiling**). We used three inputs: a 1% sample (every 100th line), the first 10% of the month (${int(F.subset_rows)} rows) and the full month. Each measurement was repeated five times after one untimed warm up run, and we report the middle value (median). The computer has an Intel Xeon E3-1270 v3 processor (4 cores, 8 threads), 32 GB of memory and a hard disk.`));
body.push(...table([
  ["Run (median of 5 unless stated)", "Rows", "Total (s)", "Read and check lines (s)", "Calculate totals (s)", "Write results (s)", "Peak memory"],
  ["Baseline, first 10%", int(F.subset_rows), f1(S.baseline_subset_s), f1(S.baseline_parse_s), f1(S.baseline_pass_s - S.baseline_parse_s), f2(S.baseline_write_s), `${int(S.baseline_subset_peak_mb)} MB`],
  ["Baseline, full month (1 run)", int(F.oct_rows), f1(S.baseline_full_s), "n/a", "n/a", "n/a", `${f1(S.baseline_full_peak_mb / 1024)} GB`],
  ["Spark, 1 thread, first 10%", int(F.subset_rows), f1(S.spark1_total_s), f1(S.spark1_read_clean_s), f1(S.spark1_analyses_s), f2(S.spark1_write_s), "n/a"],
  ["Spark, 2 threads, first 10% (trial)", int(F.subset_rows), f1(S.spark2_total_s), "n/a", "n/a", "n/a", "n/a"],
], [28, 12, 10, 13, 13, 10, 14], "Table 4. Profiling results (raw data: results/timings.csv)"));
body.push(P(`**What takes the time.** Reading and checking the lines takes ${pct(parseShare)} of the baseline's time. Calculating the totals takes the rest, and writing the results takes almost none. A function level profile shows most time in ${F.hotspots.replace("; about", ", about").replace("regular-expression", "regular expression")}. Each line can be handled without looking at any other line, so this work can be divided among many processors. Memory is the other limit: keeping track of every session needs ${f1(S.baseline_full_peak_mb / 1024)} GB for one month of data.`));
body.push(P(`**The part that cannot be parallelized.** Some work happens only once, in the main program: planning the job, handing out tasks, collecting the results and writing the files. In a one thread Spark run this took **${f1(S.serial_s)} s** of ${f1(S.spark1_total_s)} s, so the serial fraction is **f = ${f2(S.f_profile)}** on 10% of the data. This part hardly grows with the data, so for the full month we estimate **f = ${f2(S.f_full)}**.`));
body.push(P(`**Tasks slow each other down.** A trial run with two threads was only ${f2(S.pilot_speedup_2)}× faster, not 2×. The total time spent inside tasks rose from ${f1(S.spark1_compute_s)} s to ${f1(S.spark2_compute_s)} s, so each task ran **k = ${f2(S.k_task)} times slower** when two shared the computer, because they compete for memory and the processor cache (the Karp Flatt metric, the serial fraction calculated back from the measured speedup, is ${f2(S.f_karp_flatt)}). This effect, not the serial part, is the main limit on one computer, so it is included in the prediction (Section 7). Spark with one thread is also slower than the plain baseline, because Spark spends time organizing its work, so speedups will be reported against both.`));

// 4. Parallel design (PCAM)
body.push(H1("4. Parallel Design (PCAM)"));
body.push(P("We designed the parallel algorithm with Foster's PCAM method [5]. It has four steps: **partition** the problem into the smallest possible tasks, work out which tasks must **communicate**, **agglomerate** (group) small tasks into bigger ones to cut overhead, and **map** the groups onto processors. Figure 1 shows the four steps for ShopPulse and Table 5 summarises the resulting design."));
body.push(...figure("fig_pcam.png", 5.3, "Figure 1. The four PCAM steps applied to ShopPulse."));
body.push(H2("4.1 Partitioning: how the problem is divided"));
body.push(P(`A problem can be divided in two ways: by splitting the data (**domain decomposition**) or by splitting the program into different functions (**functional decomposition**). We use **domain decomposition** as the main method. The smallest task is one event line: read it, check it, clean it and add its values to the totals. This gives ${int(F.oct_rows)} tiny tasks that all do the same work on different data, which is **data parallelism**. Functional decomposition appears only as a second level: once the data is clean, the eight result tables do not depend on each other and can be computed at the same time (**task parallelism**). Functional decomposition alone would give only eight tasks of very different sizes, far too few for 12 cores, which is why the data is the main unit of division.`));
body.push(H2("4.2 Communication: what the tasks must exchange"));
body.push(P("The tasks need three kinds of communication, shown as arrows in Figure 2:"));
body.push(B("**Cleaning: none.** Each line is handled alone, so this step is completely independent (often called embarrassingly parallel)."));
body.push(B("**Totals per key: a reduction.** Partial totals for the same key (for example the same category or the same hour) must be added together. Any task may hold data for any key, so between laptops this becomes an **all-to-all exchange** over the network, which Spark calls a shuffle. The session questions use the same pattern with the session number as the key, so that all events of one session meet in one place."));
body.push(B("**Results: a gather.** The small final tables are sent to the main program on PC-1, which sorts them and writes the files."));
body.push(P(`Besides data, only task code, status and heartbeat messages travel, and no input data crosses the network because every laptop reads its own copy. The pattern is structured, known before the run (static) and global, since any task may need data from any other task. On 10% of the data the exchange moves **${f1(S.spark1_shuffle_MB)} MB** (measured by Spark), so about **${int(S.shuffle_full_MB)} MB** is expected for the full month.`));
body.push(...figure("fig_taskgraph.png", 4.6, "Figure 2. Task dependency graph of one run: the steps, how many tasks each has, and how data moves between them."));
body.push(H2("4.3 Agglomeration: grouping tasks to cut overhead"));
body.push(P(`Forty two million tiny tasks would cost far more to schedule than to run, so they are grouped:`));
body.push(B(`**Lines into blocks.** The file is cut into blocks of 128 MB, giving **43 tasks** for October, each with about ${int(F.oct_rows / 43)} lines. Each task adds up its own lines first (partial totals), so it sends one small total per key instead of one row per event. Computation grows with the size of a block while communication grows only with the number of keys it touches, so bigger blocks give a better ratio of useful work to communication.`));
body.push(B("**Keys into groups.** After the exchange, the keys are grouped into **48 groups**, about four per core. More groups than cores keeps every core busy when tasks finish at different times, but not so many that the cost of starting tasks dominates. Part 2 measures this trade off."));
body.push(B("**Sessions kept together.** Session data is grouped by a hash of the session number once and kept in memory, so both session questions reuse it without a second exchange."));
body.push(P("The result is a **coarse grained** design: each task processes about a million lines, so the work inside a task is much larger than the overhead of creating and scheduling it."));
body.push(H2("4.4 Mapping: which processor runs which task"));
body.push(P("The tasks run on **12 cores**: three laptops with four cores each (Figure 3). The design is **hybrid**. Inside a laptop, four threads of one Java process share the same memory (shared memory parallelism). Between laptops, data moves only over the network (distributed memory). Tasks are not tied to a laptop in advance. They wait in a **task pool**, and each core that becomes free takes the next one (**dynamic mapping** in a master and worker scheme). This balances the load automatically when the laptops differ in speed, and it is also how failures are handled: the tasks of a lost laptop simply go back into the pool (Section 5). Any task can run on any laptop because each has its own copy of the input. Only the main program on PC-1 is not spread out (the serial part of Section 3)."));
body.push(...figure("fig_architecture.png", 3.9, "Figure 3. Mapping onto the cluster: PC-1 controls the job, and all three laptops run tasks with four threads each."));
body.push(P("**Uneven work (skew).** Dynamic mapping cannot help when one task is much larger than the rest, for example the category “unknown” or very long bot sessions. Part 2 measures this as the time of the slowest task divided by the time of a typical task, and fixes it with **salting**: a large key is split into K smaller sub-keys handled by different tasks, and the results are combined afterwards. Spark's automatic tuning (adaptive query execution) is switched off during measurements so that it does not hide this effect, and it is compared in one extra run."));
body.push(H2("4.5 Synchronization"));
body.push(P("Tasks never write to shared variables. Each task produces its own output, so no locks are needed. Tasks wait for each other at only two points: a step that needs exchanged data starts when all tasks of the previous step have finished (a barrier between the steps of Figure 2), and the main program waits for the last step before collecting the results. Counts that must be gathered from many tasks use Spark **accumulators**, which send each task's count back to the main program. Part 2 shows the common mistake of adding to an ordinary variable inside tasks, which gives a wrong count, and this fix. Result files are written only by the main program, after every step has succeeded."));
body.push(...table([
  ["Design question", "ShopPulse"],
  ["Decomposition", "Domain (data) decomposition, with the eight independent result tables as a second, functional level"],
  ["Smallest task / grouped task", `One event line (${int(F.oct_rows)} tasks) / one 128 MB block (43 tasks), then 48 key groups`],
  ["Type of parallelism", "Data parallelism (same steps on different data), plus task parallelism between the result tables"],
  ["Program model", "Master and worker with a task pool. Every task runs the same code on its own data (SPMD style)"],
  ["Memory model", "Hybrid: shared memory inside a laptop (4 threads), distributed memory between laptops"],
  ["Architecture class", "MIMD (each core runs its own instructions on its own data), coarse grained"],
  ["Data distribution", "Input copied in full to every laptop, blocks assigned at run time, exchanged data distributed by a hash of the key"],
  ["Communication", "None while cleaning, all-to-all exchange by key (reduction), gather of the results"],
  ["Mapping", "Dynamic: 12 cores on 3 laptops take tasks from one pool"],
], [26, 74], "Table 5. The parallel design at a glance"));

// 5. Fault tolerance
body.push(H1("5. Fault Tolerance"));
body.push(...table([
  ["Aspect", "Design"],
  ["What can fail", "One worker laptop, or the Spark process on it, stops at any moment during a run (process killed or laptop switched off). A laptop that loses its network connection counts as stopped. The main laptop (PC-1) is assumed not to fail, and no laptop sends wrong data on purpose."],
  ["How it is noticed", "When a Spark process is killed, its network connection closes and Spark notices at once. If a laptop disappears silently, Spark notices the missing heartbeat messages (sent every 10 s, and a worker is declared lost after 60 to 120 s)."],
  ["How it recovers", "Spark puts the tasks of the lost laptop back into the task pool, and the remaining laptops run them (up to 4 attempts per task). Results that existed only on the lost laptop are rebuilt from **lineage**: Spark repeats only the steps that produced the missing pieces, reading the input again from the other laptops' own copies."],
  ["Why the answer stays correct", "Every task gives the same result each time it runs, and all values are whole numbers, so a re-run task produces exactly the same totals and the order of combining does not matter. Result files are written only after the whole job has succeeded, so half written or duplicate files cannot occur. Every failure run is compared with the baseline output and must be identical."],
  ["Cost", "No extra work without failures (nothing is copied in advance). A failure costs the time to notice it plus the time to redo the lost work (target T8: at most " + T.recovery + "% extra)."],
], [18, 82], "Table 6. Failure model, detection, recovery and consistency"));

// 6. Alternatives
body.push(H1("6. Candidate Designs"));
body.push(P("We compared three designs. Design A would build everything by hand on MPI (Message Passing Interface), the standard library for sending messages between computers."));
body.push(...table([
  ["Criterion", "A. Hand-written MPI program (C++)", "B. Spark, grouped by session (selected)", "C. Spark, split by time"],
  ["Recovery from a failed laptop", "Standard MPI stops the whole job, so recovery must be written by hand", "Built in: lost tasks are re-run and lost data is rebuilt", "Same as B"],
  ["Correct per session results", "Grouping by session must be programmed by hand", "One regrouping puts every session in one place", `Sessions crossing a time boundary are cut in two (${F.cross_hour_pct} span more than one hour), so extra merging is needed`],
  ["Balancing the work", "Fixed in advance, by hand", "Many small tasks handed out as cores become free, salting for large keys", "Even by time, but busy hours are larger"],
  ["Effort and risk", "High (everything by hand)", "Low to medium", "Medium"],
], [16, 26, 29, 29], "Table 7. Comparison of candidate designs"));
body.push(P("We choose design B. It recovers from a failed laptop without extra code, gives correct per session results with a single regrouping, and it already works: Spark's output is identical to the baseline's on the 35 line test file (with all three ways of grouping) and on the 1% sample. Its costs (Spark's own overhead, tasks slowing each other down and network traffic) are measured in Section 3 and limited by targets T1 to T5."));

// 7. Prediction
body.push(H1("7. Performance Prediction"));
body.push(P(`**Amdahl's law (fixed amount of data).** If a fraction f of the work cannot be split up, p processors give at most S(p) = 1 / (f + (1 − f)/p). With f = ${f2(S.f_profile)} alone, 4 threads would give ${f2(1 / (S.f_profile + (1 - S.f_profile) / 4))}×. When we also include the measured slowdown of tasks sharing a computer, the run time becomes T(p) = T_serial + k·W/p, where W is the work that can be split, and the prediction becomes **${f2(single(2).speedup)}× with 2 threads and ${f2(single(4).speedup)}× with 4 threads**. We assume k stays the same at 4 threads, and Part 2 checks this. The 8 thread setting uses hyper threads that share the 4 physical cores, so we predict no further gain.`));
body.push(P(`**Gustafson's law (data grows with the number of laptops).** S(N) = N − f(N − 1). In weak scaling every laptop gets the same amount of data, and f = ${f2(S.f_full)} gives ${f2(S.gustafson_3)}× on three laptops if sending data over the network were free. Table 8 adds the network cost.`));
body.push(P(`**Network cost.** One exchange takes about T_comm = n·α + B_remote·β, where α is the delay per message, β is the time per byte (1 ÷ bandwidth) and B_remote = B·(N − 1)/N is the part of the exchanged data that has to leave its laptop. The time on N laptops is then T(N) = T_serial + k·W/(4N) + T_comm(N), with T_serial = ${f1(S.serial_s)} s, one core task work W = ${int(S.t1_full_pred_s - S.serial_s)} s and exchanged data B ≈ ${int(S.shuffle_full_MB)} MB for the full month (10 times the measured values for 10% of the data). Network speed and 4 cores per laptop are **assumptions** until Part 3 measures them, so Table 8 shows three networks.`));
body.push(...table([
  ["Network (assumed speed)", "1 laptop", "2 laptops", "3 laptops", "Speedup 3 vs 1", "Network share (3)", "Weak scaling efficiency (3)"],
  ...Object.entries(N.assumed.bandwidth_MBps).map(([name, bw]) => [
    `${name}, ${bw} MB/s`, `${f1(cluster(bw, 1).predicted_s)} s`, `${f1(cluster(bw, 2).predicted_s)} s`,
    `${f1(cluster(bw, 3).predicted_s)} s`, `${f2(cluster(bw, 3).speedup)}×`, pct(cluster(bw, 3).shuffle_share), pct(cluster(bw, 3).weak_eff)]),
], [26, 10, 10, 10, 13, 13, 18], `Table 8. Predicted run times for the full month (one computer program measured: ${f1(S.baseline_full_s)} s)`));
body.push(...figure("fig_prediction.png", 4.0, "Figure 4. Predicted speedup: (a) threads on one laptop, (b) number of laptops for three networks."));
body.push(P(`The main risk is the network: on a phone hotspot, half of the three laptop run would be spent sending data (speedup only ${f2(cluster(BW[0], 3).speedup)}×), so we will use a dedicated router. Targets T1 to T5 are set just below the router predictions, where three laptops are expected to finish the month in ${f1(cluster(BW[1], 3).predicted_s)} s, ${f1(S.baseline_full_s / cluster(BW[1], 3).predicted_s)} times faster than the one computer program.`));

// 8. Plans
body.push(H1("8. Test Plan, Experiment Plan and Work Plan"));
body.push(P("**Tests.** Correctness is checked at three levels, and all tests pass. The baseline (18 tests) and the Spark job (27 tests, with 2 threads and all three ways of grouping) must both reproduce answers worked out by hand for the 35 line test file. On the 1% sample (424,488 rows) the baseline and Spark output files must be identical. Every later full run and failure run is checked the same way (compare.py must print IDENTICAL)."));
body.push(...table([
  ["Experiment (part)", "Settings", "What is measured"],
  ["Thread scaling (P2)", "1, 2, 4 and 8 threads on one computer", "Speedup against 1 thread and against the baseline, efficiency"],
  ["Ways of grouping by session (P2)", "none / hash / range, 8 to 400 groups", "Time, slowest vs typical task"],
  ["Shared variable mistake, Python vs built-in functions (P2)", "Ordinary variable vs accumulator, cleaning step written both ways", "Wrong vs correct count, time"],
  ["Uneven work and salting (P2)", "K = 1, 4, 16, automatic tuning off and on", "Slowest vs typical task (T6)"],
  ["Strong and weak scaling (P3)", "1, 2, 3 laptops, full month and its thirds", "Speedup, efficiency, Karp Flatt, network share (T2 to T5)"],
  ["Fault tolerance (P3)", "Stop PC-2 halfway through the session step", "Extra time, identical output (T7, T8)"],
], [33, 36, 31], "Table 9. Experiment plan (each setting: 1 warm up + 5 runs, median)"));
body.push(...table([
  ["Dates", "Work", "Owner"],
  ["30 Nov to 7 Dec", "Design, baseline, Spark job, tests, profiling, this report", "All"],
  ["8 to 14 Dec", "One computer experiments, progress report", "M1: grouping, salting · M2: shared variable, Python functions · M3: benchmarks, plots"],
  ["15 to 21 Dec", "Three laptop cluster, scaling and failure runs, dashboard, final report, demo", "M1: cluster, failures · M3: scaling, dashboard · M2: correctness, report"],
], [16, 36, 48], "Table 10. Work plan and division of work (Git history records each member's contributions)"));

// References
body.push(H1("References and Acknowledgements"));
[
  "P. Pacheco and M. Malensek, An Introduction to Parallel Programming, 2nd ed., Morgan Kaufmann, 2021.",
  "A. Grama, A. Gupta, G. Karypis and V. Kumar, Introduction to Parallel Computing, 2nd ed., Addison-Wesley, 2003.",
  "Apache Spark 4.3 documentation. https://spark.apache.org/docs/latest/",
  "M. Kechinov, eCommerce behavior data from multi category store, Kaggle. https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store",
  "I. Foster, Designing and Building Parallel Programs, Addison-Wesley, 1995 (PCAM method, Chapter 2).",
].forEach((r, i) => body.push(P(`[${i + 1}] ${r}`, { size: SMALL, after: 30, align: AlignmentType.LEFT })));
body.push(P("Software: Apache Spark / PySpark 4.3.0 (Apache License 2.0), OpenJDK 21, Python 3.14, pytest, matplotlib. AI tools: Claude (Anthropic), used through Claude Code for planning and code assistance.", { size: SMALL, align: AlignmentType.LEFT }));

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
