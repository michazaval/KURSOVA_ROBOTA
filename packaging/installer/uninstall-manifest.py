"""Generate NSIS commands that remove only files from the packaged payload."""
from pathlib import Path
import re
import sys


def main():
    stage = Path(sys.argv[1])
    paths = sorted(stage.rglob("*"), key=lambda path: (len(path.parts), path))
    files = []
    directories = []
    for path in paths:
        if path.is_symlink() or not re.fullmatch(r"[A-Za-z0-9_. @()+,-]+", path.name):
            raise SystemExit(f"Unsupported portable stage entry: {path}")
        target = "\\".join(path.relative_to(stage).parts)
        if path.is_dir():
            directories.append(f'  RMDir "$INSTDIR\\{target}"\n')
        elif path.is_file() and target.lower() != "uninstall.exe":
            files.append(f'  Delete "$INSTDIR\\{target}"\n')
        else:
            raise SystemExit(f"Unsupported portable stage entry: {path}")

    manifest = [
        "!macro ForgeRemovePayloadFiles\n",
        *files,
        "!macroend\n",
        "!macro ForgeRemoveEmptyPayloadDirectories\n",
        *reversed(directories),
        "!macroend\n",
    ]
    Path(sys.argv[2]).write_text("".join(manifest), encoding="utf-8")



if __name__ == "__main__":
    main()
