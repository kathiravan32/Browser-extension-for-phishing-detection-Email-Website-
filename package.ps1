# package.ps1 - Creates a ZIP file of the extension
$extensionDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$zipName = "phishing_detector_v1.0.zip"
$zipPath = Join-Path $extensionDir $zipName

# Files and folders to include
$includeFiles = @(
    "manifest.json",
    "popup.html",
    "popup.js",
    "detector.js",
    "background.js",
    "content_script.js",
    "options.html",
    "options.js",
    "README.md",
    "icons"
)

# Remove old zip if exists
if (Test-Path $zipPath) { Remove-Item $zipPath }

# Create zip
Add-Type -AssemblyName System.IO.Compression.FileSystem

$zipFile = [System.IO.Compression.ZipFile]::Open($zipPath, "Create")

foreach ($item in $includeFiles) {
    $itemPath = Join-Path $extensionDir $item
    if (Test-Path $itemPath) {
        if ((Get-Item $itemPath) -is [System.IO.DirectoryInfo]) {
            # Add directory contents
            Get-ChildItem -Path $itemPath -Recurse | ForEach-Object {
                $relPath = Resolve-Path -Path $_.FullName -Relative | % { $_.TrimStart(".\") }
                $entry = $zipFile.CreateEntry($relPath, "Optimal")
                $stream = $entry.Open()
                $fileStream = [System.IO.File]::OpenRead($_.FullName)
                $fileStream.CopyTo($stream)
                $stream.Dispose()
                $fileStream.Dispose()
            }
        } else {
            # Add file
            $entry = $zipFile.CreateEntry($item, "Optimal")
            $stream = $entry.Open()
            $fileStream = [System.IO.File]::OpenRead($itemPath)
            $fileStream.CopyTo($stream)
            $stream.Dispose()
            $fileStream.Dispose()
        }
    }
}

$zipFile.Dispose()
Write-Output "Extension packaged: $zipPath"
