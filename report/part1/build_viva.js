// Builds report/part1/Viva_Understanding.docx: a plain-language study guide for the Part 1 viva.
// Numbers come from numbers.json and facts.json (the same files as the design report).
// Usage: node report/part1/build_viva.js <repo-root>      (needs: npm install docx@9.5.1)
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, AlignmentType, WidthType,
  ShadingType, BorderStyle, LevelFormat, PageNumber, Footer, HeadingLevel, PageBreak,
} = require("docx");

const ROOT = process.argv[2] || ".";
const DIR = path.join(ROOT, "report", "part1");
const N = JSON.parse(fs.readFileSync(path.join(DIR, "numbers.json"), "utf8"));
const F = JSON.parse(fs.readFileSync(path.join(DIR, "facts.json"), "utf8"));
const S = N.summary;

const FONT = "Times New Roman";
const BODY = 24, SMALL = 22;
const PAGE_W = 11906, MARGIN = 1247;
const TEXT_W = PAGE_W - 2 * MARGIN;

const f1 = (x) => Number(x).toFixed(1);
const f2 = (x) => Number(x).toFixed(2);
const pct = (x) => (100 * x).toFixed(0) + "%";
const int = (x) => Math.round(x).toLocaleString("en-US");

const pred = N.predictions;
const single = (p) => pred.find((r) => r.scenario.startsWith("single") && r.cores === p);
const cluster = (bw, n) => pred.find((r) => r.scenario.startsWith("cluster") && r.bandwidth_MBps === bw && r.nodes === n);
const [HOT, ROUTER, ETH] = Object.values(N.assumed.bandwidth_MBps);
const T = F.targets;
const work = S.t1_full_pred_s - S.serial_s;          // one-core task work for the month
const commRouter = cluster(ROUTER, 3).shuffle_share * cluster(ROUTER, 3).predicted_s;

// ---------------------------------------------------------------- helpers
function runs(text, size = BODY, extra = {}) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) =>
    part.startsWith("**")
      ? new TextRun({ text: part.slice(2, -2), bold: true, font: FONT, size, ...extra })
      : new TextRun({ text: part, font: FONT, size, ...extra }));
}
const P = (text, after = 120) => new Paragraph({ children: runs(text), spacing: { after, line: 276 } });
const H1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text, font: FONT })] });
const H2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text, font: FONT })] });
const B = (text) => new Paragraph({ children: runs(text), numbering: { reference: "bullets", level: 0 }, spacing: { after: 60, line: 276 } });
const Nn = (text) => new Paragraph({ children: runs(text), numbering: { reference: "steps", level: 0 }, spacing: { after: 60, line: 276 } });
// A shaded "remember this" box (single-cell table)
function note(text) {
  return [new Table({
    width: { size: TEXT_W, type: WidthType.DXA }, columnWidths: [TEXT_W],
    rows: [new TableRow({ children: [new TableCell({
      width: { size: TEXT_W, type: WidthType.DXA },
      shading: { fill: "FFF4D6", type: ShadingType.CLEAR, color: "auto" },
      borders: { top: bd, bottom: bd, left: { style: BorderStyle.SINGLE, size: 18, color: "E0A800" }, right: bd },
      margins: { top: 80, bottom: 80, left: 160, right: 120 },
      children: [new Paragraph({ children: runs(text), spacing: { after: 0, line: 276 } })],
    })] })],
  }), new Paragraph({ children: [], spacing: { after: 100 } })];
}
const bd = { style: BorderStyle.SINGLE, size: 4, color: "9A9A9A" };
function table(rows, widthsPct) {
  const widths = widthsPct.map((w) => Math.round((w / 100) * TEXT_W));
  widths[widths.length - 1] = TEXT_W - widths.slice(0, -1).reduce((a, b) => a + b, 0);
  return [new Table({
    width: { size: TEXT_W, type: WidthType.DXA }, columnWidths: widths,
    rows: rows.map((cells, r) => new TableRow({
      tableHeader: r === 0, cantSplit: true,
      children: cells.map((cell, c) => new TableCell({
        borders: { top: bd, bottom: bd, left: bd, right: bd }, width: { size: widths[c], type: WidthType.DXA },
        shading: r === 0 ? { fill: "DCE6F2", type: ShadingType.CLEAR, color: "auto" } : undefined,
        margins: { top: 50, bottom: 50, left: 90, right: 90 },
        children: [new Paragraph({ children: runs(r === 0 ? `**${cell}**` : String(cell), SMALL), spacing: { after: 0, line: 264 } })],
      })),
    })),
  }), new Paragraph({ children: [], spacing: { after: 120 } })];
}
// Question and answer pair
const QA = (q, a) => [
  new Paragraph({ children: runs(`Q: ${q}`, BODY, { bold: true, color: "1F3864" }), spacing: { before: 100, after: 40 }, keepNext: true }),
  P(`A: ${a}`, 80),
];

// ---------------------------------------------------------------- content
const body = [];

