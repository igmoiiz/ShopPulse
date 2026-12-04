param([string]$docx, [string]$pdf)
$word = New-Object -ComObject Word.Application
$word.Visible = $false
try {
  $doc = $word.Documents.Open($docx, $false, $true)
  $doc.ExportAsFixedFormat($pdf, 17)   # 17 = wdExportFormatPDF
  "pages: " + $doc.ComputeStatistics(2) # 2 = wdStatisticPages
  $doc.Close($false)
} finally { $word.Quit() }
