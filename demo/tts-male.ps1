# Narration with a male Windows voice (Microsoft George, en-GB) via the WinRT speech engine.
# Writes demo/audio/NN.wav for each line of demo/script.json.
# usage (from repo root): powershell -ExecutionPolicy Bypass -File demo/tts-male.ps1 [-Only 3]
param([int]$Only = 0, [double]$Rate = 0.95)

Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Await($op, [Type]$t) {
  $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op))
  $task.Wait() | Out-Null
  $task.Result
}

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -like '*George*' } | Select-Object -First 1
if (-not $voice) { throw "Microsoft George voice not found" }
$synth.Voice = $voice
$synth.Options.SpeakingRate = $Rate

$items = Get-Content -Raw -Encoding UTF8 "demo/script.json" | ConvertFrom-Json
New-Item -ItemType Directory -Force "demo/audio" | Out-Null
foreach ($it in $items) {
  $n = [int]$it[0]
  if ($Only -and $n -ne $Only) { continue }
  $stream = Await ($synth.SynthesizeTextToStreamAsync([string]$it[2])) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  $size = [uint32]$stream.Size
  Await ($reader.LoadAsync($size)) ([uint32]) | Out-Null
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  [IO.File]::WriteAllBytes((Join-Path (Get-Location) ("demo/audio/{0:D2}.wav" -f $n)), $bytes)
  "wrote {0:D2}.wav ({1} bytes)" -f $n, $size
}
