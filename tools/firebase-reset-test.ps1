# DANGER: deletes ALL Christmas Zone data in Firebase (every wish, like, report, count, stat,
# visit / ad / play counter and the live head count). Admins (/admins) are kept. Cannot be undone.
# Only for before launch. It shows what is there and asks you to type the project name first.
# Run from the repository root:  & .\tools\firebase-reset-test.ps1
$fb = Join-Path $env:APPDATA "npm\firebase.cmd"
$args = @("--project", "ullimgames-ee784", "--instance", "ullimgames-ee784-default-rtdb")

Write-Host "Wishes in the database right now:" -ForegroundColor Yellow
& $fb database:get /stats/total @args
Write-Host ""
Write-Host "This deletes EVERY wish and every number. It cannot be undone." -ForegroundColor Red
$answer = Read-Host "Type ullimgames-ee784 to delete everything (anything else cancels)"
if ($answer -ne "ullimgames-ee784") { Write-Host "Cancelled. Nothing was deleted."; exit }

foreach ($path in "/wishes", "/reports", "/reportCount", "/moderation", "/likes", "/likeCount", "/stats", "/rate", "/visits", "/events", "/ads", "/presence") {
    & $fb database:remove $path --force @args
}
