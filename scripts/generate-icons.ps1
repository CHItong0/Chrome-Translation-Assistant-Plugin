param(
  [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\icons')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

function New-RoundedRectanglePath {
  param(
    [System.Drawing.RectangleF]$Rect,
    [float]$Radius
  )

  $diameter = $Radius * 2
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $arc = New-Object System.Drawing.RectangleF($Rect.X, $Rect.Y, $diameter, $diameter)

  $path.AddArc($arc, 180, 90)
  $arc.X = $Rect.Right - $diameter
  $path.AddArc($arc, 270, 90)
  $arc.Y = $Rect.Bottom - $diameter
  $path.AddArc($arc, 0, 90)
  $arc.X = $Rect.X
  $path.AddArc($arc, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-ArrowPen {
  param(
    [System.Drawing.Color]$Color,
    [float]$Width
  )

  $pen = New-Object System.Drawing.Pen($Color, $Width)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $cap = New-Object System.Drawing.Drawing2D.AdjustableArrowCap(($Width * 0.9), ($Width * 0.95), $true)
  $pen.CustomEndCap = $cap
  return $pen
}

$sizes = @(16, 48, 128)
if (-not (Test-Path -LiteralPath $OutputDirectory)) {
  [System.IO.Directory]::CreateDirectory($OutputDirectory) | Out-Null
}

foreach ($size in $sizes) {
  $bitmap = New-Object System.Drawing.Bitmap($size, $size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $rect = [System.Drawing.RectangleF]::new(1, 1, $size - 2, $size - 2)
  $radius = [Math]::Max(3, $size * 0.24)
  $path = New-RoundedRectanglePath -Rect $rect -Radius $radius

  $backgroundBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    ([System.Drawing.PointF]::new(0, 0)),
    ([System.Drawing.PointF]::new($size, $size)),
    ([System.Drawing.Color]::FromArgb(255, 28, 122, 90)),
    ([System.Drawing.Color]::FromArgb(255, 16, 82, 96))
  )
  $graphics.FillPath($backgroundBrush, $path)

  $highlightBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    ([System.Drawing.PointF]::new(0, 0)),
    ([System.Drawing.PointF]::new(0, $size * 0.75)),
    ([System.Drawing.Color]::FromArgb(80, 255, 255, 255)),
    ([System.Drawing.Color]::FromArgb(0, 255, 255, 255))
  )
  $highlightRect = [System.Drawing.RectangleF]::new($size * 0.12, $size * 0.08, $size * 0.76, $size * 0.42)
  $highlightPath = New-RoundedRectanglePath -Rect $highlightRect -Radius ($radius * 0.6)
  $graphics.FillPath($highlightBrush, $highlightPath)

  $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(90, 255, 255, 255), [Math]::Max(1, $size * 0.03))
  $borderPen.Alignment = [System.Drawing.Drawing2D.PenAlignment]::Inset
  $graphics.DrawPath($borderPen, $path)

  $arrowWidth = [Math]::Max(2.0, $size * 0.1)
  $topArrowPen = New-ArrowPen -Color ([System.Drawing.Color]::FromArgb(245, 255, 255, 255)) -Width $arrowWidth
  $bottomArrowPen = New-ArrowPen -Color ([System.Drawing.Color]::FromArgb(245, 255, 255, 255)) -Width $arrowWidth

  $graphics.DrawLine(
    $topArrowPen,
    [System.Drawing.PointF]::new($size * 0.28, $size * 0.36),
    [System.Drawing.PointF]::new($size * 0.74, $size * 0.36)
  )
  $graphics.DrawLine(
    $bottomArrowPen,
    [System.Drawing.PointF]::new($size * 0.72, $size * 0.64),
    [System.Drawing.PointF]::new($size * 0.26, $size * 0.64)
  )

  $dotSize = [Math]::Max(2.0, $size * 0.12)
  $graphics.FillEllipse(
    (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 214, 78))),
    [System.Drawing.RectangleF]::new($size * 0.2, $size * 0.28, $dotSize, $dotSize)
  )
  $graphics.FillEllipse(
    (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 128, 230, 255))),
    [System.Drawing.RectangleF]::new($size * 0.74, $size * 0.56, $dotSize, $dotSize)
  )

  $filePath = Join-Path $OutputDirectory ("icon{0}.png" -f $size)
  $bitmap.Save($filePath, [System.Drawing.Imaging.ImageFormat]::Png)

  $topArrowPen.Dispose()
  $bottomArrowPen.Dispose()
  $borderPen.Dispose()
  $highlightBrush.Dispose()
  $highlightPath.Dispose()
  $backgroundBrush.Dispose()
  $path.Dispose()
  $graphics.Dispose()
  $bitmap.Dispose()
}
