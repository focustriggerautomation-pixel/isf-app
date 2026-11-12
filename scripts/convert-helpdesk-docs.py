"""Regenerate docs/helpdesk/**/*.md from the original .docx files in helpdesk-docs/.

Stdlib only. Run from the repo root:  python -I scripts/convert-helpdesk-docs.py
The .docx files stay authoritative; the Markdown is a derived, AI-readable copy.
Never edit the generated files by hand - change the source and re-run.
"""
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

SRC = Path('helpdesk-docs')
PACK = SRC / 'ISF_AI_Help_Desk_Pack_v0.3_2'
OUT = Path('docs/helpdesk')

# HDP number range -> folder (groups follow the HDP-00 section headings)
GROUPS = [
    (range(0, 5), 'foundation'),
    (range(5, 12), 'architecture'),
    (range(12, 16), 'content'),
    (range(16, 21), 'security-privacy'),
    (range(21, 27), 'quality-operations'),
    (range(27, 29), 'team'),
    (range(29, 32), 'build-plan'),
]

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


def q(t):
    return W + t


def on(rpr, tag):
    el = None if rpr is None else rpr.find(q(tag))
    return el is not None and el.get(q('val')) not in ('0', 'false')


def runs_text(p):
    out = []
    for el in p.iter(q('r')):
        rpr = el.find(q('rPr'))
        b, i = on(rpr, 'b'), on(rpr, 'i')
        s = ''
        for c in el:
            if c.tag == q('t'):
                s += c.text or ''
            elif c.tag == q('tab'):
                s += ' '
            elif c.tag in (q('br'), q('cr')):
                s += '<br>'
        if not s.strip():
            b = i = False
        out.append((s, b, i))
    merged = []
    for s, b, i in out:
        if merged and merged[-1][1:] == (b, i):
            merged[-1] = (merged[-1][0] + s, b, i)
        else:
            merged.append((s, b, i))
    res = ''
    for s, b, i in merged:
        if (b or i) and s.strip():
            lead = s[: len(s) - len(s.lstrip())]
            trail = s[len(s.rstrip()) :]
            m = '***' if b and i else '**' if b else '*'
            res += lead + m + s.strip() + m + trail
        else:
            res += s
    return res


def para(p, styles):
    ppr = p.find(q('pPr'))
    style, lvl = '', None
    if ppr is not None:
        ps = ppr.find(q('pStyle'))
        if ps is not None:
            style = ps.get(q('val')) or ''
        np_ = ppr.find(q('numPr'))
        if np_ is not None:
            il = np_.find(q('ilvl'))
            lvl = int(il.get(q('val'))) if il is not None else 0
    return runs_text(p).strip(), styles.get(style, style).lower(), lvl


def table(tbl, styles):
    cells = tbl.findall('.//' + q('tc'))
    if len(cells) == 1:  # one-cell table = ASCII diagram
        lines = [runs_text(p).replace('<br>', '\n').replace('**', '') for p in cells[0].findall(q('p'))]
        return '```text\n' + '\n'.join(lines).rstrip() + '\n```'
    rows = []
    for tr in tbl.findall(q('tr')):
        row = []
        for tc in tr.findall(q('tc')):
            parts = [para(p, styles)[0] for p in tc.findall(q('p'))]
            row.append('<br>'.join(x for x in parts if x).replace('|', '\\|'))
        rows.append(row)
    if not rows:
        return ''
    n = max(len(r) for r in rows)
    rows = [r + [''] * (n - len(r)) for r in rows]
    lines = ['| ' + ' | '.join(rows[0]) + ' |', '|' + '---|' * n]
    lines += ['| ' + ' | '.join(r) + ' |' for r in rows[1:]]
    return '\n'.join(lines)


def convert(path):
    z = zipfile.ZipFile(path)
    styles = {}
    if 'word/styles.xml' in z.namelist():
        for s in ET.fromstring(z.read('word/styles.xml')).iter(q('style')):
            n = s.find(q('name'))
            if n is not None:
                styles[s.get(q('styleId'))] = n.get(q('val'))
    body = ET.fromstring(z.read('word/document.xml')).find(q('body'))
    out = []
    for el in body:
        if el.tag == q('p'):
            text, sname, lvl = para(el, styles)
            if not text:
                continue
            m = re.match(r'heading (\d)', sname)
            if text.count('<br>') >= 2:  # multi-line paragraph = diagram or code sample
                lang = 'json' if text.startswith('{') else 'text'
                out.append(f'```{lang}\n' + text.replace('<br>', '\n').replace('**', '') + '\n```')
            elif sname == 'title':
                out.append('# ' + text)
            elif sname == 'subtitle':
                out.append('*' + text.strip('*') + '*')
            elif m:
                out.append('#' * min(int(m.group(1)) + 1, 6) + ' ' + re.sub(r'^\*+|\*+$', '', text))
            elif lvl is not None or 'list' in sname:
                out.append('  ' * (lvl or 0) + '- ' + text)
            else:
                out.append(text)
        elif el.tag == q('tbl'):
            out.append(table(el, styles))
    md, prev_list = '', False
    for blk in out:
        is_list = blk.lstrip().startswith('- ')
        md += blk if not md else ('\n' if (is_list and prev_list) else '\n\n') + blk
        prev_list = is_list
    return md.strip() + '\n'


def main():
    jobs = [(SRC / 'Everything_the_Owner_Has_Said_1.docx', OUT / 'owner-input' / 'owner-statements.md')]
    for f in sorted(PACK.glob('HDP-*.docx')):
        folder = next(g for r, g in GROUPS if int(f.name[4:6]) in r)
        jobs.append((f, OUT / folder / (re.sub(r'[^a-z0-9]+', '-', f.stem.lower()).strip('-') + '.md')))
    for src, dest in jobs:
        title, _, rest = convert(src).partition('\n')
        note = (
            f'> Generated from `{src.as_posix()}` by `scripts/convert-helpdesk-docs.py`. '
            'The .docx is authoritative; do not edit this copy.'
        )
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(f'{title}\n\n{note}\n{rest}', encoding='utf-8', newline='\n')
        print(dest.as_posix())
    sys.stdout.flush()


if __name__ == '__main__':
    main()
