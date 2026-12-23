"""Cuts the Anek Devanagari font down to the letter shapes the app really shows.
Run again when a Marathi name is added:  python3 tools/subset_marathi.py FULL_FONT.woff2
Needs: pip install fonttools brotli uharfbuzz"""
import glob, io, re, sys
import uharfbuzz as hb
from fontTools import subset
from fontTools.ttLib import TTFont

text = ''.join(open(f, encoding='utf8').read() for f in glob.glob('js/**/*.js', recursive=True) + glob.glob('data/*.json') + ['index.html'])
runs = set(re.findall('[\u0900-\u097f\u200c\u200d]+', text)) | set('०१२३४५६७८९')
full = TTFont(sys.argv[1]); full.flavor = None; raw = io.BytesIO(); full.save(raw)
font = hb.Font(hb.Face(raw.getvalue())); names = full.getGlyphOrder(); keep = set()


def shape(word):
    """Joined letters are built in steps. Keep the shapes of every step, or the join is lost."""
    b = hb.Buffer(); b.add_str(word); b.guess_segment_properties()
    def step(message):
        if 'GPOS' not in message: keep.update(names[i.codepoint] for i in b.glyph_infos if i.codepoint < len(names) and message.startswith(('start lookup', 'end')) and 'decompose' not in message)
        return True
    b.set_message_func(step); hb.shape(font, b); keep.update(names[i.codepoint] for i in b.glyph_infos)

for r in runs: shape(r)
o = subset.Options(); o.layout_features = ['*']; o.layout_closure = False; o.flavor = 'woff2'
s = subset.Subsetter(o); s.populate(unicodes={ord(c) for r in runs for c in r} | {0x20, 0xA0, 0x200C, 0x200D, 0x25CC}, glyphs=keep)
s.subset(full); full.flavor = 'woff2'; full.save('fonts/anek-devanagari.woff2'); print(len(runs), 'words,', len(keep), 'shapes')
