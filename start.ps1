# BorroWealth - start everything on Windows (run setup.ps1 once first).
#   powershell -ExecutionPolicy Bypass -File .\start.ps1            # normal start
#   powershell -ExecutionPolicy Bypass -File .\start.ps1 -SeedDemo  # also create the demo accounts
param([switch]$SeedDemo)
$root = $PSScriptRoot

function Wait-Port($port, $name) {
  Write-Host "Waiting for $name on port $port..." -NoNewline
  for ($i = 0; $i -lt 120; $i++) {
    try { $c = New-Object Net.Sockets.TcpClient; $c.Connect("127.0.0.1", $port); $c.Close(); Write-Host " ready"; return $true } catch { Start-Sleep -Milliseconds 500 }
  }
  Write-Host " timed out" -ForegroundColor Red; return $false
}

function Open-Window($title, $dir, $command) {
  Start-Process powershell -WorkingDirectory $dir -ArgumentList "-NoExit", "-Command", "`$Host.UI.RawUI.WindowTitle='$title'; $command"
}

# MongoDB must already be running (Windows service, or Atlas URI in backend\.env)
if (-not (Wait-Port 27017 "MongoDB")) {
  Write-Host "MongoDB isn't running on 127.0.0.1:27017. Start the 'MongoDB' service (services.msc) or set MONGODB_URI in backend\.env to your Atlas URI." -ForegroundColor Yellow
}

Open-Window "1 Blockchain" "$root\blockchain" "npx hardhat node"
Open-Window "2 AI service" "$root\ai-service" ".\.venv\Scripts\python.exe -m uvicorn api:app --port 8000"
Wait-Port 8545 "Hardhat node" | Out-Null

Write-Host "Deploying contracts..."
Set-Location "$root\blockchain"
npx hardhat run scripts/deploy.js --network localhost

Open-Window "3 Backend" "$root\backend" "npm start"
Wait-Port 4000 "backend" | Out-Null
if ($SeedDemo) { Set-Location "$root\backend"; npm run seed:demo }

Open-Window "4 Frontend" "$root\frontend" "npm run dev"
Wait-Port 5173 "frontend" | Out-Null
Set-Location $root
Start-Process "http://localhost:5173"
Write-Host "`nBorroWealth is running at http://localhost:5173  (admin: http://localhost:5173/admin/login)" -ForegroundColor Green
Write-Host "Close the four PowerShell windows to stop it."
