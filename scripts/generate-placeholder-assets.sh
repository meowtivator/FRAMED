#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/public/assets/lab"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"

magick "$ROOT/ChatGPT Image 2026년 7월 16일 오후 12_10_19.png" -resize 1280x720\! -strip -quality 84 "$OUT/lab-alarm.webp"
magick "$ROOT/ChatGPT Image 2026년 7월 16일 오후 12_13_20.png" -resize 1280x720\! -strip -quality 84 "$OUT/lab-stable.webp"
magick "$ROOT/ChatGPT Image 2026년 7월 16일 오후 12_21_11.png" -resize 1280x720\! -strip -quality 84 "$OUT/lab-antidote-taken.webp"
magick "$ROOT/ChatGPT Image 2026년 7월 16일 오후 12_29_57.png" -resize 1280x720\! -strip -quality 84 "$OUT/lab-retake.webp"

# Keep room state changes local: stable gains only the scientist region from the
# cyan retake, then antidote-taken replaces only the antidote platform region.
magick -size 1280x720 xc:black -fill white \
  -draw 'ellipse 650,410 110,66 0,360' -blur 0x8 "$TMP/scientist-mask.png"
magick "$OUT/lab-retake.webp" "$TMP/scientist-mask.png" \
  -alpha off -compose CopyOpacity -composite "$TMP/scientist-patch.png"
magick "$OUT/lab-stable.webp" "$TMP/scientist-patch.png" \
  -compose over -composite -strip -quality 84 "$TMP/lab-stable.webp"

magick -size 1280x720 xc:black -fill white \
  -draw 'ellipse 1046,459 118,112 0,360' -blur 0x7 "$TMP/antidote-mask.png"
magick "$OUT/lab-antidote-taken.webp" "$TMP/antidote-mask.png" \
  -alpha off -compose CopyOpacity -composite "$TMP/empty-antidote-patch.png"
magick "$TMP/lab-stable.webp" "$TMP/empty-antidote-patch.png" \
  -compose over -composite -strip -quality 84 "$OUT/lab-antidote-taken.webp"
cp "$TMP/lab-stable.webp" "$OUT/lab-stable.webp"

magick -size 96x128 xc:none \
  -fill '#07101d' -stroke '#89f7ff' -strokewidth 3 \
  -draw 'circle 48,18 48,7 roundrectangle 27,31 69,82 10,10 polygon 28,78 45,78 42,119 25,119 polygon 51,78 68,78 71,119 54,119 line 28,45 12,75 line 68,45 84,75' \
  -fill '#d8fbff' -stroke none -draw 'circle 48,18 48,12' \
  -fill '#16d9ef' -draw 'roundrectangle 37,40 59,64 5,5' \
  "$OUT/player-idle.png"

magick "$OUT/player-idle.png" \
  -fill '#092331' -stroke '#8df9ff' -strokewidth 3 \
  -draw 'roundrectangle 56,57 88,83 5,5' \
  -fill '#b9fbff' -stroke none -draw 'rectangle 64,63 80,77' \
  "$OUT/player-carry.png"

magick "$OUT/player-idle.png" \
  -stroke '#8df9ff' -strokewidth 5 -fill none \
  -draw 'line 67,48 91,38 circle 91,38 91,34' \
  "$OUT/player-action.png"

magick -size 1280x720 xc:none \
  -fill '#02061166' -stroke none \
  -draw 'polygon 0,570 150,720 0,720 polygon 1280,570 1130,720 1280,720' \
  -stroke '#71eafa33' -strokewidth 2 -fill none \
  -draw 'line 0,700 1280,700' \
  "$OUT/foreground.png"

magick -size 256x256 pattern:gray50 -alpha set -channel A -evaluate set 7% +channel \
  -stroke '#d9fbff18' -strokewidth 1 \
  -draw 'line 0,8 256,8 line 0,24 256,24 line 0,40 256,40 line 0,56 256,56 line 0,72 256,72 line 0,88 256,88 line 0,104 256,104 line 0,120 256,120 line 0,136 256,136 line 0,152 256,152 line 0,168 256,168 line 0,184 256,184 line 0,200 256,200 line 0,216 256,216 line 0,232 256,232 line 0,248 256,248' \
  "$OUT/cctv-noise.png"

magick -size 1280x720 xc:none \
  -stroke '#b9fbff99' -strokewidth 3 -fill none \
  -draw 'line 28,28 150,28 line 28,28 28,105 line 1252,28 1130,28 line 1252,28 1252,105 line 28,692 150,692 line 28,692 28,615 line 1252,692 1130,692 line 1252,692 1252,615' \
  "$OUT/news-frame.png"
