# Stores the App Store Connect API key as GitHub Actions secrets for the iOS TestFlight workflow.
# Nothing is printed. Needs the GitHub CLI (gh) logged in with access to the repo.
# Usage: pwsh scripts/set-ios-secrets.ps1 -KeyPath C:\path\AuthKey_XXXX.p8
param(
  [Parameter(Mandatory)][string]$KeyPath,
  [string]$Repo = 'alexroyandrew1-crypto/simplelift'
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $KeyPath -PathType Leaf)) { throw "No file at $KeyPath" }
function Read-Hidden($prompt) {
  $s = Read-Host $prompt -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
$keyId  = Read-Hidden 'App Store Connect Key ID'
$issuer = Read-Hidden 'Issuer ID'
$team   = Read-Hidden 'Apple Developer Team ID'
if (-not $keyId -or -not $issuer -or -not $team) { throw 'Key ID, Issuer ID and Team ID are all required.' }
# gh reads the value from stdin, so it never appears on a command line or in output.
Get-Content -LiteralPath $KeyPath -Raw | gh secret set ASC_KEY_P8 --repo $Repo
if ($LASTEXITCODE) { throw 'gh failed for ASC_KEY_P8' }
$keyId  | gh secret set ASC_KEY_ID --repo $Repo
if ($LASTEXITCODE) { throw 'gh failed for ASC_KEY_ID' }
$issuer | gh secret set ASC_ISSUER_ID --repo $Repo
if ($LASTEXITCODE) { throw 'gh failed for ASC_ISSUER_ID' }
$team   | gh secret set APPLE_TEAM_ID --repo $Repo
if ($LASTEXITCODE) { throw 'gh failed for APPLE_TEAM_ID' }
Write-Host 'Stored ASC_KEY_P8, ASC_KEY_ID, ASC_ISSUER_ID, APPLE_TEAM_ID.'
