#!/bin/bash
# mark-film.sh: put "Is and Is Not" together.
#   [FONTS=<dir>] tools/film/mark-film.sh <frames dir> <out.mp4> [work dir]
# The frames are capture.mjs's (PAGE=brushwork-mark.html CALL=markAt; f00000.jpg … at 12 a second, 174 s).
# Painted on twos: each is shown for two frames of a 24 a second film, as drawn animation is. The last frame
# (bare paper) is held 6 s for the closing card. Two of the candle picture's six channels are made here from
# the paint itself: its tone (the colour taken out) and its colour (the tone taken out: every mark brought to
# one lightness). The lettering is mark-cards.mjs's and the sound is mark-score.mjs's; both are made here if
# the work dir does not hold them yet.
set -euo pipefail
FRAMES=$(cd "$1" && pwd); OUT=$2; WORK=${3:-$(dirname "$OUT")/mark-work}; HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$WORK/seq"
[ -f "$WORK/score.wav" ] || node "$HERE/mark-score.mjs" "$WORK/score.wav"
[ -f "$WORK/title.png" ] || node "$HERE/mark-cards.mjs" "$WORK"
# the frames in order, with the tone (132–135 s) and colour (135–138 s) views put in
for f in "$FRAMES"/f*.jpg; do ln -sf "$f" "$WORK/seq/$(basename "$f")"; done
view() { for i in $(seq $1 $2); do n=$(printf f%05d.jpg $i); rm -f "$WORK/seq/$n"; ffmpeg -hide_banner -loglevel error -y -i "$FRAMES/$n" -vf "$3" -q:v 1 "$WORK/seq/$n"; done; }
view 1584 1619 "hue=s=0"
M="max(max(r(X,Y),g(X,Y)),b(X,Y))"
view 1620 1655 "format=gbrp,gblur=sigma=1.5,geq=r='(215*r(X,Y)+2800)/($M+20)':g='(215*g(X,Y)+2800)/($M+20)':b='(215*b(X,Y)+2800)/($M+20)'"
END=180
# card, fade-in start, fade-in length, fade-out start, fade-out length
CARDS=("title 0.6 1.0 3.3 1.1" "a1 9.0 1.0 14.4 1.1" "a2 16.4 1.0 21.6 1.1" "b1 25.4 1.0 30.6 1.1" "b2 33.6 1.0 38.2 1.1" "c1 41.4 1.0 46.8 1.1"
  "c2 49.4 1.0 55.8 1.1" "d1 59.4 1.0 65.2 1.1" "d2 67.6 1.0 73.9 1.1" "e1 77.2 1.0 82.4 1.1" "e2 84.6 1.0 90.2 1.1" "f1 93.4 1.0 98.8 1.1"
  "f2 101.0 1.0 106.2 1.1" "g1 109.0 1.0 113.8 1.1" "g2 116.0 1.0 120.2 1.0" "h0 121.8 0.8 124.9 0.8"
  "k1 126.15 0.35 128.5 0.35" "k2 129.15 0.35 131.5 0.35" "k3 132.15 0.35 134.5 0.35" "k4 135.15 0.35 137.5 0.35" "k5 138.15 0.35 140.5 0.35" "k6 141.15 0.35 143.5 0.35"
  "h7 144.3 0.6 146.8 0.8" "i1 149.4 1.0 154.2 1.1" "i2 156.2 1.0 159.8 1.1" "i3 162.0 1.0 169.8 1.3" "end 173.6 1.2 178.0 1.2")
INPUTS=(); FILTER="[0:v]fps=24,tpad=stop_mode=clone:stop_duration=6,format=yuv444p[v0];"; i=0
for c in "${CARDS[@]}"; do
  set -- $c; i=$((i + 1)); INPUTS+=(-loop 1 -t $(echo "$4 + $5 + 0.5" | bc) -i "$WORK/$1.png")  # each card only as long as it is needed
  FILTER+="[$i:v]format=rgba,fade=t=in:st=$2:d=$3:alpha=1,fade=t=out:st=$4:d=$5:alpha=1[c$i];"
  FILTER+="[v$((i - 1))][c$i]overlay=enable='between(t,$(echo "$2 - 0.1" | bc),$(echo "$4 + $5 + 0.1" | bc))'[v$i];"
done
FILTER+="[v$i]fade=t=in:st=0:d=0.8,fade=t=out:st=178.9:d=1.1,format=yuv420p[v];"
FILTER+="[$((i + 1)):a]volume=${GAIN:-4}dB,alimiter=limit=${LIMIT:-0.7}:attack=4:release=120:level=disabled,afade=t=out:st=177:d=3[a]"
ffmpeg -hide_banner -loglevel error -y -framerate 12 -start_number ${START:-0} -i "$WORK/seq/f%05d.jpg" "${INPUTS[@]}" -i "$WORK/score.wav" \
  -filter_complex "$FILTER" -map "[v]" -map "[a]" -t ${T:-$END} -r 24 -c:v libx264 -preset ${PRESET:-slow} -crf ${CRF:-17} ${X264:-} -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 320k -movflags +faststart "$OUT"