// Title page
body.push(
  new Paragraph({ spacing: { before: 2200, after: 200 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: "Viva Understanding", font: FONT, size: 44, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 },
    children: [new TextRun({ text: "ShopPulse — CCP Part 1 explained in simple words", font: FONT, size: 28, italics: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 }, children: runs("Parallel and Distributed Computing (CS-426), BSCS-VII") }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: runs("Abdul Moaiz (233507) · Abdullah Nadeem (233577) · Shah Abdullah (233585)") }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 600 }, children: runs("A study guide, not a submission. Read it with the design report open next to it.", SMALL, { italics: true }) }),
  new Paragraph({ children: [new PageBreak()] }),
);

// 0
body.push(H1("How to use this guide"));
body.push(B("Each section starts with the **simple idea**, then **how** we did it, then **why**."));
body.push(B("Yellow boxes are the sentences to remember and say in the viva."));
body.push(B("Section 13 is a list of likely questions with short answers. Section 14 is a one-page list of numbers."));
body.push(B("Every number here was produced by our scripts (results/timings.csv). If the examiner asks “where does this number come from?”, the answer is always “from a script in the repository”."));

// 1
body.push(H1("1. The project in one minute"));
body.push(P(`An online shop records every click: someone **views** a product, puts it in the **cart**, or **buys** it. One month of these clicks is a ${f2(F.oct_gb)} GB file with ${int(F.oct_rows)} rows. The shop wants answers: how many views turn into purchases, which carts are abandoned, what sells best and when, and which sessions look like bots.`));
body.push(P(`A normal one-core Python program takes **${f1(S.baseline_full_s / 60)} minutes and ${f1(S.baseline_full_peak_mb / 1024)} GB of memory** for one month. If it crashes, it starts again from zero. Our project, **ShopPulse**, uses **Apache Spark** to split the work across **3 ordinary laptops**, each using several cores. It gives exactly the same answers as the simple program, and it keeps going if one laptop is switched off in the middle.`));
body.push(...note(`**Say this:** “We analyse ${f2(F.oct_gb)} GB of shop clicks on a 3-laptop Spark cluster. The output is byte-for-byte identical to a simple sequential program, and the job survives losing a laptop.”`));

// 2 Glossary
body.push(H1("2. Key words in plain English"));
body.push(...table([
  ["Word", "Simple meaning"],
  ["Sequential / baseline", "One program doing everything step by step on one core. Ours is baseline/baseline.py. It is the “answer key” we compare against."],
  ["Parallel", "Doing several parts of the work at the same time."],
  ["Shared memory", "Several threads on one computer that can all see the same memory. In Spark: one executor (one JVM) runs several task threads that share its memory."],
  ["Distributed", "Work spread over several computers that talk over a network. They do not share memory; they send messages."],
  ["Node", "One computer in the cluster. We have 3 laptops: PC-1, PC-2, PC-3."],
  ["Core / thread", "A core is a real processing unit. A thread is one stream of work. Our test PC has 4 physical cores and 8 threads (hyper-threading: 2 threads share each core)."],
  ["Driver", "The “manager” program (on PC-1). It plans the job, hands out tasks, collects the small results and writes the CSV files."],
  ["Master / Worker", "Spark's cluster manager. The master keeps a list of workers; each worker starts an executor on its laptop."],
  ["Executor", "The program on each laptop that actually does the work. It runs several tasks at once (one per core)."],
  ["Partition", "One slice of the data. Spark splits the file into many slices."],
  ["Task", "The work done on one partition. One partition = one task."],
  ["Stage", "A group of tasks that can run without waiting for other data. A new stage starts after every shuffle."],
  ["Shuffle", "Moving rows between partitions (and between laptops) so that all rows with the same key end up together. It is the expensive part: disk + network."],
  ["Cache", "Keep data in memory after the first time so we do not read and clean the file again."],
  ["Lineage", "Spark's written “recipe” of how each partition was made (read file → clean → group …). If a partition is lost, Spark follows the recipe again."],
  ["Skew", "Some keys have far more rows than others, so a few tasks take much longer. Everyone waits for the slowest task."],
  ["Salting", "Fixing skew: split a big key into K smaller keys, add them up, then combine the K results."],
  ["Speedup S(p)", "How many times faster: S = T(1) / T(p). If 1 core takes 100 s and 4 cores take 25 s, S = 4."],
  ["Efficiency E(p)", "Speedup per core: E = S / p. 1.0 (100%) is perfect."],
  ["Serial fraction f", "The part of the work that can never run in parallel (only one thing can do it)."],
  ["Strong scaling", "Same data, more computers → it should get faster."],
  ["Weak scaling", "More data AND more computers in the same ratio → time should stay the same."],
  ["Median of 5", "Run 5 times, sort the times, take the middle one. One unlucky slow run does not affect it."],
  ["Warm-up run", "One run we do not count. It loads the file into the OS cache and warms up Java, so the timed runs are fair."],
], [22, 78]));

