"""Package and identify the exact native runtime and React bundle shipped in each desktop app."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

from package_release import file_digest, stage_release, verify_components

ROOT = Path(__file__).resolve().parents[1]
SHELL = ROOT / "desktop" / "shell"
UI = ROOT / "apps" / "skilltape-console"
ELECTRON = "45.8.2"
# SHA256 of the official binary distributions (Electron release SHASUMS256.txt).
TARGETS = {
    "win32": ("x86_64-pc-windows-msvc", "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3"),
    "linux": ("x86_64-unknown-linux-gnu", "fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3"),
}


def prepare_electron(temp, dest, expected):
    filename = f"electron-v{ELECTRON}-{sys.platform}-x64.zip"
    archive = temp / filename
    subprocess.run(["curl.exe" if sys.platform == "win32" else "curl", "--fail", "--silent",
                    "--show-error", "--location", "--proto", "=https", "--retry", "3",
                    "--max-time", "300", "-o", str(archive),
                    f"https://github.com/electron/electron/releases/download/v{ELECTRON}/{filename}"], check=True)
    if file_digest(archive) != expected:
        raise ValueError("Electron distribution checksum mismatch")
    with zipfile.ZipFile(archive) as package:
        package.extractall(dest)
    (dest / "resources/default_app.asar").unlink(missing_ok=True)
    if sys.platform == "win32":
        (dest / "electron.exe").rename(dest / "SkillTape.exe")
    else:
        (dest / "electron").rename(dest / "skilltape")
        for name in ["skilltape", "chrome_crashpad_handler"]:
            (dest / name).chmod(0o755)
        # dpkg installs the upstream Chromium sandbox helper as root, never the application.
        (dest / "chrome-sandbox").chmod(0o4755)


def deb(root, version, output):
    control = root / "DEBIAN"
    control.mkdir(mode=0o755)
    (control / "control").write_text(f"""Package: skilltape-desktop
Version: {version}
Architecture: amd64
Section: utils
Priority: optional
Maintainer: Chumaniac <121109854+Chumaniac@users.noreply.github.com>
Depends: libc6 (>= 2.39), libgtk-3-0t64 | libgtk-3-0, libnss3, libxss1, libxtst6, libgbm1, libasound2t64 | libasound2, libx11-xcb1, libxkbcommon0, libdrm2, libnotify4, libatspi2.0-0t64 | libatspi2.0-0
Recommends: fonts-noto-cjk
Description: SkillTape local workspace for logs, inventory and capture review
""", encoding="utf-8")
    desktop = root / "usr/share/applications/skilltape.desktop"
    desktop.parent.mkdir(parents=True)
    desktop.write_text("""[Desktop Entry]
Type=Application
Name=SkillTape
Comment=Compare logs and check quantities locally
Comment[zh_CN]=在本机对比日志、核对数量、查看采集记录
Exec=/opt/SkillTape/skilltape
Icon=skilltape
Terminal=false
StartupWMClass=skilltape
Categories=Development;Utility;
""", encoding="utf-8")
    icon = root / "usr/share/icons/hicolor/256x256/apps/skilltape.png"
    icon.parent.mkdir(parents=True)
    shutil.copyfile(root / "opt/SkillTape/resources/app/icon.png", icon)
    subprocess.run(["dpkg-deb", "--root-owner-group", "-Zxz", "-z3", "--build", root, output],
                   stdout=sys.stderr, check=True)


def build(binary_dir, output):
    target, digest = TARGETS[sys.platform]
    version = json.loads((UI / "package.json").read_text())["version"]
    windows = sys.platform == "win32"
    name = f"skilltape-app-v{version}-{target}"
    archive = output / (name + (".zip" if windows else ".deb"))
    manifest = output / (name + ".source.json")
    if archive.exists() or manifest.exists() or output.is_symlink():
        raise ValueError("Use a fresh output directory")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="st-app-") as directory:
        temp = Path(directory)
        folder = temp / ("SkillTape" if windows else "deb/opt/SkillTape")
        runtime = stage_release(version, target, binary_dir, UI / "dist", temp)
        identity = verify_components(version, target, runtime, runtime / "console")
        revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        if identity["sourceRevision"] != revision or identity["channel"] != os.getenv("SKILLTAPE_BUILD_CHANNEL", "source"):
            raise ValueError("Desktop host and runtime must come from the same revision and channel")
        prepare_electron(temp, folder, digest)
        app = folder / "resources/app"
        app.mkdir()
        runtime.rename(app / "runtime")
        for file in ["main.cjs", "backend.cjs", "preload.cjs"]:
            shutil.copyfile(SHELL / file, app / file)
        (app / "package.json").write_text(json.dumps({
            "name": "skilltape", "productName": "SkillTape", "main": "main.cjs", "version": version
        }), encoding="utf-8")
        subprocess.run(["node", SHELL / "brand.mjs", folder, version], check=True)
        identity.update(target=target, electron=ELECTRON, electronSha256=digest,
                        files={p.relative_to(folder).as_posix(): file_digest(p)
                               for p in folder.rglob("*") if p.is_file()})
        if windows:
            shutil.make_archive(str(archive.with_suffix("")), "zip", temp, "SkillTape")
        else:
            deb(temp / "deb", version, archive)
        identity.update(archive=archive.name, sha256=file_digest(archive))
        manifest.write_text(json.dumps(identity, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return archive.as_posix()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary-dir", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    args = parser.parse_args()
    print(build(args.binary_dir, args.output_dir))
