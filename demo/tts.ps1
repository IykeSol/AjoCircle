Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice("Microsoft Hazel Desktop")
$s.Rate = 0
$items = Get-Content -Raw -Encoding UTF8 "demo/script.json" | ConvertFrom-Json
foreach ($it in $items) {
  $n = "{0:D2}" -f [int]$it[0]
  $s.SetOutputToWaveFile("demo/audio/$n.wav")
  $s.Speak([string]$it[2])
}
$s.SetOutputToNull()
"ok"