// 3
body.push(H1("3. The data and the problem"));
body.push(H2("What the data looks like"));
body.push(P("Each row is one click with 9 columns: time, event type (view / cart / purchase / remove_from_cart), product id, category id, category name, brand, price, user id and session id. Some category, brand and session values are empty."));
body.push(...table([
  ["File", "Size", "Rows", "Use"],
  ["2019-Oct.csv", `${f2(F.oct_gb)} GB`, int(F.oct_rows), "Main file for all experiments"],
  ["2019-Nov.csv", `${f2(F.nov_gb)} GB`, int(F.nov_rows), "Extra data (not used yet)"],
  ["data/sample.csv", "57 MB", "424,488", "Every 100th row of October: quick checks"],
  ["data/subset_10pct.csv", "~0.6 GB", int(F.subset_rows), "First 10% of October: profiling"],
], [26, 14, 18, 42]));
body.push(P("The brief needs at least 1 GB or 10 million rows. October alone is well above both."));
body.push(H2("The six answers we produce"));
body.push(Nn("**Funnel:** for each category and each brand, how many views, carts and purchases, and the revenue."));
body.push(Nn("**Trends:** views, carts, purchases and revenue for every hour of every day."));
body.push(Nn("**Product stats:** the same numbers per product. The dashboard uses this for top sellers and for products that are viewed a lot but never bought."));
body.push(Nn("**Cart abandonment:** sessions that put something in the cart but never bought anything, and which products were left behind."));
body.push(Nn("**Bot sessions:** sessions with too many views too fast (at least 300 views, and at least 30 views per minute)."));
body.push(Nn("**Summary:** how many rows were read, how many were broken (malformed), how many had no session."));
body.push(H2("Our assumptions (say them clearly)"));
body.push(B("Every laptop has its **own copy** of the file at the same path. We do not use HDFS (a shared file system)."));
body.push(B("At most **one** worker laptop fails in a run. The driver laptop (PC-1) does not fail."));
body.push(B("We **keep duplicate rows**. We measured them: " + F.dup_rate + ". Removing them exactly in plain Python would need a huge amount of memory, and both programs must see the same input."));
body.push(B("Licence on Kaggle: “Data files © Original Authors”. User ids are just numbers (no names or emails), so there is no personal data."));

// 4 Correctness
body.push(H1("4. How we make sure the answers are correct"));
body.push(P("The brief says the parallel answer must match the sequential answer “exactly or within a justified tolerance”. We chose the strongest option: the output files must be **byte-for-byte identical**. We check this with scripts/compare.py, which prints IDENTICAL or the first line that differs."));
body.push(H2("Why exact equality is possible"));
body.push(Nn("**Only whole numbers in the output.** Counts are whole numbers. Prices are turned into **cents** (35.79 → 3579) using Python's Decimal / Spark's decimal type, never floating point."));
body.push(Nn("**Adding whole numbers does not care about order.** (a + b) + c is always equal to a + (b + c). So it does not matter how Spark splits the data, in which order tasks finish, or whether a task is run twice after a failure."));
body.push(Nn("**Floats would break this.** With floats, (0.1 + 0.2) + 0.3 is not exactly equal to 0.1 + (0.2 + 0.3). Different splitting would change the last digits."));
body.push(Nn("**Time is cut as text, not converted.** The date is the first 10 characters of the time string and the hour is characters 12–13. No time-zone maths that could differ."));
body.push(Nn("**Fixed tie-breaking and sorting.** A session's user id is the smallest one seen. Every output file is sorted before it is written."));
body.push(H2("Two traps we found and fixed before writing code"));
body.push(B("**Broken rows.** Spark's CSV reader quietly fixes short rows (fills blanks) and drops extra columns, but Python's csv module does not. Then the two programs would disagree on how many rows are broken. **Fix:** both programs read plain lines and split them on commas in exactly the same way."));
body.push(B("**Division in the bot rule.** In Spark, “/” gives a decimal number, which could give a different answer right at the limit. **Fix:** we multiply instead of divide: views × 60 ≥ 30 × max(60, duration)."));
body.push(H2("How we proved it"));
body.push(B("**tiny.csv:** 35 lines we wrote by hand, including broken rows, empty values, a duplicate, an abandoned cart and a bot session. We worked out the correct answers **by hand** and saved them in tests/expected/."));
body.push(B("The baseline matches them (18 tests). Spark matches them with all three ways of splitting sessions (27 tests)."));
body.push(B("On the real 1% sample, baseline output == Spark output. In total **53 tests pass**."));
body.push(...note("**Say this:** “Our outputs contain only integers, and integer addition is associative and commutative, so partitioning, task order and task re-execution cannot change the result. That is why we can demand byte-identical output.”"));

