# Part 1 design report

- `CCP_Part1_Design_Report.pdf` — the submission (inside `CCP_Part1_233507_233577_233585.zip`, which is git-ignored).
- `CCP_Part1_Design_Report.docx` — editable copy.
- `Viva_Understanding.pdf` / `.docx` — plain-language study guide for the viva (not submitted); built by `build_viva.js` from the same numbers.

## Regenerate
```bash
python report/part1/predict.py     # medians from results/timings.csv -> numbers.json, predictions.csv, fig_profile/prediction.png
python report/part1/diagrams.py    # fig_architecture.png, fig_taskgraph.png, fig_pcam.png
npm install docx@9.5.1             # once, in any folder; report tooling only (not a project dependency)
node report/part1/build_report.js .           # -> CCP_Part1_Design_Report.docx
node report/part1/build_viva.js .             # -> Viva_Understanding.docx
powershell -File report/part1/topdf.ps1 <abs .docx path> <abs .pdf path>   # PDF via Microsoft Word
```
Every number in the report comes from `numbers.json` (computed from `results/timings.csv`) or `facts.json`
(script outputs listed in its `_sources` field). The only assumed values (LAN bandwidth, cores per laptop)
are in `ASSUMED` in `predict.py` and are labelled as assumptions in the report.
