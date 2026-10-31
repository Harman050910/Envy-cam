$ErrorActionPreference = 'Stop'
$zip = 'C:\Users\Harmanpreet Singh\AppData\Local\Temp\opencode\jdk17.zip'
$dest = 'C:\Users\Harmanpreet Singh\Documents\envy\.tools\jdk17'
New-Item -ItemType Directory -Force -Path (Split-Path $zip) | Out-Null
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Invoke-WebRequest -Uri 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse' -OutFile $zip
Expand-Archive -Path $zip -DestinationPath $dest -Force
$j = (Get-ChildItem $dest -Directory | Select-Object -First 1).FullName
Write-Output "JAVA_HOME=$j"
& "$j\bin\java.exe" -version