// 5 Profiling
body.push(H1("5. What we measured (profiling) and what it told us"));
body.push(H2("How we measured"));
body.push(B("Machine: Xeon E3-1270 v3, 4 cores / 8 threads, 32 GB RAM, hard disk."));
body.push(B("Each setting: 1 warm-up run (not counted) + 5 timed runs → we report the **median**."));
body.push(B("We used the **first 10%** of October (not every 10th row) because rows are in time order, so sessions stay complete. That matters for memory and session work."));
body.push(H2("The results"));
body.push(...table([
  ["Run", "Time", "What it means"],
  ["Baseline, full October (1 run)", `${f1(S.baseline_full_s)} s (${f1(S.baseline_full_s / 60)} min), ${f1(S.baseline_full_peak_mb / 1024)} GB RAM`, "The problem: slow and memory-hungry"],
  ["Baseline, 10% subset", `${f1(S.baseline_subset_s)} s`, `Read + parse ${f1(S.baseline_parse_s)} s (${pct(S.baseline_parse_s / S.baseline_pass_s)}), adding up ${f1(S.baseline_pass_s - S.baseline_parse_s)} s, writing ${f2(S.baseline_write_s)} s`],
  ["Spark, 1 core, subset", `${f1(S.spark1_total_s)} s`, `${f1(S.spark1_compute_s)} s inside tasks + ${f1(S.serial_s)} s outside tasks`],
  ["Spark, 2 cores, subset", `${f1(S.spark2_total_s)} s`, `Only ${f2(S.pilot_speedup_2)}× faster than 1 core`],
], [30, 30, 40]));
body.push(H2("Hotspots (where the time goes)"));
body.push(P(`Python's profiler (cProfile) shows the most time in **${F.hotspots}**. Both work on **one row at a time** and one row does not depend on another. That is perfect for parallel work: different cores can handle different rows. The memory hotspot is the per-session dictionary (${f1(S.baseline_full_peak_mb / 1024)} GB for one month).`));
body.push(H2("The serial fraction: three numbers, and why they differ"));
body.push(P(`**(a) From the profile: f = ${f2(S.f_profile)}.** With one Spark core, ${f1(S.spark1_compute_s)} s of the ${f1(S.spark1_total_s)} s is spent inside tasks (that part can be split across cores). The other **${f1(S.serial_s)} s** is the driver planning the job, scheduling tasks, collecting results, sorting and writing files. That part cannot be split. So f = ${f1(S.serial_s)} ÷ ${f1(S.spark1_total_s)} = ${f2(S.f_profile)}.`));
body.push(P(`**(b) From the 2-core test (Karp–Flatt): e = ${f2(S.f_karp_flatt)}.** Speedup with 2 cores was S = ${f1(S.spark1_total_s)} ÷ ${f1(S.spark2_total_s)} = ${f2(S.pilot_speedup_2)}. Karp–Flatt turns a measured speedup into a “serial fraction”: e = (1/S − 1/p) ÷ (1 − 1/p) = (${f2(1 / S.pilot_speedup_2)} − 0.5) ÷ 0.5 = ${f2(S.f_karp_flatt)}.`));
body.push(P(`**Why (a) and (b) are so different.** The total time inside tasks went UP from ${f1(S.spark1_compute_s)} s (1 core) to ${f1(S.spark2_compute_s)} s (2 cores). So each task ran **${f2(S.k_task)}× slower** when two tasks ran side by side. They compete for memory bandwidth, CPU cache and Java's garbage collector. Karp–Flatt counts **every** overhead, not only serial code, so it is much higher. We call this slowdown **k = ${f2(S.k_task)}** and put it into our predictions.`));
body.push(P(`**(c) For the full month: f = ${f2(S.f_full)}.** The ${f1(S.serial_s)} s of driver work stays about the same, but the task work grows 10× (to ${int(work)} s). So f = ${f1(S.serial_s)} ÷ ${int(S.t1_full_pred_s)} ≈ ${f2(S.f_full)}. Bigger data → smaller serial fraction. This is the idea behind Gustafson's law.`));
body.push(...note(`**Say this:** “The serial part is only ${pct(S.f_profile)}. Our real single-node limit is contention: each task gets ${f2(S.k_task)}× slower when tasks share the machine. Karp–Flatt shows it, and our model includes it.”`));
body.push(...QA("Why is Spark on 1 core slower than plain Python?",
  "Spark has fixed costs: scheduling tasks, building the cache, writing shuffle files and running nine separate small jobs to collect the results. With one core and only 4 million rows these costs are not paid back. With more cores and more data they are. That is why we report speedup against both the baseline and Spark on 1 core."));
body.push(...QA("Why did you throw away some runs?",
  "The first five parse-only runs jumped between 24 s and 52 s because software was being installed on the same computer at the same time. We kept them in results/timings_discarded.csv, wrote down the reason, and re-ran them on a quiet machine (28.1–28.7 s)."));

