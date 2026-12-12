#!/usr/bin/env python3
"""Импорт шкалы стоимостей (SOV) ISU/ФФККР из PDF в CSV пакета сезона.

Использование:
  python3 sov_import.py <discipline> <file.pdf> <out.csv>
discipline: singles_pairs | ice_dance | synchro
Нужна утилита pdftotext (poppler).
"""
import csv, re, subprocess, sys

NUM = r"-?\d+,\d+"
ROW = re.compile(rf"^(?P<head>.*?)(?P<code>\S+)\s+(?P<nums>(?:{NUM}\s+){{10}}{NUM})\s*$")
SKIP = re.compile(r"^\s*(-5|50%|Element Name|\d+\s*$)")

# В PDF иногда попадаются русские буквы, похожие на латинские (3А вместо 3A)
LOOKALIKE = str.maketrans('АВСЕНКМОРТХаеосрух', 'ABCEHKMOPTXaeocpyx')

def num(s): return float(s.replace(',', '.'))

CATEGORY = [  # раздел SOV -> категория элемента (используется в верификации)
    ('Прыжки', 'jump'), ('Вращ', 'spin'), ('Прыжок во вращение', 'spin'), ('Комбинация вращений', 'spin'),
    ('Дорожка', 'step'), ('Хореограф', 'choreo'), ('Группа', 'lift'), ('Поддержк', 'lift'),
    ('Подкрутки', 'twist'), ('Выбросы', 'throw'), ('Тодесы', 'death_spiral'), ('Парные вращения', 'pair_spin'),
    ('Комбинации парных', 'pair_spin'), ('Обводка', 'pivot'),
]

def category(discipline, section, code):
    if discipline == 'singles_pairs':
        if code.startswith('Ch'):
            return 'choreo'
        for prefix, cat in CATEGORY:
            if section.startswith(prefix):
                return cat
    if discipline == 'ice_dance':
        if 'WITH KEY POINT' in section:
            return 'pattern_kp'
        return 'pattern' if 'PATTERN' in section else 'dance'
    if discipline == 'synchro':
        return re.sub(r'^\d+\.\s*', '', section).lower()
    return 'other'

def parse(text, discipline):
    rows, section, sub = [], '', ''
    for line in text.splitlines():
        if not line.strip() or SKIP.match(line):
            continue
        m = ROW.match(line)
        if not m:
            h = line.strip()
            if discipline == 'ice_dance' and re.match(r"^\d+\. SCALES OF VALUES", h):
                section, sub = h, ''
            elif discipline == 'ice_dance' and re.match(r"^\d+\.\s", h):
                sub = re.sub(r"^\d+\.\s*", '', h)
            elif discipline != 'ice_dance' and not h.startswith(('Примечания', 'Обозначения')):
                if len(h) < 90:
                    section, sub = (h, '') if discipline != 'synchro' or re.match(r"^\d+\.", h) else (section, h)
            continue
        head = m['head'].strip()
        code, feature = m['code'].translate(LOOKALIKE), ''
        lvl = re.match(r"^Уровень\s+(\S+)\s+(\S+)$", head)
        if discipline == 'synchro' and lvl and (code == '-' or re.match(r"^(pi|s)[B1-4]$", code)):
            # Пересечение/NHE: строка таблицы = уровень элемента; код = буквы + уровень (I7, NHE12)
            level, part = lvl.groups()
            feature = '' if code == '-' else code
            head = f"Уровень {level}: {part}" + (f" + {feature}" if feature else '')
            code = re.sub(r"[B1-4]$", '', part) + level
        vals = [num(x) for x in m['nums'].split()]
        goe = vals[:5] + vals[6:]
        rows.append({
            'discipline': discipline, 'category': category(discipline, section, code), 'section': section, 'group': sub,
            'code': code, 'name': head, 'base': f"{vals[5]:.2f}",
            **{f"goe{g:+d}": f"{v:.2f}" for g, v in zip([-5,-4,-3,-2,-1,1,2,3,4,5], goe)},
        })
    return rows

if __name__ == '__main__':
    disc, pdf, out = sys.argv[1:4]
    text = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, check=True, text=True).stdout
    rows = parse(text, disc)
    with open(out, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader(); w.writerows(rows)
    print(f"{out}: {len(rows)} элементов")
