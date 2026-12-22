#!/bin/bash
# beacon-film.sh: put "Why the Internet Is Still a Signal Fire" together.
#   [FONTS=<dir>] tools/film/beacon-film.sh <frames dir> <out.mp4> <work dir>
# The frames are capture.mjs's (PAGE=brushwork-beacon.html CALL=markAt; f00000.jpg … at 12 a second, 350 s).
# Painted on twos: each is shown for two frames of a 24 a second film. The last frame (bare paper) is held 7 s
# for the closing card. The work dir must already hold voice.wav (beacon-voice.py's narration, laid on the
# film's clock); the lettering (beacon-cards.mjs) and the score (beacon-score.mjs) are made here if it does not
# hold them yet. The voice is evened out and brought up; the score sits under it and ducks further while it
# speaks; the mix is then limited. VOICE, SCORE (dB), GAIN (dB) and LIMIT set the levels.
# The night pictures are graded before the lettering goes on: the darks are lifted off the floor so a phone in
# daylight still shows them, the colour is opened a little, and the flat water is debanded so the lift does not
# bring up the block pattern of the frame files. The daylight pictures (the towers, the mirror, the rooftops,
# the rain) and the drawing on white paper are left as they were painted. DARK lists the stretches graded.
set -euo pipefail
FRAMES=$(cd "$1" && pwd); OUT=$2; WORK=$3; HERE=$(cd "$(dirname "$0")" && pwd); END=357
mkdir -p "$WORK/cards"
[ -f "$WORK/voice.wav" ] || { echo "no $WORK/voice.wav: run beacon-voice.py first" >&2; exit 1; }
[ -f "$WORK/score.wav" ] || node "$HERE/beacon-score.mjs" "$WORK/score.wav"
[ -f "$WORK/cards/cards.txt" ] || node "$HERE/beacon-cards.mjs" "$WORK/cards"
# ---- the sound
ffmpeg -hide_banner -loglevel error -y -i "$WORK/voice.wav" -i "$WORK/score.wav" -filter_complex "
  [0:a]aresample=48000,highpass=f=70,acompressor=threshold=-24dB:ratio=3:attack=6:release=140:makeup=1,volume=${VOICE:-6}dB,aformat=channel_layouts=stereo,apad=whole_dur=$END,asplit[vo][key];
  [1:a]volume=${SCORE:--5}dB[sc];
  [sc][key]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=700[mu];
  [vo][mu]amix=inputs=2:normalize=0:duration=longest,volume=${GAIN:-0}dB,alimiter=limit=${LIMIT:-0.7}:attack=4:release=120:level=disabled,afade=t=out:st=$((END - 3)):d=3[a]" \
  -map "[a]" -t $END -c:a pcm_s16le "$WORK/mix.wav"
[ -n "${SOUND_ONLY:-}" ] && exit 0
# ---- the picture: each card is read only for as long as it shows, and moved to its place on the clock
# The ends of each stretch fall between the two video frames a painted frame is held for, so the grade never
# changes in the middle of one: that would flicker on the last frame before a cut.
DARK=${DARK:-'between(t,0,125.73)+between(t,175.8,192.31)+between(t,233.9,318.8)'}
GRADE="curves=master='0/0 0.06/0.10 0.18/0.29 0.35/0.47 0.65/0.72 1/1':enable='$DARK',eq=saturation=1.22:enable='$DARK',deband=1thr=0.010:2thr=0.010:3thr=0.010:range=20:blur=1:enable='$DARK'"
[ -n "${NOGRADE:-}" ] && GRADE="null"
INPUTS=(); FILTER="[0:v]fps=24,tpad=stop_mode=clone:stop_duration=8,$GRADE,format=yuv444p[v0];"; i=0
while read -r name t0 din t1 dout; do
  [ -n "$name" ] || continue
  i=$((i + 1)); len=$(echo "$t1 + $dout - $t0" | bc)
  INPUTS+=(-loop 1 -framerate 24 -t "$(echo "$len + 0.25" | bc)" -i "$WORK/cards/$name.png")
  FILTER+="[$i:v]format=rgba,fade=t=in:st=0:d=$din:alpha=1,fade=t=out:st=$(echo "$t1 - $t0" | bc):d=$dout:alpha=1,setpts=PTS+$t0/TB[c$i];"
  FILTER+="[v$((i - 1))][c$i]overlay=eof_action=pass:enable='between(t,$t0,$(echo "$t1 + $dout" | bc))'[v$i];"
done < "$WORK/cards/cards.txt"
FILTER+="[v$i]fade=t=in:st=0:d=0.8,fade=t=out:st=$(echo "$END - 1.1" | bc):d=1.1,format=yuv420p[v]"
ffmpeg -hide_banner -loglevel error -y -framerate 12 -start_number ${START:-0} -i "$FRAMES/f%05d.jpg" "${INPUTS[@]}" -i "$WORK/mix.wav" \
  -filter_complex "$FILTER" -map "[v]" -map "$((i + 1)):a" -t ${T:-$END} -r 24 -c:v libx264 -preset ${PRESET:-slow} -crf ${CRF:-19} ${X264:--maxrate 5200k -bufsize 10400k} -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 256k -movflags +faststart "$OUT"
