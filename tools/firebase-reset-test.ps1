# Clears the Christmas Zone wish data in Firebase (wishes, reports, counts, stats).
# Only for before launch / after testing. Admins (/admins) are kept.
# Run from the repository root:  & .\tools\firebase-reset-test.ps1
$fb = Join-Path $env:APPDATA "npm\firebase.cmd"
$args = @("--force", "--project", "ullimgames-ee784", "--instance", "ullimgames-ee784-default-rtdb")
foreach ($path in "/wishes", "/reports", "/reportCount", "/moderation", "/stats", "/rate") {
    & $fb database:remove $path @args
}
