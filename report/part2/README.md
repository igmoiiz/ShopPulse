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
