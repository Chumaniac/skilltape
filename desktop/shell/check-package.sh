#!/usr/bin/env bash
set -euo pipefail
archive="$1"
if [[ "$RUNNER_OS" = Linux ]]; then
  sudo apt-get update -qq
  sudo apt-get install -y --no-install-recommends fonts-noto-cjk xvfb xauth "./$archive"
  test -f /usr/share/applications/skilltape.desktop
  test -x /opt/SkillTape/skilltape
  xvfb-run -a -s '-screen 0 1440x960x24' node apps/skilltape-console/tests/desktop-smoke.mjs /opt/SkillTape/skilltape
else
  python -c 'import shutil,sys; shutil.unpack_archive(sys.argv[1], "desktop-check")' "$archive"
  node apps/skilltape-console/tests/desktop-smoke.mjs "desktop-check/SkillTape/SkillTape.exe"
fi
