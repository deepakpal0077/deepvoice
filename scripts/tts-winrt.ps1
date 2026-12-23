# Deepvoice - local speech renderer for Windows.
# Uses the built-in Windows speech engine (WinRT / OneCore voices such as Ravi & Heera),
# with a System.Speech (SAPI) fallback. Writes a 16-bit mono WAV file.

param(
  [switch]$List,
  [string]$TextFile = "",
  [string]$OutFile = "",
  [string]$Voice = "",
  [string]$Rate = "1",
  [string]$Pitch = "1"
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$inv = [System.Globalization.CultureInfo]::InvariantCulture

function Clamp([double]$v, [double]$lo, [double]$hi) {
  if ($v -lt $lo) { return $lo }
  if ($v -gt $hi) { return $hi }
  return $v
}

# --- Load WinRT speech APIs (Windows PowerShell 5.1) -------------------------
$winrtReady = $false
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $script:asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
  if ($script:asTaskGeneric) { $winrtReady = $true }
} catch { $winrtReady = $false }

function Await-WinRt($op, [Type]$resultType) {
  $asTask = $script:asTaskGeneric.MakeGenericMethod($resultType)
  $task = $asTask.Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  return $task.Result
}

if ($List) {
  if ($winrtReady) {
    try {
      foreach ($v in [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices) {
        Write-Output ("{0}|{1}|{2}" -f $v.DisplayName, $v.Language, $v.Gender)
      }
      exit 0
    } catch { }
  }
  try {
    Add-Type -AssemblyName System.Speech
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    foreach ($v in $s.GetInstalledVoices()) {
      if ($v.Enabled) {
        $i = $v.VoiceInfo
        Write-Output ("{0}|{1}|{2}" -f $i.Name, $i.Culture.Name, $i.Gender)
      }
    }
    $s.Dispose()
    exit 0
  } catch {
    [Console]::Error.WriteLine("Could not list voices: " + $_.Exception.Message)
    exit 1
  }
}

if (-not $TextFile -or -not (Test-Path -LiteralPath $TextFile)) {
  [Console]::Error.WriteLine("Text file not found.")
  exit 1
}
if (-not $OutFile) {
  [Console]::Error.WriteLine("Output file not specified.")
  exit 1
}

$text = [System.IO.File]::ReadAllText($TextFile, [System.Text.Encoding]::UTF8)
$rateVal = Clamp ([double]::Parse($Rate, $inv)) 0.4 2.0
$pitchVal = Clamp ([double]::Parse($Pitch, $inv)) 0.4 2.0
$tmpOut = $OutFile + ".part"
$winrtErr = ""

# --- Primary: WinRT (OneCore voices) ----------------------------------------
try {
  if (-not $winrtReady) { throw "WinRT speech is not available on this system." }
  $synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
  $voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
  $pick = $null
  if ($Voice) {
    $pick = $voices | Where-Object { $_.DisplayName -like "*$Voice*" -or $_.Id -like "*$Voice*" } | Select-Object -First 1
  }
  if (-not $pick) { $pick = $voices | Where-Object { $_.Language -like "en-IN*" } | Select-Object -First 1 }
  if (-not $pick) { $pick = $voices | Where-Object { $_.Language -like "en-*" } | Select-Object -First 1 }
  if (-not $pick) { $pick = $voices | Select-Object -First 1 }
  if (-not $pick) { throw "No Windows speech voices are installed." }
  $synth.Voice = $pick

  $lang = if ($pick.Language) { $pick.Language } else { "en-IN" }
  $ratePct = [int][Math]::Round(($rateVal - 1.0) * 100)
  $pitchPct = [int][Math]::Round(($pitchVal - 1.0) * 100)
  $rateStr = if ($ratePct -ge 0) { "+" + $ratePct + "%" } else { [string]$ratePct + "%" }
  $pitchStr = if ($pitchPct -ge 0) { "+" + $pitchPct + "%" } else { [string]$pitchPct + "%" }
  $escaped = [System.Security.SecurityElement]::Escape($text)
  $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='$lang'><prosody pitch='$pitchStr' rate='$rateStr'>$escaped</prosody></speak>"

  try {
    $stream = Await-WinRt ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  } catch {
    # Some voices reject prosody markup - fall back to plain text.
    $stream = Await-WinRt ($synth.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  }

  $size = [uint32]$stream.Size
  if ($size -le 0) { throw "The speech engine returned an empty stream." }
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  [void](Await-WinRt ($reader.LoadAsync($size)) ([uint32]))
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  $reader.Dispose()
  $stream.Dispose()

  [System.IO.File]::WriteAllBytes($tmpOut, $bytes)
  Move-Item -Force -LiteralPath $tmpOut -Destination $OutFile
  Write-Output ("OK|" + $pick.DisplayName + "|" + $lang + "|winrt")
  exit 0
} catch {
  $winrtErr = $_.Exception.Message
  Remove-Item -Force -ErrorAction SilentlyContinue $tmpOut
}

# --- Fallback: System.Speech (SAPI desktop voices) --------------------------
try {
  Add-Type -AssemblyName System.Speech
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $installed = @($s.GetInstalledVoices() | Where-Object { $_.Enabled })
  $pick = $null
  if ($Voice) { $pick = $installed | Where-Object { $_.VoiceInfo.Name -like "*$Voice*" } | Select-Object -First 1 }
  if (-not $pick) { $pick = $installed | Where-Object { $_.VoiceInfo.Culture.Name -like "en-IN*" } | Select-Object -First 1 }
  if (-not $pick) { $pick = $installed | Where-Object { $_.VoiceInfo.Culture.Name -like "en-*" } | Select-Object -First 1 }
  if (-not $pick) { $pick = $installed | Select-Object -First 1 }
  if (-not $pick) { throw "No SAPI speech voices are installed." }

  $s.SelectVoice($pick.VoiceInfo.Name)
  $rateInt = Clamp ([Math]::Round(($rateVal - 1.0) * 8)) -10 10
  $s.Rate = [int]$rateInt
  $s.SetOutputToWaveFile($OutFile)
  $s.Speak($text)
  $s.Dispose()
  Write-Output ("OK|" + $pick.VoiceInfo.Name + "|" + $pick.VoiceInfo.Culture.Name + "|sapi")
  exit 0
} catch {
  [Console]::Error.WriteLine("Speech synthesis failed. WinRT: " + $winrtErr + " | SAPI: " + $_.Exception.Message)
  exit 1
}
