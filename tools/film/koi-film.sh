#!/bin/bash
# koi-film.sh: put "Koi: a year at the pond" together.
#   tools/film/koi-film.sh <frames dir> <out.mp4> [work dir]
# The frames are capture.mjs's (f00000.jpg … at 12 a second, 138 s). Painted on twos: each is shown for two
# frames of a 24 a second film, as drawn animation is. The last frame, the bare canvas, is held 4 s for the
# closing line. The lettering is koi-cards.mjs's and the sound is koi-score.mjs's; both are made here.
set -euo pipefail
FRAMES=$1; OUT=$2; WORK=${3:-$(dirname "$OUT")/koi-work}; HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$WORK"
[ -f "$WORK/score.wav" ] || node "$HERE/koi-score.mjs" "$WORK/score.wav"
[ -f "$WORK/title.png" ] || node "$HERE/koi-cards.mjs" "$WORK"
card() { echo "[$1:v]format=rgba,fade=t=in:st=$2:d=$3:alpha=1,fade=t=out:st=$4:d=$5:alpha=1[c$1]"; }
ffmpeg -hide_banner -loglevel error -y -framerate 12 -start_number ${START:-0} -i "$FRAMES/f%05d.jpg" \
  -loop 1 -t 142 -i "$WORK/title.png" -loop 1 -t 142 -i "$WORK/spring.png" -loop 1 -t 142 -i "$WORK/summer.png" \
  -loop 1 -t 142 -i "$WORK/autumn.png" -loop 1 -t 142 -i "$WORK/winter.png" -loop 1 -t 142 -i "$WORK/end.png" -i "$WORK/score.wav" \
  -filter_complex "[0:v]fps=24,tpad=stop_mode=clone:stop_duration=4,format=yuv444p[v0];
    $(card 1 0.6 1.2 5.2 1.6); $(card 2 15 1.2 20 1.4); $(card 3 41.5 1.2 46.5 1.4); $(card 4 71.5 1.2 77 1.4); $(card 5 104 1.2 109 1.4); $(card 6 137.7 1.2 140.4 1.2);
    [v0][c1]overlay=enable='between(t,0.5,7)'[v1]; [v1][c2]overlay=enable='between(t,14.9,21.5)'[v2]; [v2][c3]overlay=enable='between(t,41.4,48)'[v3];
    [v3][c4]overlay=enable='between(t,71.4,78.5)'[v4]; [v4][c5]overlay=enable='between(t,103.9,110.5)'[v5]; [v5][c6]overlay=enable='between(t,137.6,142)'[v6];
    [v6]fade=t=in:st=0:d=0.7,fade=t=out:st=141.1:d=0.9,format=yuv420p[v]; [7:a]volume=3.2dB,alimiter=limit=0.84:attack=4:release=90:level=disabled,afade=t=out:st=140.5:d=1.5[a]" \
  -map "[v]" -map "[a]" -t ${T:-142} -r 24 -c:v libx264 -preset slow -crf ${CRF:-17} -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 320k -movflags +faststart "$OUT"
