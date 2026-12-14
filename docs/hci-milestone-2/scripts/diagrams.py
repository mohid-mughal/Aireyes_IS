# Black and white flowcharts, navigation tree and low-fidelity wireframes (SVG).
import sys, html
OUT = sys.argv[1]
FONT = 'font-family="Arial, Helvetica, sans-serif"'

def txt(x, y, s, size=13, anchor='middle', weight='normal'):
    lines = s.split('\n'); h = size * 1.25; y0 = y - (len(lines) - 1) * h / 2
    return ''.join(f'<text x="{x}" y="{y0 + i*h + size*0.35:.1f}" {FONT} font-size="{size}" text-anchor="{anchor}" font-weight="{weight}" fill="#000">{html.escape(l)}</text>' for i, l in enumerate(lines))

class Flow:
    def __init__(s, w, h, title): s.w, s.h, s.el, s.n = w, h, [], {}; s.el.append(txt(w/2, 24, title, 16, weight='bold'))
    def node(s, id, kind, x, y, t, w=230, h=54):
        s.n[id] = (kind, x, y, w, h)
        if kind == 'oval': s.el.append(f'<ellipse cx="{x}" cy="{y}" rx="{w/2}" ry="{h/2}" fill="#fff" stroke="#000" stroke-width="1.5"/>')
        elif kind == 'dia': s.el.append(f'<polygon points="{x},{y-h/2} {x+w/2},{y} {x},{y+h/2} {x-w/2},{y}" fill="#fff" stroke="#000" stroke-width="1.5"/>')
        else: s.el.append(f'<rect x="{x-w/2}" y="{y-h/2}" width="{w}" height="{h}" fill="#fff" stroke="#000" stroke-width="1.5"/>')
        s.el.append(txt(x, y, t, 12))
    def port(s, id, side):
        k, x, y, w, h = s.n[id]
        return {'b': (x, y+h/2), 't': (x, y-h/2), 'l': (x-w/2, y), 'r': (x+w/2, y)}[side]
    def edge(s, a, b, sa='b', sb='t', label=None, via=None):
        p1, p2 = s.port(a, sa), s.port(b, sb)
        pts = [p1] + (via or []) + [p2]
        d = ' '.join(f'{x},{y}' for x, y in pts)
        s.el.append(f'<polyline points="{d}" fill="none" stroke="#000" stroke-width="1.3" marker-end="url(#ah)"/>')
        if label:
            lx, ly = (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2
            s.el.append(f'<rect x="{lx-16}" y="{ly-9}" width="32" height="16" fill="#fff"/>' + txt(lx, ly, label, 11, weight='bold'))
    def save(s, name):
        head = f'<svg xmlns="http://www.w3.org/2000/svg" width="{s.w}" height="{s.h}" viewBox="0 0 {s.w} {s.h}"><defs><marker id="ah" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><polygon points="0,0 10,4 0,8" fill="#000"/></marker></defs><rect width="100%" height="100%" fill="#fff"/>'
        open(f'{OUT}/{name}.svg', 'w').write(head + ''.join(s.el) + '</svg>')

# ---------- T1 ----------
f = Flow(780, 900, 'Flow T1: Ask about the air and understand the answer')
f.node('s', 'oval', 280, 70, 'Open AirEyes (Home)', 220, 46)
f.node('a', 'rect', 280, 150, 'Tap a quick question\n(Now, Next 6 hours, Today, This week)\nor type a question')
f.node('d1', 'dia', 280, 250, 'Emergency or\nmedical question?', 210, 80)
f.node('r1', 'rect', 600, 250, 'Show refusal with\n"Call 1122" and what\nthe Assistant can do', 210, 66)
f.node('d2', 'dia', 280, 370, 'Topic supported\nand place known?', 210, 80)
f.node('r2', 'rect', 600, 370, 'Same-page message: say why,\nsuggest 2 questions or ask\nONE clarifying question', 230, 66)
f.node('b', 'rect', 280, 480, 'Progress: reading question,\ngetting air data, writing answer')
f.node('c', 'rect', 280, 560, 'Verdict first:\ncategory word, number, icon')
f.node('d', 'rect', 280, 640, 'How I read your question:\nplace, time, pollutant, scale, data used')
f.node('e', 'rect', 280, 720, 'Chart, or Exact values table,\nthen Details (sources, update time)')
f.node('z', 'oval', 280, 820, 'User can say what the\nanswer refers to', 230, 56)
f.node('z2', 'oval', 600, 178, 'End', 90, 34)
f.edge('s', 'a'); f.edge('a', 'd1'); f.edge('d1', 'r1', 'r', 'l', 'Yes'); f.edge('r1', 'z2', 't', 'b')
f.edge('d1', 'd2', label='No'); f.edge('d2', 'r2', 'r', 'l', 'No'); f.edge('r2', 'a', 'b', 'r', via=[(600, 440), (730, 440), (730, 150)])
f.edge('d2', 'b', label='Yes'); f.edge('b', 'c'); f.edge('c', 'd'); f.edge('d', 'e'); f.edge('e', 'z')
f.save('flow-t1-ask')

# ---------- T2 ----------
f = Flow(720, 820, 'Flow T2: Check and correct how the question was read')
f.node('s', 'oval', 260, 70, 'Answer is shown', 200, 46)
f.node('a', 'rect', 260, 150, 'Read "How I read your question"\n(boxes marked "assumed" were\nnot in the question)', 250, 62)
f.node('d1', 'dia', 260, 260, 'Reading\ncorrect?', 170, 80)
f.node('ok', 'oval', 460, 260, 'Done', 100, 40)
f.node('b', 'rect', 260, 370, 'Tap the wrong box:\nplace, time or pollutant')
f.node('c', 'rect', 260, 450, 'Pick from suggestions\n(autocomplete, time and pollutant options)')
f.node('e', 'rect', 260, 530, 'Answer re-runs at once.\nPrevious reading is kept.')
f.node('d2', 'dia', 260, 630, 'Better?', 150, 70)
f.node('u', 'rect', 560, 630, '"Not what I meant: go back"\n(one step back per tap)', 220, 54)
f.node('z', 'oval', 260, 740, 'Corrected answer (2 taps)', 230, 46)
f.edge('s', 'a'); f.edge('a', 'd1'); f.edge('d1', 'ok', 'r', 'l', 'Yes'); f.edge('d1', 'b', label='No'); f.edge('b', 'c'); f.edge('c', 'e'); f.edge('e', 'd2')
f.edge('d2', 'z', label='Yes'); f.edge('d2', 'u', 'r', 'l', 'No'); f.edge('u', 'a', 't', 'r', via=[(560, 150)])
f.save('flow-t2-correct')

# ---------- T3 ----------
f = Flow(760, 640, 'Flow T3: Act on an answer (plan or record)')
f.node('s', 'oval', 380, 70, 'Answer is shown', 200, 46)
f.node('d', 'dia', 380, 160, 'Plan or\nrecord?', 160, 76)
f.node('p1', 'rect', 190, 260, 'Tap "Plan an activity"', 220, 46)
f.node('p2', 'rect', 190, 340, 'Planner opens with the same\nplace and time (carried over)', 230, 54)
f.node('p3', 'rect', 190, 425, 'Choose activity and tap\n"Find the best times"', 230, 54)
f.node('p4', 'rect', 190, 505, 'Choose a time.\nSaved only now.', 230, 50)
f.node('j1', 'rect', 570, 260, 'Tap "Save to journal"', 220, 46)
f.node('j2', 'rect', 570, 340, 'Review and edit the note.\nPrivate: not shared with a doctor', 240, 54)
f.node('j3', 'rect', 570, 425, 'Tap "Save note"', 220, 46)
f.node('z', 'oval', 380, 590, 'Decision recorded', 190, 44)
f.edge('s', 'd'); f.edge('d', 'p1', 'l', 't', 'Plan', via=[(190, 160)]); f.edge('d', 'j1', 'r', 't', 'Record', via=[(570, 160)])
f.edge('p1', 'p2'); f.edge('p2', 'p3'); f.edge('p3', 'p4'); f.edge('p4', 'z', 'b', 'l', via=[(190, 590)])
f.edge('j1', 'j2'); f.edge('j2', 'j3'); f.edge('j3', 'z', 'b', 'r', via=[(570, 590)])
f.save('flow-t3-act')

# ---------- navigation ----------
f = Flow(1180, 560, 'Navigation structure (patient): five labelled tabs')
f.node('root', 'rect', 590, 75, 'AirEyes patient app', 220, 44)
tabs = [('Home', ['Ask AirEyes (Assistant)', 'Air now, forecast, history', 'Saved places']), ('Journal', ['Log a symptom', 'Past entries']),
        ('Plan', ['Activity planner', 'Route planner']), ('Community', ['Reports, forum, polls']),
        ('More', ['Track: Air Story, Monitoring', 'Care: Doctors, Reports, Profile', 'Account: Notifications,\nPrivacy, Security'])]
for i, (t, kids) in enumerate(tabs):
    x = 130 + i * 230
    f.node(t, 'rect', x, 180, t, 160, 44); f.edge('root', t, 'b', 't', via=[(590, 125), (x, 125)])
    for j, k in enumerate(kids):
        id = f'{t}{j}'; f.node(id, 'rect', x, 270 + j * 80, k, 205, 52); f.edge(t if j == 0 else f'{t}{j-1}', id)
f.save('navigation-structure')

# ---------- low-fidelity wireframes ----------
def phone(name, title, parts):
    W, H = 380, 760
    el = [f'<rect x="10" y="10" width="{W-20}" height="{H-20}" rx="28" fill="#fff" stroke="#000" stroke-width="2"/>', txt(W/2, 44, title, 14, weight='bold')]
    for p in parts:
        kind = p[0]
        if kind == 'box':
            _, x, y, w, h, label = p[:6]; dashed = len(p) > 6 and p[6]
            el.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#fff" stroke="#000" stroke-width="1.4" {"stroke-dasharray=\"6 4\"" if dashed else ""}/>')
            el.append(txt(x + w/2, y + h/2, label, 11))
        elif kind == 'x':
            _, x, y, w, h, label = p
            el.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#fff" stroke="#000" stroke-width="1.2"/><line x1="{x}" y1="{y}" x2="{x+w}" y2="{y+h}" stroke="#000"/><line x1="{x+w}" y1="{y}" x2="{x}" y2="{y+h}" stroke="#000"/>')
            el.append(f'<rect x="{x+w/2-60}" y="{y+h/2-10}" width="120" height="20" fill="#fff"/>' + txt(x + w/2, y + h/2, label, 11))
        elif kind == 'pill':
            _, x, y, labels = p
            for l in labels:
                w = 18 + 7 * len(l); el.append(f'<rect x="{x}" y="{y}" width="{w}" height="30" rx="15" fill="#fff" stroke="#000" stroke-width="1.2"/>' + txt(x + w/2, y + 15, l, 11)); x += w + 8
        elif kind == 't':
            _, x, y, s = p[:4]; el.append(txt(x, y, s, p[4] if len(p) > 4 else 11, 'start'))
        elif kind == 'note':
            _, x, y, s = p; el.append(f'<text x="{x}" y="{y}" {FONT} font-size="11" font-style="italic" fill="#000">{html.escape(s)}</text>')
    tabs = ['Home', 'Journal', 'Plan', 'Community', 'More']
    el.append(f'<line x1="10" y1="{H-80}" x2="{W-10}" y2="{H-80}" stroke="#000"/>')
    for i, t in enumerate(tabs):
        x = 38 + i * 76; el.append(f'<rect x="{x-12}" y="{H-70}" width="24" height="20" fill="#fff" stroke="#000"/>' + txt(x, H-38, t, 10))
    open(f'{OUT}/{name}.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><rect width="100%" height="100%" fill="#fff"/>' + ''.join(el) + '</svg>')

phone('wf1-home', 'W1 Home', [
    ('t', 30, 80, 'Good morning, [name]', 13),
    ('box', 30, 95, 320, 120, ''), ('t', 42, 115, 'Ask AirEyes about the air'), ('pill', 42, 128, ['Now', 'Next 6 hours', 'Today', 'This week']),
    ('box', 42, 170, 220, 32, 'Type a question...'), ('box', 270, 170, 68, 32, 'Ask'),
    ('box', 30, 225, 320, 92, 'Personal monitoring is off\nWhat it collects | Why | How to stop\n[Review and turn on]  [Not now]'),
    ('box', 30, 327, 320, 60, 'Place: [last place]  (type to change,\nsuggestions appear as you type)'),
    ('x', 30, 397, 320, 150, 'AQI gauge + verdict'), ('x', 30, 557, 320, 110, 'Forecast chart'),
])
phone('wf2-assistant-start', 'W2 Assistant, first use', [
    ('box', 30, 62, 320, 44, 'Not medical advice. [Emergency: call 1122]'),
    ('t', 30, 130, 'What would you like to know?', 13),
    ('pill', 30, 145, ['Now', 'Next 6 hours', 'Today', 'This week']),
    ('t', 30, 200, 'Examples'),
    ('box', 30, 210, 320, 36, 'Is it okay to walk to the bus stop at 8?'), ('box', 30, 252, 320, 36, 'Bad days this week?'),
    ('box', 30, 294, 320, 36, 'PM2.5 in Gulberg this evening'), ('box', 30, 336, 320, 36, 'Best time for a run tomorrow?'),
    ('box', 30, 520, 320, 150, ''), ('t', 42, 545, 'Your question'), ('box', 42, 556, 220, 40, 'For example: tmrw 6pm in G-9'), ('box', 270, 556, 68, 40, 'Ask'),
    ('note', 42, 620, 'Hint: short forms work ("tmrw", "g9")'),
])
phone('wf3-answer', 'W3 Layered answer', [
    ('box', 150, 62, 200, 34, '[user question]'),
    ('box', 30, 106, 320, 62, 'VERDICT: icon + category word + number\nwhat it means in one line'),
    ('box', 30, 178, 320, 140, ''), ('t', 42, 198, 'How I read your question'),
    ('box', 42, 210, 70, 30, 'AQI', True), ('t', 118, 230, 'in'), ('box', 134, 210, 150, 30, 'Home (G-9)', True),
    ('box', 42, 246, 110, 30, 'Today 08:00', True), ('t', 158, 266, 'on US AQI. Data:'), ('box', 250, 246, 90, 30, 'Not used', True),
    ('box', 42, 282, 160, 28, '[Not what I meant]'),
    ('pill', 30, 328, ['Chart', 'Exact values']), ('x', 30, 366, 320, 130, 'Chart OR table'),
    ('box', 30, 506, 320, 60, 'In plain words: short explanation\n(safety checked)'),
    ('box', 30, 574, 320, 30, '> Details: sources, update time'),
    ('box', 30, 612, 150, 36, 'Plan an activity'), ('box', 190, 612, 160, 36, 'Save to journal'),
])
phone('wf4-correct-and-fail', 'W4 Correction and failure', [
    ('t', 30, 80, 'Editing a box (place):', 12),
    ('box', 30, 92, 320, 40, 'Type a place...'), ('pill', 30, 140, ['Home (G-9)', 'F-7', 'G-11']),
    ('note', 30, 192, 'Pick one: answer re-runs, old reading kept for undo'),
    ('line', 0), ('t', 30, 232, 'Same-page failure message:', 12),
    ('box', 30, 244, 320, 120, "I can't answer about rain yet.\nAirEyes has air quality data only.\n\nI can answer these instead:\n[Air quality now] [Best time today]"),
    ('t', 30, 392, 'One clarifying question:', 12),
    ('box', 30, 404, 320, 110, 'Which place did you mean by "Murree"?\n[Type a place...]\n[Home (G-9)] [Islamabad] [G-9]'),
    ('t', 30, 542, 'Safety refusal:', 12),
    ('box', 30, 554, 320, 100, "I can't answer medical questions.\nUse your action plan or ask your doctor.\n[Call 1122]  [I can answer these instead]"),
])
print('ok')