// 6 Design
body.push(H1("6. The design: how the work is split and spread"));
body.push(H2("Step by step, one run"));
body.push(Nn(`**Split the file.** Spark cuts the file into pieces of at most 128 MB. October (5.67 GB) gives about **43 pieces**. Each piece is one task.`));
body.push(Nn("**Clean each piece.** Every task reads its own lines, checks them (right number of columns, valid price, valid time …), and turns them into clean rows. No data moves between laptops here."));
body.push(Nn("**Cache.** The clean rows are kept in memory so every analysis can reuse them without reading the file again."));
body.push(Nn("**Add up locally first.** Before sending anything, each task adds up its own rows per key (for example per category). This is called a map-side combine. It shrinks what has to be sent."));
body.push(Nn("**Shuffle by key.** The partial totals are sent so that all totals for the same key meet in one place, then added up. We use 48 shuffle partitions (4 × the 12 cores of the cluster), so there are always enough tasks to keep every core busy."));
body.push(Nn("**Sessions.** Abandonment and bot detection need **all events of one session together**. So we hash-partition by session id once (the same session always goes to the same partition), cache it and use it for both analyses."));
body.push(Nn("**Finish on the driver.** The final tables are small (under 50,000 rows). The driver collects them, sorts them and writes one CSV each."));
body.push(H2("Two levels of parallelism (the brief asks for both)"));
body.push(...table([
  ["Level", "Where", "How"],
  ["Distributed (between laptops)", "PC-1, PC-2, PC-3", "Spark's scheduler sends tasks to the executor on each laptop over the network."],
  ["Shared memory (inside a laptop)", "Each executor", "One Java process (JVM) runs 4 task threads at once. They share the same memory and cached data."],
  ["Serial (only one)", "Driver on PC-1", "Planning, collecting, sorting, writing."],
], [28, 22, 50]));
body.push(H2("Communication (what travels over the network)"));
body.push(P(`At the start, **nothing**: every laptop reads its own copy of the file. During the run: (1) **shuffle data** between stages, (2) small control messages (start this task, I am alive, task done), (3) the small final results. We measured the shuffle: **${f1(S.spark1_shuffle_MB)} MB** for the 10% subset, so about **${int(S.shuffle_full_MB)} MB** for the full month. We keep it small by adding up locally first, caching once, and partitioning by session only once.`));
body.push(H2("Synchronisation (who waits for whom)"));
body.push(B("Tasks **share nothing they can change**. Each task writes its own output. So there are **no locks** and no race conditions between tasks."));
body.push(B("The only waiting points: a new stage waits until all data from the previous stage exists, and the driver waits for the last stage before collecting."));
body.push(B("If we need a counter across tasks, we use a Spark **accumulator** (Spark sends the task's updates back to the driver). In Part 2 we show the classic bug: adding to a normal driver variable inside a task changes only the task's own copy, so the driver still sees 0."));
body.push(H2("Load balancing (keeping every core busy)"));
body.push(B("**More partitions than cores + dynamic scheduling:** whenever a core is free it takes the next task. A faster laptop simply does more tasks, so the laptops do not need to be equal."));
body.push(B("**Skew:** some keys are huge (the category “unknown”, very long bot sessions). Fix in Part 2: **salting** (split the big key into K parts, add up, combine)."));
body.push(B("**AQE is switched off** in experiments. AQE is Spark's automatic tuning. It would fix skew by itself and hide exactly what we want to measure. We do one run with it on, for comparison."));

// 7 Fault tolerance
body.push(H1("7. What happens when a laptop dies"));
body.push(...table([
  ["Question", "Our answer"],
  ["What failure do we handle? (failure model)", "One worker laptop or its executor stops suddenly at any time (process killed or laptop switched off). A laptop cut off from the network counts as stopped. We do not handle the driver laptop failing, or a laptop sending wrong data on purpose."],
  ["How does Spark notice? (detection)", "If the process is killed, its network connection closes and Spark knows at once. Otherwise it notices missing heartbeats (“I am alive” messages every 10 s; the executor is declared lost after 120 s, a worker after 60 s)."],
  ["How does it recover?", "1) The lost tasks are run again on the other laptops (up to 4 tries per task). 2) If finished shuffle data was stored on the dead laptop, the next stage cannot fetch it (“fetch failure”), so Spark re-makes only the missing pieces by following the **lineage** recipe, reading the input from the other laptops' own copies."],
  ["Why is the answer still correct? (consistency)", "Tasks always give the same output for the same input and change nothing outside themselves. Values are whole numbers, so running a task twice changes nothing. Only the driver writes the output files, and only after the whole job has finished, so there are never half-written files. We check with compare.py → IDENTICAL."],
  ["What does it cost?", "Nothing when no failure happens (no checkpoints, no copies). When a failure happens: the detection time + redoing the lost work. Our target: at most " + T.recovery + "% extra time."],
], [26, 74]));
body.push(...QA("Why not MPI?", "Standard MPI stops the whole job when one process dies (the brief says this). We would have to write our own checkpoint-and-restart, our own data exchange and our own load balancing. Spark gives retry and recovery built in."));
body.push(...QA("What is lineage, in one sentence?", "It is the list of steps Spark used to make each piece of data (read this part of the file, clean it, group it), so a lost piece can be made again by repeating only those steps."));

