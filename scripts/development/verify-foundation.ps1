# Local Foundation Verification Script (Windows PowerShell)
$ErrorActionPreference = "Stop"

Write-Host "== 1. Typecheck ==" -ForegroundColor Cyan
npm run typecheck

Write-Host "== 2. Lint ==" -ForegroundColor Cyan
npm run lint

Write-Host "== 3. Unit & API Foundation Tests ==" -ForegroundColor Cyan
npm run test

Write-Host "== 4. Production Build ==" -ForegroundColor Cyan
npm run build

Write-Host "ALL FOUNDATION CHECKS PASSED." -ForegroundColor Green
