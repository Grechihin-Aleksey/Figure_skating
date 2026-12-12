#!/usr/bin/env python3
"""Перенос данных сезона из ISUCalcFS в пакет сезона.

  python3 import_isucalcfs.py elements <ELM.DBF> <season_dir>
      Элементы из базы ФФККР, которых нет в SOV ISU, -> custom-elements.csv
  python3 import_isucalcfs.py verification <verif.xml> <season_dir>
      Группы верификации -> verification/<группа>.json
"""
import csv, json, os, re, struct, sys

# ---------- DBF ----------
def read_dbf(path):
    d = open(path, 'rb').read()
    n, hl, rl = struct.unpack('<IHH', d[4:12])
    fields, i, off = [], 32, 1
    while d[i] != 0x0D:
        fields.append((d[i:i+11].split(b'\0')[0].decode('latin1'), off, d[i+16])); off += d[i+16]; i += 32
    rows = []
    for r in range(n):
        rec = d[hl + r*rl: hl + (r+1)*rl]
        if rec[:1] == b'*':
            continue
        rows.append({nm: rec[o:o+l].decode('cp1251', 'replace').strip().strip('\0') for nm, o, l in fields})
    return rows

GOE_FIELDS = ['ELM_VAL8', 'ELM_VAL9', 'ELM_VAL1', 'ELM_VAL2', 'ELM_VAL3', 'ELM_VAL4',
              'ELM_VAL5', 'ELM_VAL6', 'ELM_VAL7', 'ELM_VAL10', 'ELM_VAL11']  # -5..-1, база, +1..+5
TYPE_CAT = {'J': 'jump', 'O': 'spin', 'S': 'step', 'U': 'choreo'}
SINGLES_PAIRS_GROUPS = {'S', 'P'}

def elements(dbf, season_dir):
    sov = set()
    for f in json.load(open(os.path.join(season_dir, 'season.json')))['elements']:
        sov |= {r['code'] for r in csv.DictReader(open(os.path.join(season_dir, f), encoding='utf-8'))}
    seen, out = set(), []
    for r in read_dbf(dbf):
        code = r['ELM_SNAME']
        disc = 'singles_pairs' if r['ELM_GROUP'] in SINGLES_PAIRS_GROUPS else 'ice_dance'
        if not code or code in sov or (disc, code) in seen:
            continue
        seen.add((disc, code))
        v = [float(r[f] or 0) for f in GOE_FIELDS]
        out.append({
            'discipline': disc, 'category': TYPE_CAT.get(r['ELM_TYPE'], 'other'), 'code': code,
            'name': r['ELM_NAME'], 'base': f"{v[5]:.2f}", 'goe_percent': '',
            **{f"goe{g:+d}": f"{x:.2f}" for g, x in zip([-5,-4,-3,-2,-1,1,2,3,4,5], v[:5] + v[6:])},
            'comment': 'из ELM.DBF ФФККР 2026/27',
        })
    path = os.path.join(season_dir, 'custom-elements.csv')
    cols = ['discipline','category','code','name','base','goe_percent'] + \
           [f"goe{g:+d}" for g in [-5,-4,-3,-2,-1,1,2,3,4,5]] + ['comment']
    with open(path, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(out)
    print(f"{path}: {len(out)} дополнительных элементов")

# ---------- верификация ----------
# Типы ISUCalcFS: J — прыжок (в любом элементе), C — каскад, L — секвенция, O — вращение, S — дорожка/хорео, U — хорео/спираль
ELM_TYPE = {'J': ['jump'], 'C': ['combination'], 'L': ['sequence'], 'O': ['spin'], 'S': ['step', 'choreo'], 'U': ['choreo']}
SEGMENT = {'S': 'SP', 'F': 'FS'}

def convert_rule(a):
    kinds = list(dict.fromkeys(k for c in a.get('ELM_TYPE', '').strip() for k in ELM_TYPE.get(c, [c])))
    elems = [e for e in a.get('ELM_SNAME', '').split(';') if e]
    num, num2 = int(a.get('WBP_NUM') or 0), int(a.get('WBP_NUM2') or 0)
    rt = a.get('WBP_RTYPE', '')
    rule = {'name': a.get('WBP_RNAME', '')}
    match = 'family' if a.get('ELM_WOLVL') == '1' else 'exact'
    if rt == '':
        rule.update(type='required', element_types=kinds, elements=elems, min=num or 1, match=match)
    elif rt == '1':
        rule.update(type='max_elements', element_types=kinds, max=num)
        if elems: rule.update(elements=elems, match=match)
    elif rt == '2':
        rule.update(type='max_jumps_in_combination', max=num)
    elif rt == '3':
        rule.update(type='forbidden', element_types=kinds, elements=elems, match=match)
    elif rt == '4':
        rule.update(type='max_repeats', element_types=kinds, elements=elems, max=num, scope='combination' if a.get('WBP_RLEVEL') == '2' else 'program')
        rule['review'] = 'Перенесено из ISUCalcFS (тип 4), проверьте смысл WBP_NUM2=%s' % num2 if num2 else None
    elif rt == '7':
        rule.update(type='max_combinations_with_jumps', jumps=num, max=num2,
                    review='Перенесено из ISUCalcFS (тип 7): число прыжков взято из WBP_NUM, проверьте')
    else:
        rule.update(type='unknown', source=a)
    return {k: v for k, v in rule.items() if v not in (None, [], '')}

def verification(xml_path, season_dir):
    x = open(xml_path, encoding='utf-8', errors='replace').read()
    out_dir = os.path.join(season_dir, 'verification'); os.makedirs(out_dir, exist_ok=True)
    n = 0
    for gm in re.finditer(r'<Verification_Group ([^>]*)>(.*?)</Verification_Group>', x, re.S):
        g = dict(re.findall(r'(\w+)="([^"]*)"', gm.group(1)))
        rules = [dict(re.findall(r'(\w+)="([^"]*)"', m)) for m in re.findall(r'<Verification_Rule ([^/]*)/>', gm.group(2))]
        rules.sort(key=lambda r: int(r.get('WBP_PRIO') or 0))
        doc = {
            'name': g['WBG_NAME'], 'discipline': {'S': 'singles', 'P': 'pairs', 'D': 'ice_dance'}.get(g['CAT_TYPE'], g['CAT_TYPE']),
            'segment': SEGMENT.get(g['SCP_TYPE'], g['SCP_TYPE']), 'source': f"verif.xml WBG_ID={g['WBG_ID']}",
            'rules': [convert_rule(r) for r in rules],
        }
        fn = re.sub(r'[^\w\-]+', '_', g['WBG_NAME']).strip('_') + '.json'
        json.dump(doc, open(os.path.join(out_dir, fn), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        n += 1
    print(f"{out_dir}: {n} групп верификации")

if __name__ == '__main__':
    {'elements': elements, 'verification': verification}[sys.argv[1]](sys.argv[2], sys.argv[3])
