#!/bin/bash
# Runs every check there is and prints one line per group.
cd "$(dirname "$0")/.."
OUT="$1"
mkdir -p "$OUT/s2" "$OUT/s3" "$OUT/s4" "$OUT/s5" "$OUT/s6" "$OUT/look" "$OUT/edit" "$OUT/hdr" "$OUT/party" "$OUT/push" "$OUT/co" "$OUT/pr" "$OUT/wa" "$OUT/reading" "$OUT/vo" "$OUT/td" "$OUT/tx" "$OUT/hb" "$OUT/rp" "$OUT/dir" "$OUT/ver" "$OUT/bell" "$OUT/lp" "$OUT/tw"
run() { # name, script, folder
  node "tools/$2" "$OUT/$3" > "$OUT/all-$1.txt" 2>&1
  echo "$1 pass=$(grep -c '^PASS' "$OUT/all-$1.txt") fail=$(grep -c -E '^FAIL|Error|Timeout' "$OUT/all-$1.txt")"
  grep -E '^FAIL|Error|Timeout' "$OUT/all-$1.txt" | head -4
}
run home-and-reading stage2.js s2
run posting stage3.js s3
run team stage4.js s4
run resources stage5.js s5
run drafts-swipe drafts.js s6
run look-textsize look.js look
run edit-mode editmode.js edit
run header header.js hdr
run celebration celebrate.js party
run notifications push.js push
run alert-taps alerttap.js push
run bell bell.js bell
run co-teaching coteach.js co
run progress progress.js pr
run watch-list watch.js wa
run studio-today today.js td
run home-band homeband.js hb
run launchpad launchpad.js lp
run time-words timewords.js tw
run replies replies.js rp
run reading reading.js reading
run screen-reader voiceover.js vo
run text-the-studio textus.js tx
run directory directory.js dir
run new-version version.js ver
node tools/tap.js 2>&1 | tail -2
node tools/stale_test.js | tail -1
if [ -f src/Code.js ]; then
  node tools/server_test.js | tail -1
  node tools/server_test_email.js | tail -1
  node tools/server_test_push.js | tail -1
  node tools/server_test_backup.js | tail -1
  node tools/server_test_coteach.js | tail -1
  node tools/server_test_progress.js | tail -1
  node tools/server_test_watch.js | tail -1
  node tools/server_test_replies.js | tail -1
  node tools/server_test_today.js | tail -1
  node tools/server_test_stale.js | tail -1
  node tools/server_test_alerts.js | tail -1
  node tools/server_test_bell.js | tail -1
  node tools/server_test_resources.js | tail -1
  node tools/server_test_directory.js | tail -1
else
  echo "server checks skipped: no src/Code.js (they run in the private team-server repository)"
fi
