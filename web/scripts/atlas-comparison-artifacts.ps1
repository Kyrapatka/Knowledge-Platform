param([string]$Phase = 'comparison-final-4')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$evidence = Join-Path $root 'docs/atlas-migration/visual-evidence'
$output = Join-Path $evidence $Phase
[IO.Directory]::CreateDirectory($output) | Out-Null
$pairs = @(
    @{Screen='library'; Directory='final-screen-states-4'; Pattern='library-{0}-{1}.png'},
    @{Screen='home'; Directory='home-states-final-4'; Pattern='home-{0}-{1}.png'},
    @{Screen='statistics'; Directory='final-screen-states-4'; Pattern='statistics-{0}-{1}.png'},
    @{Screen='settings'; Directory='final-screen-states-4'; Pattern='settings-{0}-{1}.png'},
    @{Screen='folder'; Directory='folder-editor-states-final-6'; Pattern='folder-{0}-{1}.png'},
    @{Screen='material-editor'; Directory='folder-editor-states-final-6'; Pattern='folder-{0}-{1}-editor.png'},
    @{Screen='importer'; Directory='importer-states-final-4'; Pattern='{0}-{1}-input.png'},
    @{Screen='import-review'; Directory='importer-states-final-4'; Pattern='{0}-{1}-review.png'},
    @{Screen='focus'; Directory='focus-final-5'; Pattern='{0}-{1}-question.png'},
    @{Screen='focus-summary'; Directory='focus-finish-states-3'; Pattern='{0}-{1}-summary.png'},
    @{Screen='interview'; Directory='interview-final-6'; Pattern='{0}-{1}-question.png'},
    @{Screen='dialog'; Directory='shared-motion-final-4'; Pattern='{0}-{1}-editor.png'}
)
$records = @()
foreach ($pair in $pairs) {
    foreach ($width in @(375,1440)) {
        $donorPath = Join-Path (Join-Path $evidence $pair.Directory) ($pair.Pattern -f 'donor',$width)
        $productionPath = Join-Path (Join-Path $evidence $pair.Directory) ($pair.Pattern -f 'production',$width)
        if (!(Test-Path -LiteralPath $donorPath) -or !(Test-Path -LiteralPath $productionPath)) {
            throw "Missing captured source for $($pair.Screen) at $width"
        }
        $donor = [Drawing.Image]::FromFile($donorPath)
        $production = [Drawing.Image]::FromFile($productionPath)
        $bitmap = [Drawing.Bitmap]::new($donor.Width + $production.Width + 16, [Math]::Max($donor.Height,$production.Height) + 44)
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        $font = [Drawing.Font]::new('Segoe UI',14,[Drawing.FontStyle]::Regular,[Drawing.GraphicsUnit]::Pixel)
        $resultPath = Join-Path $output "$($pair.Screen)-$width.png"
        try {
            $graphics.Clear([Drawing.Color]::FromArgb(15,17,20))
            $graphics.DrawString("DONOR | $($pair.Screen) | $width CSS px",$font,[Drawing.Brushes]::White,8,12)
            $graphics.DrawString("PRODUCTION | $($pair.Screen) | $width CSS px",$font,[Drawing.Brushes]::White,$donor.Width + 24,12)
            # Preserve screenshot pixels at their original size. Blank padding only.
            $graphics.DrawImageUnscaled($donor,0,44)
            $graphics.DrawImageUnscaled($production,$donor.Width + 16,44)
            $bitmap.Save($resultPath,[Drawing.Imaging.ImageFormat]::Png)
            $records += [ordered]@{
                screen=$pair.Screen; viewportWidth=$width
                comparison="$Phase/$($pair.Screen)-$width.png"
                donor="$($pair.Directory)/$($pair.Pattern -f 'donor',$width)"
                production="$($pair.Directory)/$($pair.Pattern -f 'production',$width)"
                donorSHA256=(Get-FileHash -LiteralPath $donorPath -Algorithm SHA256).Hash.ToLowerInvariant()
                productionSHA256=(Get-FileHash -LiteralPath $productionPath -Algorithm SHA256).Hash.ToLowerInvariant()
            }
        } finally {
            $font.Dispose(); $graphics.Dispose(); $bitmap.Dispose(); $donor.Dispose(); $production.Dispose()
        }
    }
}
$manifest = [ordered]@{
    generatedAt=[DateTime]::UtcNow.ToString('o')
    method='Unscaled original captured PNGs side by side with labels and blank padding. No application DOM, text, color or screenshot pixels changed.'
    note='Data order, account identity and supported server capabilities can differ. Compare geometry separately from these differences. Each input retains its original capture directory/build provenance.'
    pairs=$records
}
$manifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $output 'index.json') -Encoding utf8
Write-Output "Created $($records.Count) comparison images in $output"
