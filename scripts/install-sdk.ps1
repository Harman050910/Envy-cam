param(
  [string]$Zip = 'C:\Users\Harmanpreet Singh\AppData\Local\Temp\opencode\cmdtools-curl.zip',
  [string]$Sdk = 'C:\Users\Harmanpreet Singh\Documents\envy\.tools\android-sdk2'
)
$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = 'C:\Users\Harmanpreet Singh\Documents\envy\.tools\jdk17\jdk-17.0.20.1+1'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$tmp = Join-Path $Sdk 'cmdline-tools'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
Expand-Archive -Path $Zip -DestinationPath $tmp -Force
# sdkmanager expects <sdk>/cmdline-tools/latest/
if (Test-Path (Join-Path $tmp 'latest')) { Remove-Item -Recurse -Force (Join-Path $tmp 'latest') }
Rename-Item -Path (Join-Path $tmp 'cmdline-tools') -NewName 'latest'
$sm = Join-Path $Sdk 'cmdline-tools\latest\bin\sdkmanager.bat'
$yes = ('y' + [Environment]::NewLine) * 60
$yes | & $sm --sdk_root=$Sdk 'platform-tools' 'platforms;android-34' 'build-tools;34.0.0'
Write-Output 'SDK PACKAGES INSTALLED'
Get-Item (Join-Path $Sdk 'platforms\android-34\android.jar'), (Join-Path $Sdk 'build-tools\34.0.0\aapt2.exe') | Select-Object FullName
