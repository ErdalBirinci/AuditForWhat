"""Regenerate src/lib/pdfFont.ts — the subsetted Lato faces the PDF embeds.

jsPDF's standard fonts are WinAnsi-encoded, so "s cedilla", "g breve" and the
dotless i cannot be drawn with them: a Turkish dossier would come out mangled.
The fix is embedding real TrueType faces, and embedding 650 KB of glyphs for a
document that uses about a hundred of them is wasteful for everyone — the
reader pays it in file size and the browser pays it in the export chunk.

So: subset both weights to the Latin ranges the report can draw (Latin-1,
Latin Extended-A for Turkish, and the punctuation the layout uses), then store
the result as base64 in src/lib/pdfFont.ts.

    python scripts/make-pdffont.py

Fonts: Lato 2.0 by Lukasz Dziedzic, SIL Open Font License 1.1.
"""
import base64
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "lib" / "pdfFont.ts"

UNICODES = set()
UNICODES.update(range(0x0020, 0x007F))  # ASCII
UNICODES.update(range(0x00A0, 0x0100))  # Latin-1 Supplement: (c) (R) (TM)...
UNICODES.update(range(0x0100, 0x0180))  # Latin Extended-A: Acronyms and quoted titles...
UNICODES.update({0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2022, 0x20AC, 0x2122})


def subset_font(source: Path, target: Path) -> None:
    options = subset.Options()
    options.layout_features = ["*"]
    options.notdef_outline = True
    options.recalc_bounds = True
    options.drop_tables += ["DSIG"]
    font = TTFont(str(source))
    job = subset.Subsetter(options=options)
    job.populate(unicodes=UNICODES)
    job.subset(font)
    font.save(str(target))


def b64_of(path: Path) -> str:
    return base64.b64encode(path.read_bytes()).decode("ascii")


def wrap(text: str, width: int = 108) -> str:
    return "\n".join(f"  {text[i:i + width]}" for i in range(0, len(text), width))


def main() -> None:
    for name in ("Regular", "Bold"):
        src = Path.home() / "AppData/Local/Temp" / f"Lato-{name}.ttf"
        dst = Path.home() / "AppData/Local/Temp" / f"Lato-{name}-subset.ttf"
        if not src.exists():
            raise SystemExit(f"missing {src} — download Lato-{name}.ttf to that path first")
        subset_font(src, dst)
        print(f"{name}: {src.stat().st_size} -> {dst.stat().st_size} bytes")

    body = "\n\n".join(
        f'export const LATO_{name.upper()} =\n  "{b64_of(Path.home() / "AppData/Local/Temp" / f"Lato-{name}-subset.ttf")}";'
        for name in ("Regular", "Bold")
    )
    OUT.write_text(
        "/**\n"
        " * Base64 TrueType faces embedded into the exported dossier.\n"
        " *\n"
        " * Lato 2.0 by Lukasz Dziedzic, SIL Open Font License 1.1 - the full\n"
        " * license text ships with the font family (https://fonts.google.com/specimen/Lato).\n"
        " * Subset to the Latin ranges the report draws; regenerate with\n"
        " * `python scripts/make-pdffont.py`. Do not edit by hand.\n"
        " */\n\n"
        + body
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