// 8 Alternatives
body.push(H1("8. Why this design and not another"));
body.push(...table([
  ["", "A. MPI (C++)", "B. Spark, split by session ✔", "C. Spark, split by time"],
  ["If a laptop dies", "Whole job stops; we must write recovery", "Built-in retry + lineage", "Same as B"],
  ["Sessions correct?", "We must write the data exchange", "One shuffle puts each session in one place", `No: ${F.cross_hour_pct} of sessions cross an hour boundary and ${F.cross_date_pct} cross midnight, so they get cut in two`],
  ["Balancing work", "Fixed, by hand", "Many tasks, dynamic, salting", "Busy hours are much bigger than quiet ones"],
  ["Effort / risk", "High", "Low–medium", "Medium"],
], [16, 24, 30, 30]));
body.push(P("This is exactly the brief's conflict for our domain: “partition independence vs. globally correct results”. Splitting by time makes partitions independent, but a session that crosses a boundary would give a wrong (split) answer. We **measured** how often that happens (scripts/session_span.py) instead of guessing."));
body.push(...note("**Say this:** “We compared three designs. MPI has no built-in fault tolerance. Time partitioning splits 7.6% of sessions. Spark with hash partitioning by session gives correct sessions with one shuffle and recovers automatically.”"));

// 9 Prediction
body.push(H1("9. Predictions: the maths, step by step"));
body.push(H2("Amdahl's law (same data, more cores)"));
body.push(P("**Idea:** the serial part does not get faster, so it limits the speedup. **Formula:** S(p) = 1 ÷ ( f + (1 − f) ÷ p )."));
body.push(P(`With f = ${f2(S.f_profile)} and p = 4: S = 1 ÷ (${f2(S.f_profile)} + ${f2(1 - S.f_profile)} ÷ 4) = 1 ÷ (${f2(S.f_profile)} + ${f2((1 - S.f_profile) / 4)}) = **${f2(1 / (S.f_profile + (1 - S.f_profile) / 4))}×**. But plain Amdahl ignores the slowdown k we measured, so it is too optimistic.`));
body.push(H2("Our model (Amdahl + the measured slowdown)"));
body.push(P(`**Formula:** T(p) = serial + k × W ÷ p, where W = ${f1(S.spark1_compute_s)} s of task work on one core and k = ${f2(S.k_task)}.`));
body.push(P(`For 4 cores: T(4) = ${f1(S.serial_s)} + ${f1(S.spark1_compute_s)} × ${f2(S.k_task)} ÷ 4 = **${f1(single(4).predicted_s)} s**, so S = ${f1(S.spark1_total_s)} ÷ ${f1(single(4).predicted_s)} = **${f2(single(4).speedup)}×**. For 8 threads we predict no extra gain: there are only 4 real cores, and the 2 threads per core share it.`));
body.push(H2("Gustafson's law (more data with more computers)"));
body.push(P(`**Idea:** if the data grows with the cluster, the serial part becomes tiny and speedup stays close to the number of computers. **Formula:** S(N) = N − f × (N − 1). With f = ${f2(S.f_full)} and N = 3: S = 3 − ${f2(S.f_full)} × 2 = **${f2(S.gustafson_3)}×** (before network cost).`));
body.push(H2("The network cost model"));
body.push(P("**Formula:** T_comm = (number of blocks × α) + (bytes that leave a laptop × β), where α is the fixed cost per message and β = 1 ÷ bandwidth. With N laptops, a share (N − 1) ÷ N of the shuffled data has to leave its own laptop. α is tiny for us (few, large blocks), so we ignore it."));
body.push(P(`**Full cluster model:** T(N) = serial + k × W ÷ (4 × N) + T_comm, with W = ${int(work)} s for the full month (10 × the subset) and shuffle data B = ${int(S.shuffle_full_MB)} MB.`));
body.push(P(`**Worked example, 3 laptops on a 5 GHz router (${ROUTER} MB/s):**`));
body.push(Nn(`Compute: ${f1(S.serial_s)} + ${int(work)} × ${f2(S.k_task)} ÷ 12 = ${f1(cluster(ROUTER, 3).predicted_s - commRouter)} s`));
body.push(Nn(`Network: ${int(S.shuffle_full_MB)} MB × 2/3 ÷ ${ROUTER} MB/s = ${f1(commRouter)} s`));
body.push(Nn(`Total: **${f1(cluster(ROUTER, 3).predicted_s)} s**. One laptop: ${f1(cluster(ROUTER, 1).predicted_s)} s. Speedup = **${f2(cluster(ROUTER, 3).speedup)}×**, network share = ${pct(cluster(ROUTER, 3).shuffle_share)}, and ${f1(S.baseline_full_s / cluster(ROUTER, 3).predicted_s)}× faster than the baseline.`));
body.push(...table([
  ["Network (assumed speed)", "3-laptop time", "Speedup vs 1 laptop", "Network share", "Weak-scaling efficiency"],
  ...[[HOT, "Phone hotspot"], [ROUTER, "5 GHz router"], [ETH, "Gigabit Ethernet"]].map(([bw, name]) => [
    `${name} (${bw} MB/s)`, `${f1(cluster(bw, 3).predicted_s)} s`, `${f2(cluster(bw, 3).speedup)}×`,
    pct(cluster(bw, 3).shuffle_share), pct(cluster(bw, 3).weak_eff)]),
], [30, 17, 19, 16, 18]));
body.push(...note(`**Say this:** “The network decides how well we scale. On a phone hotspot half the time is network and we get only ${f2(cluster(HOT, 3).speedup)}×, so we will use a router or Ethernet.”`));
body.push(...QA("Which numbers are assumptions?", "The network speed and the 4 cores per laptop. We will measure both in Part 3. Also k was measured with 2 threads and we assume it stays the same with 4; Part 2 checks this. Everything else is measured."));

