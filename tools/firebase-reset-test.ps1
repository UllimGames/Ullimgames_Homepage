# Clears ALL Christmas Zone data in Firebase: wishes, likes, reports, counts, stats,
# visit / ad / play counters and the live head count. Admins (/admins) are kept.
# Only for before launch / after testing. Cannot be undone.
# Run from the repository root:  & .\tools\firebase-reset-test.ps1
$fb = Join-Path $env:APPDATA "npm\firebase.cmd"
$args = @("--force", "--project", "ullimgames-ee784", "--instance", "ullimgames-ee784-default-rtdb")
foreach ($path in "/wishes", "/reports", "/reportCount", "/moderation", "/likes", "/likeCount", "/stats", "/rate", "/visits", "/events", "/ads", "/presence") {
    & $fb database:remove $path @args
}
