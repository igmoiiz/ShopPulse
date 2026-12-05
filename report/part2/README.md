# Part 2 progress report

## Regenerate
```bash
bash scripts/run_part2.sh          # all Part 2 timed runs (~1.5 h, idle machine) -> results/timings.csv
python scripts/plots.py            # -> results/part2_summary.csv, part2_threads.csv, results/plots/*.png
NODE_PATH=<folder with docx@9.5.1>/node_modules node report/part2/build_report.js .
powershell -File report/part1/topdf.ps1 <abs .docx path> <abs .pdf path>
```
Numbers not measured yet print as `<MEASURE>`; result-dependent text is marked `<ANALYSIS ...>` and is
written by hand in `build_report.js` once the runs exist. `facts.json` holds the test count and the
equivalence result (update after running `pytest`).

## Discarded runs (kept in `results/timings_discarded.csv`)
- 6 Dec 2026, 00:58–02:43: 13 configurations ran while the PC was used for gaming → re-measured on an idle PC.
- The first 4 skew configurations: recorded only `task_skew` (heaviest stage = file read, which hides key skew) → re-run
  with `shuffle_skew` (stage that reads the most shuffle data = the join).