// 10 Targets
body.push(H1("10. Our targets and how we picked them"));
body.push(P("Each target is a little **below** the prediction, so a small model error does not make us fail it. Each one can be checked with a script."));
body.push(...table([
  ["#", "Target", "Prediction", "Target value"],
  ["T1", "One laptop: 4 threads vs 1", `${f2(single(4).speedup)}×`, `≥ ${T.single4}×`],
  ["T2", "3 laptops vs 1 (same data)", `${f2(cluster(ROUTER, 3).speedup)}×`, `≥ ${T.strong3}×`],
  ["T3", "Full October on 3 laptops", `${f1(cluster(ROUTER, 3).predicted_s)} s`, `≤ ${T.time3} min`],
  ["T4", "Weak-scaling efficiency at 3 laptops", pct(cluster(ROUTER, 3).weak_eff), `≥ ${T.weak3}%`],
  ["T5", "Share of time spent on the network", pct(cluster(ROUTER, 3).shuffle_share), `≤ ${T.shuffle}%`],
  ["T6", "Salting: slowest task ÷ typical task", "—", "at least halved"],
  ["T7", "Laptop killed during the run", "—", "finishes by itself, output IDENTICAL"],
  ["T8", "Extra time caused by the failure", "—", `≤ ${T.recovery}%`],
], [7, 43, 20, 30]));

// 11 Plans
body.push(H1("11. Test plan, experiment plan, work plan"));
body.push(H2("Tests (all already pass)"));
body.push(B("Baseline vs hand-made answers (tiny.csv) — 18 tests."));
body.push(B("Spark vs the same answers, with 3 ways of splitting sessions — 27 tests."));
body.push(B("Baseline vs Spark on the 1% sample (424,488 rows)."));
body.push(B("Later: full October on the cluster, and with a killed laptop → compare.py must say IDENTICAL."));
body.push(H2("Experiments (each: 1 warm-up + 5 runs, median)"));
body.push(B("**Part 2 (one laptop):** 1, 2, 4, 8 threads; three partitioning strategies; the race-condition demo; Python UDF vs built-in functions; skew and salting."));
body.push(B("**Part 3 (cluster):** 1, 2, 3 laptops (strong and weak scaling); compute time vs network time; kill a laptop mid-run."));
body.push(H2("Who does what"));
body.push(...table([
  ["Member", "Owns"],
  ["Abdul Moaiz (233507)", "Baseline, parsing and cleaning, tests, correctness; race demo and UDF experiment"],
  ["Abdullah Nadeem (233577)", "Spark job, partitioning and skew experiments, cluster setup, fault tolerance"],
  ["Shah Abdullah (233585)", "Benchmark scripts, metrics and plots, dashboard, putting the reports together"],
], [30, 70]));
body.push(P("The viva is individual, so **each of us must be able to explain all of it**, not only our own part."));

// 12 Tricky questions
body.push(H1("12. Weak points, and how to answer honestly"));
body.push(...QA("Is local[n] really “shared-memory parallelism”?", "Yes: n threads inside one Java process share one memory space and the same cached data. That is Java concurrency, which the brief allows. We will still confirm it with the instructor at the design review."));
body.push(...QA("Your 2-core speedup is only 1.32×. Is the design bad?", `No. The serial part is only ${pct(S.f_profile)}. The loss comes from tasks slowing each other down (k = ${f2(S.k_task)}) through shared memory bandwidth, cache and garbage collection. We found it by measuring, explained it with Karp–Flatt, and set our targets with it included.`));
body.push(...QA("What is the weakest part of your design?", "The driver laptop is a single point of failure (we state that it is outside our failure model). The second weak point is network speed during shuffles, which is why we insist on a router."));
body.push(...QA("Why local copies of the file instead of HDFS?", "Much simpler to set up. The cost: disk space is used three times, and Spark cannot choose “the laptop that has the data”, but every laptop has all the data anyway."));
body.push(...QA("Why two different samples?", "Every 100th row covers the whole month, which is good for checking correctness and trends. The first 10% keeps each session complete, which is needed to measure memory and session costs. The every-100th sample cuts sessions into pieces, so we cannot use it to tune the bot rule."));
body.push(...QA("The full-month baseline was run only once. Why?", "It takes almost 9 minutes, so we ran it once to get its time and memory. Our speedup predictions use the 10% subset, which was run 5 times."));

