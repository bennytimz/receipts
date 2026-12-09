"""Subset Receipts' three typefaces to the characters the app uses.

Newsreader (headings), IBM Plex Sans (UI), IBM Plex Mono (receipt lines and
numbers). Sources are the Fontsource packages in node_modules; output is
woff2 in public/fonts. Run: python scripts/fonts.py
"""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
NM = ROOT / 'node_modules'
OUT = ROOT / 'public' / 'fonts'
OUT.mkdir(parents=True, exist_ok=True)

TEXT = (
    [*range(0x20, 0x7F), *range(0xA0, 0x100)]
    + [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2032, 0x2033,
       0x2190, 0x2192, 0x2191, 0x2193, 0x2212, 0x00D7, 0x2009, 0x202F, 0x00B7, 0x2318, 0x21B5, 0x2116]
)

FONTS = {
    'newsreader.woff2': NM / '@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2',
    'newsreader-italic.woff2': NM / '@fontsource-variable/newsreader/files/newsreader-latin-wght-italic.woff2',
    'plex-sans.woff2': NM / '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2',
    'plex-mono-400.woff2': NM / '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2',
    'plex-mono-500.woff2': NM / '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
}

# Headings use one weight, so Newsreader is pinned to a static instance.
PIN = {'newsreader.woff2': {'wght': 480}, 'newsreader-italic.woff2': {'wght': 420}}

for name, src in FONTS.items():
    font = TTFont(src)
    if name in PIN:
        font = instancer.instantiateVariableFont(font, PIN[name])
    opts = subset.Options()
    opts.layout_features = ['kern', 'liga', 'tnum', 'lnum', 'pnum', 'ss01', 'ccmp', 'locl', 'zero']
    opts.flavor = 'woff2'
    opts.hinting = False
    opts.notdef_outline = True
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6]
    s = subset.Subsetter(opts)
    s.populate(unicodes=TEXT)
    s.subset(font)
    font.flavor = 'woff2'
    font.save(OUT / name)
    print(f'{name}: {(OUT / name).stat().st_size / 1024:.1f} KB (from {src.stat().st_size / 1024:.1f} KB)')
