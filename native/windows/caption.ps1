$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$inputData = [Console]::In.ReadToEnd() | ConvertFrom-Json
$bitmap = New-Object Drawing.Bitmap 960,540
$graphics = [Drawing.Graphics]::FromImage($bitmap)
$graphics.Clear([Drawing.Color]::Transparent)
$graphics.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$font = [Drawing.Font]::new('Microsoft YaHei UI',24,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
$format = [Drawing.StringFormat]::new()
$format.Alignment = 'Center'
$format.LineAlignment = 'Center'
$measure = $graphics.MeasureString([string]$inputData.text,$font,852,$format)
$width = [Math]::Min(852, [Math]::Ceiling($measure.Width)+2)
$height = [Math]::Ceiling($measure.Height)+2
$y = [Math]::Max(5, [Math]::Min(535-$height, 540*[double]$inputData.y-$height/2))
$rect = [Drawing.RectangleF]::new((960-$width)/2,$y,$width,$height)
$back = $rect
$back.Inflate(10,5)
$brush = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(184,0,0,0))
$graphics.FillRectangle($brush,$back)
$graphics.DrawString([string]$inputData.text,$font,[Drawing.Brushes]::White,$rect,$format)
$bitmap.Save([string]$inputData.path,[Drawing.Imaging.ImageFormat]::Png)
$brush.Dispose()
$format.Dispose()
$font.Dispose()
$graphics.Dispose()
$bitmap.Dispose()
