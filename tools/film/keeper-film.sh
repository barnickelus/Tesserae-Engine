#!/bin/bash
# keeper-film.sh: put "The Keeper's Log" together.
#   [FONTS=<dir>] tools/film/keeper-film.sh <frames dir> <out.mp4> [work dir]
# The frames are capture.mjs's (PAGE=brushwork-keeper.html CALL=keeperAt; f00000.jpg … at 12 a second, 158 s).
# Painted on twos: each is shown for two frames of a 24 a second film, as drawn animation is. The last frame is
# held 4 s for the closing line. The lettering is keeper-cards.mjs's and the sound is keeper-score.mjs's; both
# are made here if the work dir does not hold them yet.
set -euo pipefail
FRAMES=$1; OUT=$2; WORK=${3:-$(dirname "$OUT")/keeper-work}; HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$WORK"
[ -f "$WORK/score.wav" ] || node "$HERE/keeper-score.mjs" "$WORK/score.wav"
[ -f "$WORK/title.png" ] || node "$HERE/keeper-cards.mjs" "$WORK"
END=162
# card, fade-in start, fade-in length, fade-out start, fade-out length
CARDS=("title 3.0 1.5 9.0 1.6" "e1 12.6 1.1 19.4 1.3" "e2 31.4 1.1 37.2 1.3" "e3 43.2 1.1 52.6 1.3" "e4 60.6 1.1 69.6 1.3"
  "e5 94.3 0.9 98.2 1.2" "e6 103.6 1.1 111.2 1.3" "e7 121.6 1.1 130.6 1.3" "e8 137.2 1.1 144.4 1.3" "e9 147.0 1.1 152.2 1.3" "end 155.2 1.3 160.2 1.2")
INPUTS=(); FILTER="[0:v]fps=24,tpad=stop_mode=clone:stop_duration=4,format=yuv444p[v0];"; i=0
for c in "${CARDS[@]}"; do
  set -- $c; i=$((i + 1)); INPUTS+=(-loop 1 -t $END -i "$WORK/$1.png")
  FILTER+="[$i:v]format=rgba,fade=t=in:st=$2:d=$3:alpha=1,fade=t=out:st=$4:d=$5:alpha=1[c$i];"
  FILTER+="[v$((i - 1))][c$i]overlay=enable='between(t,$(echo "$2 - 0.1" | bc),$(echo "$4 + $5 + 0.1" | bc))'[v$i];"
done
FILTER+="[v$i]fade=t=in:st=0:d=0.8,fade=t=out:st=160.9:d=1.1,format=yuv420p[v];"
FILTER+="[$((i + 1)):a]volume=${GAIN:-5.5}dB,alimiter=limit=0.89:attack=4:release=120:level=disabled,afade=t=out:st=159.5:d=2.5[a]"
ffmpeg -hide_banner -loglevel error -y -framerate 12 -start_number ${START:-0} -i "$FRAMES/f%05d.jpg" "${INPUTS[@]}" -i "$WORK/score.wav" \
  -filter_complex "$FILTER" -map "[v]" -map "[a]" -t ${T:-$END} -r 24 -c:v libx264 -preset ${PRESET:-slow} -crf ${CRF:-17} ${X264:-} -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 320k -movflags +faststart "$OUT"