// 13 Quick Q&A
body.push(H1("13. Quick-fire viva questions"));
[
  ["What does ShopPulse do?", `It analyses ${f2(F.oct_gb)} GB of shop clicks on a 3-laptop Spark cluster, gives answers identical to a sequential program, and survives losing a laptop.`],
  ["Where is the shared-memory parallelism?", "Inside each executor: several task threads in one Java process share memory."],
  ["Where is the distributed parallelism?", "The driver splits the job into tasks and sends them to executors on 3 laptops; shuffles move data between them."],
  ["What is a shuffle and why is it expensive?", "Moving rows so equal keys meet. It writes to disk, sends over the network and reads back."],
  ["Why partition by session?", "Abandonment and bot detection need all events of one session together. Hash partitioning guarantees that."],
  ["Why integer cents?", "Integer addition gives the same result in any order; floats do not."],
  ["What is the serial fraction and how did you get it?", `The part that cannot run in parallel. Time outside tasks ÷ total time on 1 core = ${f2(S.f_profile)}.`],
  ["What is Karp–Flatt?", "A serial fraction worked out from a measured speedup. If it grows as you add cores, overhead is growing."],
  ["Amdahl vs Gustafson?", "Amdahl: fixed data, serial part limits speedup. Gustafson: data grows with the cluster, so the serial part shrinks."],
  ["Strong vs weak scaling?", "Strong: same data, more computers, should get faster. Weak: more data and more computers together, time should stay flat."],
  ["How does Spark survive a dead worker?", "It reruns the lost tasks elsewhere, and rebuilds lost shuffle data from lineage."],
  ["What was the driver-variable bug?", "Each task works on its own copy of the variable, so the driver never sees the change. Accumulators fix it."],
  ["Why are Python UDFs slow?", "Every row is sent from Java to a Python process and back. Built-in functions stay inside Java."],
  ["What is skew and how do you fix it?", "A few huge keys make a few tasks very slow. Salting splits each big key into smaller ones."],
  ["Why disable AQE?", "It changes partitioning automatically and would hide what we are measuring."],
  ["Why 48 shuffle partitions?", "About 4 per core for 12 cores, so a free core always has a task to pick up."],
  ["Why median of 5 and a warm-up?", "The warm-up loads caches so the runs are fair; the median ignores one unlucky run."],
  ["How did you choose the targets?", "From our measured profile and model, set a little below each prediction."],
].forEach(([q, a]) => body.push(...QA(q, a)));

// 14 Numbers
body.push(H1("14. Numbers to remember"));
body.push(...table([
  ["Thing", "Number"],
  ["October file", `${f2(F.oct_gb)} GB, ${int(F.oct_rows)} rows`],
  ["Baseline, full month", `${f1(S.baseline_full_s)} s (${f1(S.baseline_full_s / 60)} min), ${f1(S.baseline_full_peak_mb / 1024)} GB RAM`],
  ["Baseline, 10% subset", `${f1(S.baseline_subset_s)} s (parsing ${pct(S.baseline_parse_s / S.baseline_pass_s)})`],
  ["Spark 1 core / 2 cores, subset", `${f1(S.spark1_total_s)} s / ${f1(S.spark2_total_s)} s → ${f2(S.pilot_speedup_2)}×`],
  ["Serial fraction (profile / Karp–Flatt / full month)", `${f2(S.f_profile)} / ${f2(S.f_karp_flatt)} / ${f2(S.f_full)}`],
  ["Task slowdown k (2 threads)", `${f2(S.k_task)}×`],
  ["Shuffle (subset → full month)", `${f1(S.spark1_shuffle_MB)} MB → ${int(S.shuffle_full_MB)} MB`],
  ["Predicted: 4 threads", `${f2(single(4).speedup)}×`],
  ["Predicted: 3 laptops, router", `${f1(cluster(ROUTER, 3).predicted_s)} s, ${f2(cluster(ROUTER, 3).speedup)}×, network ${pct(cluster(ROUTER, 3).shuffle_share)}`],
  ["Sessions crossing an hour / midnight", `${F.cross_hour_pct} / ${F.cross_date_pct}`],
  ["Duplicate rows", F.dup_rate],
  ["Tests passing", "53"],
], [52, 48]));

// ---------------------------------------------------------------- document
const doc = new Document({
  creator: "ShopPulse team", title: "Viva Understanding — ShopPulse Part 1",
  styles: {
    default: { document: { run: { font: FONT, size: BODY } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 30, bold: true, color: "1F3864" }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 25, bold: true }, paragraph: { spacing: { before: 160, after: 60 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [
    { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 440, hanging: 240 } } } }] },
    { reference: "steps", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 440, hanging: 300 } } } }] },
  ] },
  sections: [{
    properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } }, titlePage: true },
    footers: {
      default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] }),
      first: new Footer({ children: [] }),
    },
    children: body,
  }],
});
Packer.toBuffer(doc).then((buf) => {
  const out = path.join(DIR, "Viva_Understanding.docx");
  fs.writeFileSync(out, buf);
  console.log("wrote", out);
});
