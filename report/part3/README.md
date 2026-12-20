# Part 3 final report

## Regenerate
```bash
bash scripts/run_part3.sh              # on PC-1 with the cluster up -> results/timings.csv
python scripts/part3_analysis.py       # -> results/part3_summary.csv, part3_scaling.csv, part3_laws.csv, part3_targets.json, plots
NODE_PATH=<folder with docx@9.5.1>/node_modules node report/part3/build_report.js .
node report/part3/build_docs.js .         # VIVA_PART3.md and DEMO_SCRIPT.md -> Word files for the phone
powershell -File report/part1/topdf.ps1 <abs .docx path> <abs .pdf path>
```
Numbers not measured yet print as `<MEASURE>`. Text that explains results prints as `<ANALYSIS: ...>` and is
written by hand in `build_report.js` once the runs exist. `facts.json` holds facts that no script writes
(test count, network, kill timing); its `_sources` field says where each comes from.
