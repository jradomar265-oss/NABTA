"""Build the NABTA championship pitch deck (16:9) following the official
Create AI Agents Championship recommended structure:
cover + 12 content slides + closing + 1 appendix slide.
All claims are labelled D (demonstrated), A (assumption) or T (to test)."""

from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Emu, Inches, Pt

ROOT = Path(r"C:\Users\gamex\Documents\ChatGPT\Ai Teacher Agent")
OUT = ROOT / "pitch" / "NABTA_Pitch_Deck_v1.pptx"
IMG = ROOT / "docs" / "ui-redesign" / "impl"

# ---------------------------------------------------------------- palette
FOREST_900 = RGBColor(0x0A, 0x1F, 0x18)
FOREST_800 = RGBColor(0x0F, 0x2E, 0x24)
PLANT_700 = RGBColor(0x1A, 0x5F, 0x43)
PLANT_600 = RGBColor(0x22, 0x7A, 0x55)
PLANT_500 = RGBColor(0x2E, 0x91, 0x66)
LEAF_600 = RGBColor(0x3F, 0x9A, 0x4E)
LIME_500 = RGBColor(0xC7, 0xF0, 0x4A)
LIME_100 = RGBColor(0xED, 0xF8, 0xD9)
MINT_50 = RGBColor(0xF4, 0xF9, 0xF5)
CREAM = RGBColor(0xFB, 0xFA, 0xF6)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
INK = RGBColor(0x10, 0x24, 0x1C)
GREY = RGBColor(0x5A, 0x6B, 0x62)
LINE = RGBColor(0xDA, 0xE6, 0xDD)
GOLD = RGBColor(0xC8, 0x9A, 0x2B)

FONT = "Segoe UI"
W = Inches(13.333)
H = Inches(7.5)

prs = Presentation()
prs.slide_width = W
prs.slide_height = H
BLANK = prs.slide_layouts[6]


def rect(slide, x, y, w, h, fill=None, line=None, radius=None, shape=MSO_SHAPE.ROUNDED_RECTANGLE):
    shp = slide.shapes.add_shape(shape, x, y, w, h)
    if fill is None:
        shp.fill.background()
    else:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(0.9)
    if radius is not None and shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        shp.adjustments[0] = radius
    shp.shadow.inherit = False
    return shp


def text(slide, x, y, w, h, runs, size=14, color=INK, bold=False, align=PP_ALIGN.LEFT,
         anchor=MSO_ANCHOR.TOP, line_spacing=1.0, space_after=4):
    """runs: str or list of (text, dict overrides) tuples; '\n' splits paragraphs."""
    box = slide.shapes.add_textbox(x, y, w, h)
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    if isinstance(runs, str):
        runs = [[(runs, {})]]
    elif runs and isinstance(runs[0], tuple):
        runs = [runs]
    first = True
    for para in runs:
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.alignment = align
        p.line_spacing = line_spacing
        p.space_after = Pt(space_after)
        for txt, over in para:
            r = p.add_run()
            r.text = txt
            f = r.font
            f.name = over.get("font", FONT)
            f.size = Pt(over.get("size", size))
            f.bold = over.get("bold", bold)
            f.color.rgb = over.get("color", color)
            if over.get("italic"):
                f.italic = True
    return box


def bullets(slide, x, y, w, h, items, size=13, color=INK, gap=6, bullet_color=None):
    box = slide.shapes.add_textbox(x, y, w, h)
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    first = True
    for item in items:
        if isinstance(item, tuple):
            head, rest = item
            runs_seq = [(head, {"bold": True, "color": color}), (rest, {"color": color})]
        else:
            runs_seq = [(item, {"color": color})]
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.line_spacing = 1.0
        p.space_after = Pt(gap)
        r0 = p.add_run()
        r0.text = "•  "
        r0.font.name = FONT
        r0.font.size = Pt(size)
        r0.font.bold = True
        r0.font.color.rgb = bullet_color or PLANT_500
        for txt, over in runs_seq:
            r = p.add_run()
            r.text = txt
            r.font.name = FONT
            r.font.size = Pt(size)
            r.font.bold = over.get("bold", False)
            r.font.color.rgb = over.get("color", color)
    return box


def header(slide, kicker, title, subtitle=None, dark=False):
    tcol = WHITE if dark else FOREST_900
    kcol = LIME_500 if dark else PLANT_500
    scol = RGBColor(0xC5, 0xD8, 0xCD) if dark else GREY
    text(slide, Inches(0.62), Inches(0.42), Inches(11.9), Inches(0.3),
         [[(kicker.upper(), {"size": 10.5, "bold": True, "color": kcol})]])
    text(slide, Inches(0.6), Inches(0.72), Inches(12.1), Inches(0.85),
         [[(title, {"size": 27, "bold": True, "color": tcol})]], line_spacing=0.95)
    y = Inches(1.62)
    if subtitle:
        text(slide, Inches(0.62), Inches(1.58), Inches(12.0), Inches(0.42),
             [[(subtitle, {"size": 12.5, "color": scol})]])
        y = Inches(2.08)
    ln = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.62), y - Inches(0.06), Inches(1.1), Pt(3))
    ln.fill.solid()
    ln.fill.fore_color.rgb = LIME_500
    ln.line.fill.background()
    ln.shadow.inherit = False
    return y + Inches(0.16)


def footer(slide, n, total, dark=False):
    col = RGBColor(0x7F, 0x95, 0x8A) if dark else RGBColor(0x8A, 0x9B, 0x92)
    text(slide, Inches(0.62), Inches(6.98), Inches(7.5), Inches(0.3),
         [[("NABTA  ·  Create AI Agents Championship 2026  ·  draft v1", {"size": 8.5, "color": col})]])
    text(slide, Inches(12.1), Inches(6.98), Inches(0.66), Inches(0.3),
         [[(f"{n:02d}/{total:02d}", {"size": 8.5, "color": col})]], align=PP_ALIGN.RIGHT)


def notes(slide, txt):
    slide.notes_slide.notes_text_frame.text = txt


def card(slide, x, y, w, h, title, items, tag=None, title_color=FOREST_900,
         fill=WHITE, size=11.5, tag_color=None):
    rect(slide, x, y, w, h, fill=fill, line=LINE, radius=0.03)
    inner = x + Inches(0.22)
    iw = w - Inches(0.44)
    ty = y + Inches(0.16)
    if tag:
        tag_w = Inches(0.9) if len(tag) <= 3 else Inches(1.35)
        channel = rect(slide, x + w - tag_w - Inches(0.16), ty, tag_w, Inches(0.26),
                       fill=LIME_100, line=None, radius=0.4)
        text(slide, x + w - tag_w - Inches(0.16), ty + Inches(0.03), tag_w, Inches(0.22),
             [[(tag, {"size": 8, "bold": True, "color": PLANT_700})]], align=PP_ALIGN.CENTER)
    text(slide, inner, ty, iw - Inches(1.4), Inches(0.3),
         [[(title, {"size": 11.5, "bold": True, "color": title_color})]])
    bullets(slide, inner, ty + Inches(0.34), iw, h - Inches(0.55), items, size=size,
            bullet_color=tag_color or PLANT_500, gap=4)


TOTAL = 15
pic_cache = {}


def picture(slide, path, x, y, w=None, h=None):
    p = str(path)
    pic = slide.shapes.add_picture(p, x, y, width=w, height=h)
    pic.line.color.rgb = LINE
    pic.line.width = Pt(1)
    return pic


# ================================================================ COVER
s = prs.slides.add_slide(BLANK)
bg = rect(s, 0, 0, W, H, fill=FOREST_900, shape=MSO_SHAPE.RECTANGLE)
# lime arc accent
arc = rect(s, Inches(9.4), Inches(-1.4), Inches(6.4), Inches(6.4), fill=None, line=None, shape=MSO_SHAPE.OVAL)
arc.line.color.rgb = RGBColor(0x1E, 0x4A, 0x38)
arc.line.width = Pt(2)
arc2 = rect(s, Inches(10.3), Inches(-0.5), Inches(4.6), Inches(4.6), fill=None, line=None, shape=MSO_SHAPE.OVAL)
arc2.line.color.rgb = LIME_500
arc2.line.width = Pt(1.4)

# brand mark
dot = rect(s, Inches(0.9), Inches(0.85), Inches(0.62), Inches(0.62), fill=LIME_500, shape=MSO_SHAPE.OVAL)
text(s, Inches(0.9), Inches(0.97), Inches(0.62), Inches(0.4),
     [[("N", {"size": 20, "bold": True, "color": FOREST_900})]], align=PP_ALIGN.CENTER)

text(s, Inches(0.9), Inches(2.15), Inches(9.2), Inches(0.4),
     [[("CREATE AI AGENTS CHAMPIONSHIP 2026", {"size": 11, "bold": True, "color": LIME_500})]])
text(s, Inches(0.86), Inches(2.55), Inches(9.6), Inches(1.9),
     [[("NABTA", {"size": 92, "bold": True, "color": WHITE})]], line_spacing=0.9)
text(s, Inches(0.9), Inches(4.15), Inches(9.4), Inches(1.0),
     [[("AI lesson prep the school can approve.", {"size": 24, "color": RGBColor(0xD8, 0xE9, 0xDE)})]],
     line_spacing=1.05)
text(s, Inches(0.9), Inches(4.95), Inches(9.4), Inches(0.5),
     [[("A teacher's agent that drafts objectives and questions from a lesson — and lets only the teacher publish them.",
        {"size": 12.5, "color": RGBColor(0xA8, 0xC2, 0xB4)})]])
# bottom meta strip
meta = rect(s, Inches(0.9), Inches(6.1), Inches(11.6), Inches(0.02), fill=RGBColor(0x2A, 0x50, 0x3E), shape=MSO_SHAPE.RECTANGLE)
text(s, Inches(0.9), Inches(6.3), Inches(5.4), Inches(0.7),
     [[("Prototype: NABTA v0 (Next.js + Supabase)", {"size": 10, "color": RGBColor(0x9D, 0xB6, 0xA8)})],
      [("Workflow: lesson → AI drafts → teacher approves → student practice → evidence", {"size": 10, "color": RGBColor(0x9D, 0xB6, 0xA8)})]])
text(s, Inches(6.6), Inches(6.3), Inches(5.9), Inches(0.7),
     [[("Prepared for the Create AI Agents Championship", {"size": 10, "color": RGBColor(0x9D, 0xB6, 0xA8)})],
      [("Submission phase: 4 Dec 2026 – 4 Jan 2027", {"size": 10, "color": RGBColor(0x9D, 0xB6, 0xA8)})]],
     align=PP_ALIGN.RIGHT)
notes(s, """COVER — 10 seconds.
Say: "NABTA is AI lesson preparation that a school can actually approve. The teacher stays in charge; the server, not the prompt, enforces it."
Do not read the slide. Name the business, the agent, and the promise, then move.
Reminder: keep the deck to 12-15 slides; this file is a draft to adapt.""")

# ================================================================ SLIDE 1
s = prs.slides.add_slide(BLANK)
y = header(s, "01 · Business concept & AI agent", "The business, and the agent that makes it possible.",
           "NABTA sells lesson preparation and practice to schools. The agent does the drafting; the teacher does the deciding.")
card(s, Inches(0.62), y, Inches(6.05), Inches(2.16), "The business", [
    ("What: ", "a classroom platform for grades 6–12 — lesson, practice, XP, teacher evidence."),
    ("Model: ", "annual school subscription, priced per school with a per-teacher tier."),
    ("First market: ", "UAE private schools (KHDA / ADEK), British, IB and American."),
    ("Why now: ", "schools must adopt AI, and fear unapproved content."), ], tag="BUSINESS", size=10.2)
card(s, Inches(0.62), y + Inches(2.35), Inches(6.05), Inches(2.16), "The agent: NABTA Lesson Intelligence", [
    ("Does: ", "reads a saved lesson and drafts objectives plus challenge questions."),
    ("Decides: ", "which part of the lesson supports each objective; count and difficulty."),
    ("Refuses: ", "without an approved objective, or when a lesson is too short."),
    ("Never: ", "publishes, sends, or shows a student anything — only the teacher can."), ], tag="AGENT", size=10.2)
picture(s, IMG / "teacher-verify" / "overview-1440.png", Inches(7.0), y - Inches(0.06), h=Inches(3.55))
text(s, Inches(7.0), y + Inches(3.62), Inches(5.7), Inches(0.85),
     [[("Prototype: teacher studio with real classes, lessons and a review queue. Every AI panel carries a MOCK or LIVE badge.",
        {"size": 9.3, "color": GREY})]], line_spacing=1.02)
text(s, Inches(7.0), y + Inches(4.42), Inches(5.7), Inches(0.3),
     [[("Screenshot: NABTA teacher studio, local build, 17 Nov 2026.", {"size": 8.2, "italic": True, "color": GREY})]])
footer(s, 2, TOTAL)
notes(s, """SLIDE 1 — 20 seconds.
Say: "NABTA is a learning platform sold to schools. The agent is the lesson-prep half of it: it drafts, the teacher approves, students only ever see approved work."
One sentence on the example: "A Grade 8 ecosystems lesson becomes five objective-linked questions in about a minute — and none of it reaches a student until the teacher publishes it."
Avoid: technical adjectives, model names, and 'revolutionary'.""")

# ================================================================ SLIDE 2
s = prs.slides.add_slide(BLANK)
y = header(s, "02 · Problem & solution", "Hours of prep, and AI content schools cannot verify.",
           "The problem is not generating text. It is trusting it enough to put it in front of a class.")
card(s, Inches(0.62), y, Inches(5.9), Inches(3.5), "The problem", [
    ("Prep time: ", "a teacher prepares one lesson in 30–45 minutes (A — assumption to time with teachers)."),
    ("No evidence loop: ", "after the lesson, most systems store a mark, not what each student misunderstood."),
    ("Unsafe AI: ", "generic chatbots produce confident, unsourced content with no approval record."),
    ("Workaround today: ", "shared folders, hand-made worksheets, one-off ChatGPT prompts, and trust."), ], tag="PROBLEM", fill=CREAM)
card(s, Inches(6.72), y, Inches(5.95), Inches(3.5), "Our solution", [
    ("Drafts: ", "objectives with an evidence quote, and questions tied to an approved objective."),
    ("Approves: ", "the teacher, on a screen the app controls — not the model."),
    ("Enforces: ", "the database: unapproved objectives are unreadable to students by policy."),
    ("Closes the loop: ", "server-side grading returns per-objective evidence, then suggests class practice."), ], tag="SOLUTION")
# before/after strip
ba_y = Inches(5.55)
rect(s, Inches(0.62), ba_y, Inches(5.9), Inches(0.95), fill=CREAM, line=LINE, radius=0.05)
text(s, Inches(0.85), ba_y + Inches(0.12), Inches(5.4), Inches(0.7),
     [[("TODAY", {"size": 8.5, "bold": True, "color": GOLD})],
      [("Lesson note → hand-written objectives → worksheet → photocopy → mark in a spreadsheet", {"size": 10.5, "color": INK})]], line_spacing=1.0)
rect(s, Inches(6.72), ba_y, Inches(5.95), Inches(0.95), fill=LIME_100, line=LINE, radius=0.05)
text(s, Inches(6.95), ba_y + Inches(0.12), Inches(5.45), Inches(0.7),
     [[("WITH NABTA", {"size": 8.5, "bold": True, "color": PLANT_700})],
      [("Lesson → agent drafts → teacher approves → student practice → server grades → evidence per objective", {"size": 10.5, "color": INK})]], line_spacing=1.0)
footer(s, 3, TOTAL)
notes(s, """SLIDE 2 — 20 seconds.
Say: "Every school wants AI help with prep. The blocker is not output quality, it is accountability — who approved this content, and can you prove it?"
Name the user: the teacher. Name the payer: the school. Then the next slide.
Do not claim a measured time saving yet: label it as an estimate until you have timed 5 real teachers.""")

# ================================================================ SLIDE 3
s = prs.slides.add_slide(BLANK)
y = header(s, "03 · Customers, persona & market", "The student uses it; the school pays for it.",
           "A realistic first market: UAE private schools under KHDA and ADEK.")
card(s, Inches(0.62), y, Inches(3.9), Inches(3.02), "Who uses / who pays", [
    ("Users: ", "students in grades 6–12, and their subject teachers."),
    ("Buyer: ", "Head of Curriculum, Head of Digital Learning, or the school group's CIO."),
    ("Budget line: ", "teaching & learning software, not tuition."),
    ("Decision unit: ", "often the school group (GEMS, Aldar, Taaleem, Cognita)."), ], tag="AUDIENCE", size=10.4)
card(s, Inches(4.72), y, Inches(3.9), Inches(3.02), "Ideal first customer", [
    ("Persona: ", "Ms. Layla, Grade 8 science teacher, 4 classes, ~110 students."),
    ("Week: ", "6–8 hours of preparation, most of it rewriting content she already has."),
    ("Frustration: ", "AI tools give her a wall of text she must fact-check alone."),
    ("Trigger: ", "a new term, or an inspection that asks for evidence of progress."), ], tag="PERSONA", size=10.4)
# market sizing
mx = Inches(8.82)
mw = Inches(3.85)
card(s, mx, y, mw, Inches(3.02), "Market (bottom-up)", [
    ("UAE private schools: ", "~700; ~1.1M students."),
    ("Segment: ", "~420 British/IB/American schools in Dubai + Abu Dhabi."),
    ("TAM: ", "~AED 12.6M/yr at AED 18k per school (A)."),
    ("SOM (3 yrs): ", "30 schools ≈ AED 540k ARR (T)."), ], tag="MARKET", size=10.4)
# TAM / SAM / SOM bars
by = Inches(5.55)
text(s, Inches(0.62), by - Inches(0.26), Inches(5.6), Inches(0.26),
     [[("MARKET SIZE — NESTED, NOT ADDITIVE", {"size": 8.5, "bold": True, "color": PLANT_700})]])
bars = [
    ("TAM", "all ~700 UAE private schools", 1.00, LIME_500),
    ("SAM", "~420 British / IB / American schools", 0.60, RGBColor(0x86, 0xCB, 0x6B)),
    ("SOM", "30 schools by year 3 (T)", 0.045, PLANT_600),
]
btrack = Inches(2.0)
for i, (kicker_txt, desc, frac, colr) in enumerate(bars):
    yy = by + i * Inches(0.34)
    text(s, Inches(0.62), yy + Inches(0.03), Inches(0.5), Inches(0.22),
         [[(kicker_txt, {"size": 8.5, "bold": True, "color": FOREST_900})]])
    text(s, Inches(1.1), yy + Inches(0.03), Inches(2.35), Inches(0.22),
         [[(desc, {"size": 8, "color": GREY})]])
    wbar = Inches(0.10) if frac * 2.0 < 0.10 else Emu(int(btrack * frac))
    rect(s, Inches(3.5), yy, wbar, Inches(0.22), fill=colr, line=None, radius=0.0, shape=MSO_SHAPE.RECTANGLE)
text(s, Inches(0.62), by + Inches(1.02), Inches(5.75), Inches(0.5),
     [[("Price and SOM are assumptions, not a forecast. School / student counts: KHDA, ADEK, SPEA and MOE consolidated 2024–25 (SchoolIntel country map, reviewed May 2026); Dubai enrolment 387,441 across 227 schools (Mordor Intelligence, Aug 2026).",
        {"size": 7.2, "color": GREY})]], line_spacing=0.98)
card(s, Inches(6.72), Inches(5.29), Inches(5.95), Inches(1.18), "Why start here, not everywhere", [
    "Two regulators (KHDA, ADEK) cover ~60% of schools and publish inspection data — the first wedge.",
    "Arabic runtime and federal MOE mapping come after the first paid pilots.",
], size=9.0, fill=CREAM)
footer(s, 4, TOTAL)
notes(s, """SLIDE 3 — 25 seconds.
Say: "The user is the teacher, the payer is the school — two different people, and the pitch respects that. Start with Dubai and Abu Dhabi British and IB schools: about 420 institutions."
Be explicit that the price and SOM are your assumptions: "This is a bottom-up estimate, not a forecast. I have not sold one yet."
Cite the two sources on the slide. Judges reward labelled estimates and punish invented ones.""")

# ================================================================ SLIDE 4 — DEMO
s = prs.slides.add_slide(BLANK)
y = header(s, "04 · How the agent works + demo", "One task, start to finish, with the approval gate.",
           "Trigger: a teacher saves a lesson. Result: an approved objective set and a published challenge.")
steps = [
    ("1", "Trigger", "Teacher saves a lesson text"),
    ("2", "Ground", "Agent reads lesson + class grade/subject"),
    ("3", "Draft", "Objectives + evidence quotes (JSON validated)"),
    ("4", "Approve", "TEACHER approves — nothing is visible before"),
    ("5", "Generate", "Questions tied to approved objectives"),
    ("6", "Publish", "TEACHER publishes the set"),
    ("7", "Practise", "Student answers on the quest page"),
    ("8", "Grade", "Server grades; XP once; evidence stored"),
]
sx = Inches(0.62)
sy = y + Inches(0.02)
bw = Inches(1.42)
gap = Inches(0.12)
for i, (num, label, desc) in enumerate(steps):
    x = sx + i * (bw + gap)
    approved = label in ("Approve", "Publish")
    fill = LIME_100 if approved else WHITE
    rect(s, x, sy, bw, Inches(1.42), fill=fill, line=LINE, radius=0.06)
    text(s, x + Inches(0.1), sy + Inches(0.08), bw - Inches(0.2), Inches(0.25),
         [[(num, {"size": 9, "bold": True, "color": PLANT_500})]])
    text(s, x + Inches(0.1), sy + Inches(0.3), bw - Inches(0.2), Inches(0.3),
         [[(label, {"size": 10.5, "bold": True, "color": FOREST_900})]])
    text(s, x + Inches(0.1), sy + Inches(0.62), bw - Inches(0.2), Inches(0.72),
         [[(desc, {"size": 8.2, "color": GREY})]], line_spacing=0.95)
text(s, Inches(0.62), sy + Inches(1.5), Inches(8.0), Inches(0.3),
     [[("Lime = human approval point. The model cannot approve, publish or assign anything.", {"size": 8.8, "italic": True, "color": PLANT_700})]])
# demo video placeholder
vy = Inches(4.28)
vid = rect(s, Inches(0.62), vy, Inches(7.2), Inches(2.1), fill=CREAM, line=PLANT_500, radius=0.04)
vid.line.dash_style = 4  # dashed
tri = rect(s, Inches(2.55), vy + Inches(0.55), Inches(0.9), Inches(0.9), fill=PLANT_600, shape=MSO_SHAPE.ISOSCELES_TRIANGLE)
tri.rotation = 90
text(s, Inches(3.65), vy + Inches(0.55), Inches(3.9), Inches(1.0),
     [[("EMBED THE 2-MINUTE DEMO VIDEO HERE", {"size": 10.5, "bold": True, "color": FOREST_900})],
      [("Unlisted YouTube / Vimeo / Canva link. Screen recording of the real agent: trigger → actions → outcome.", {"size": 9, "color": GREY})]], line_spacing=1.0)
text(s, Inches(0.7), vy + Inches(1.62), Inches(7.0), Inches(0.4),
     [[("Demo slide = Slide 4 in the official guide. Play the same video inside the 6-minute pitch video.", {"size": 8.5, "color": GREY})]])
picture(s, IMG / "phase-1-lesson-context" / "phase1-teacher-context-panel-1440.png", Inches(8.42), vy - Inches(0.02), h=Inches(2.3))
text(s, Inches(8.42), vy + Inches(2.32), Inches(4.3), Inches(0.5),
     [[("Prototype: the draft panel, with MOCK / LIVE badge and version history.", {"size": 8, "italic": True, "color": GREY})]])
footer(s, 5, TOTAL)
notes(s, """SLIDE 4 — 40 seconds (demo video plays, max 2 min).
Before recording the demo: fix the demo environment (apply migrations, pick mock or live) and seed one class + one lesson.
RECORDING RULES (from the official guide, p8/p9/p10/p29): the participant must be visible in a corner webcam overlay and must verbally explain the demonstration; the 6-minute pitch video requires your face visible throughout. English, 1080p 16:9, unlisted link, label sample data and any sped-up wait.
Narrate: "Teacher saves the lesson. The agent drafts. Nothing is visible yet — watch the approval gate. Now the teacher approves, generates, publishes. The student answers; the server — not the browser — grades it."
Show one case the agent refuses (no approved objective, or a short lesson) so testing and limits are visible, not claimed.
Disclose: this build runs the deterministic mock provider; say so, and say which parts are real.""")

# ================================================================ SLIDE 5
s = prs.slides.add_slide(BLANK)
y = header(s, "05 · Architecture & safety", "One diagram: model, data and the human gate.",
           "The model has no tools and no database access. It returns validated JSON to the server.")
# architecture boxes
arch = [
    ("Browser", "Student / teacher UI\n(Next.js App Router)", CREAM),
    ("Server actions", "Session + DB role re-checked\non every action", WHITE),
    ("AI provider", "Server-only key\nschema-validated JSON", WHITE),
    ("Postgres + RLS", "41 policies\nanswer keys have no student policy", WHITE),
    ("Approval gate", "Teacher approves / publishes\nbefore students can read", LIME_100),
]
aw = Inches(2.35)
ax = Inches(0.62)
ay = y + Inches(0.05)
for i, (t, d, f) in enumerate(arch):
    x = ax + i * (aw + Inches(0.16))
    rect(s, x, ay, aw, Inches(1.15), fill=f, line=LINE, radius=0.05)
    text(s, x + Inches(0.12), ay + Inches(0.1), aw - Inches(0.24), Inches(0.3),
         [[(t, {"size": 10.5, "bold": True, "color": FOREST_900})]])
    text(s, x + Inches(0.12), ay + Inches(0.4), aw - Inches(0.24), Inches(0.7),
         [[(d, {"size": 8.5, "color": GREY})]], line_spacing=0.95)
    if i < len(arch) - 1:
        text(s, x + aw + Inches(0.005), ay + Inches(0.42), Inches(0.16), Inches(0.3),
             [[("›", {"size": 14, "bold": True, "color": PLANT_500})]], align=PP_ALIGN.CENTER)
# three columns
col_y = Inches(4.18)
card(s, Inches(0.62), col_y, Inches(3.9), Inches(2.45), "Data & privacy", [
    "Rows scoped by RLS to class membership; no student can read another class.",
    "Answer keys have no student policy at all — invisible at row level.",
    "AI receives aggregates for analysis; student names are not sent.",
    "Model keys stay server-side; the browser never sees them.",
], size=10.3)
card(s, Inches(4.72), col_y, Inches(3.9), Inches(2.45), "Human approval points", [
    "Approve objectives (single or bulk).",
    "Approve → publish a challenge set.",
    "Approve and assign practice / follow-up.",
    "Approve competition results and marks.",
], size=10.3)
card(s, Inches(8.82), col_y, Inches(3.85), Inches(2.45), "When unsure, it stops", [
    "No approved objective → generation refused.",
    "Lesson too short to ground an answer → asks for more.",
    "Unusable model output after one repair → nothing saved, run logged as failed.",
    "Known limit today: mock mode only; live-model behaviour not yet measured.",
], size=10.3, tag="LIMITS")
text(s, Inches(0.62), Inches(6.72), Inches(12.0), Inches(0.3),
     [[("Everything above is demonstrated in the prototype except live-model behaviour, which is untested and labelled as such.", {"size": 8.5, "italic": True, "color": GREY})]])
footer(s, 6, TOTAL)
notes(s, """SLIDE 5 — 30 seconds.
Say: "The agent cannot act. It can only produce a draft that the server validates and the teacher approves. Answer keys are not readable by any student — not hidden by the UI, hidden by the database policy."
Point at the escalation box: "When it is unsure it refuses and says why. That is the design, not a bug."
Optional: mention the HMAC-signed provenance receipt for approved lesson context if the judge is technical.""")

# ================================================================ SLIDE 6
s = prs.slides.add_slide(BLANK)
y = header(s, "06 · Performance metrics", "What we have measured — and what we have not.",
           "Separated on purpose: demonstrated test results, assumptions, and targets.")
# table header
rows = [
    ("Internal test suites passing", "18 suites (typecheck, world, progression, analytics, AI contracts)", "D"),
    ("Grading rules verified in SQL", "60 / 22 / 70 / 68 assertions across migrations", "D"),
    ("Model accuracy on real lessons", "not measured — mock provider only", "T"),
    ("Time per prep task, today", "30–45 min (estimate; to be timed with 5 teachers)", "A"),
    ("Time per prep task, with NABTA", "target 10–15 min (not yet measured end to end)", "T"),
    ("Cost per completed task", "~USD 0.003–0.01 model + hosting (estimate, not metered)", "A"),
    ("Human input needed", "1 approval per objective set; ~10% of drafts expected to need edits", "T"),
]
ty = y + Inches(0.05)
colw = [Inches(4.3), Inches(6.6), Inches(0.9)]
hdr = ["Metric", "What we know", "Tag"]
xx = Inches(0.62)
for i, hv in enumerate(hdr):
    text(s, xx, ty, colw[i], Inches(0.28), [[(hv.upper(), {"size": 9, "bold": True, "color": PLANT_700})]])
    xx += colw[i]
ty += Inches(0.3)
for metric, what, tag in rows:
    rect(s, Inches(0.62), ty - Inches(0.03), Inches(12.1), Inches(0.46), fill=WHITE if tag == "D" else CREAM, line=LINE, radius=0.02)
    text(s, Inches(0.74), ty, colw[0] - Inches(0.2), Inches(0.4), [[(metric, {"size": 10, "bold": True, "color": FOREST_900})]])
    text(s, Inches(0.74) + colw[0], ty, colw[1] - Inches(0.2), Inches(0.4), [[(what, {"size": 9.3, "color": GREY})]])
    tcol = PLANT_600 if tag == "D" else (GOLD if tag == "A" else RGBColor(0xA0, 0x5A, 0x12))
    text(s, Inches(0.74) + colw[0] + colw[1], ty, Inches(0.6), Inches(0.4),
         [[(tag, {"size": 11, "bold": True, "color": tcol})]], align=PP_ALIGN.CENTER)
    ty += Inches(0.55)
text(s, Inches(0.62), ty + Inches(0.05), Inches(12.0), Inches(0.7),
     [[("D = demonstrated in our own tests · A = assumption, labelled as such · T = target, to be measured.  At least one real failure: a correlated RLS policy once returned zero lessons to students; fixed and now covered by a regression test.",
        {"size": 8.8, "color": GREY})]], line_spacing=1.0)
footer(s, 7, TOTAL)
notes(s, """SLIDE 6 — 25 seconds.
Say: "I will not show you an accuracy number I have not measured. What I can show is 18 automated test suites and SQL assertions on the grading rules. Accuracy on real lessons is a target; the mock provider is not evidence."
Judges' guide explicitly rewards 'at least one failure, and what you did about it' — use the RLS bug: students could read zero lessons; found, fixed, regression-tested.
Do not present estimates as measured results; the tag column is the point.""")

# ================================================================ SLIDE 7
s = prs.slides.add_slide(BLANK)
y = header(s, "07 · User validation", "Built for teachers' workflow, not yet validated with them.",
           "This is the weakest part of the entry. Here is exactly what is missing and how it gets fixed.")
card(s, Inches(0.62), y, Inches(5.9), Inches(3.05), "What we have today", [
    ("Internal review: ", "two independent audits of the product, 14 priority findings, no critical defect."),
    ("Workflow evidence: ", "the flow follows the teacher review step the product was built around."),
    ("Simulated data: ", "demo classes and answers are synthetic and labelled."),
    ("What we do not have: ", "no teacher interviews, no pilot users, no willingness-to-pay data."), ], tag="D / GAP")
card(s, Inches(6.72), y, Inches(5.95), Inches(3.05), "Next 6 weeks (planned, dated)", [
    ("By 20 Dec: ", "interview 5 Grade 6–8 teachers; time their current prep; record the hour count."),
    ("By 27 Dec: ", "put the prototype in front of 2 teachers for one lesson each; log every edit they make."),
    ("By 4 Jan: ", "report drafts accepted without edit, edits per draft, and minutes saved."),
    ("Kill criterion: ", "if fewer than 3 of 5 say they would use it weekly, we change the target user."), ], tag="T")
text(s, Inches(0.62), Inches(5.6), Inches(12.0), Inches(1.2),
     [[("Why we still believe the problem is real", {"size": 12, "bold": True, "color": FOREST_900})],
      [("Curriculum load and inspection pressure in UAE private schools push preparation onto teachers, while AI policies tighten. The wedge is not 'more content' — it is content a school can approve and audit. Until the interviews are done, treat that as a hypothesis, not a finding.",
        {"size": 10.5, "color": GREY})]], line_spacing=1.05)
footer(s, 8, TOTAL)
notes(s, """SLIDE 7 — 25 seconds.
Say plainly: "I have not validated with teachers yet. Here is the plan and the date it lands — and here is what would change my mind."
Judges often value a founder who names the gap over one who invents demand. Do not put a fake quote on this slide.
Before submission, replace this slide with real interview results (5 interviews, sample size, what changed).""")

# ================================================================ SLIDE 8
s = prs.slides.add_slide(BLANK)
y = header(s, "08 · Differentiation", "Anyone can generate a worksheet. Who approved it?",
           "Our edge is the accountability layer, not the generation.")
# matrix
cols = ["Generic AI chat", "Quiz generators", "LMS (Classroom)", "NABTA"]
rowsx = [
    ("Drafts from the actual lesson", "~", "✕", "~", "●"),
    ("Approval enforced in the database", "✕", "✕", "~", "●"),
    ("Answer keys unreadable to students", "✕", "~", "~", "●"),
    ("Grading + XP only server-side", "✕", "✕", "~", "●"),
    ("Evidence per objective for the teacher", "✕", "~", "~", "●"),
]
mx = Inches(0.62)
my = y + Inches(0.05)
w0 = Inches(4.6)
colw2 = Inches(1.9)
text(s, mx, my, w0, Inches(0.3), [[("CAPABILITY", {"size": 8.5, "bold": True, "color": PLANT_700})]])
for i, c in enumerate(cols):
    text(s, mx + w0 + i * colw2, my, colw2, Inches(0.3),
         [[(c, {"size": 8.8, "bold": True, "color": FOREST_900 if i == 3 else GREY})]], align=PP_ALIGN.CENTER)
my += Inches(0.34)
for label, *vals in rowsx:
    text(s, mx, my, w0 - Inches(0.1), Inches(0.4), [[(label, {"size": 9.5, "color": INK})]])
    for i, v in enumerate(vals):
        col = PLANT_600 if v == "●" else (GOLD if v == "~" else RGBColor(0xC0, 0xC8, 0xC3))
        text(s, mx + w0 + i * colw2, my - Inches(0.03), colw2, Inches(0.4),
             [[(v, {"size": 13, "bold": True, "color": col})]], align=PP_ALIGN.CENTER)
    my += Inches(0.42)
text(s, mx, my + Inches(0.02), Inches(8.0), Inches(0.3),
     [[("● fully  ~ partial  ✕ not offered. Comparison is against the job to be done, not product marketing.", {"size": 8, "color": GREY})]])
# right column
rx = Inches(9.5)
card(s, rx, y + Inches(0.05), Inches(3.2), Inches(2.0), "Defensibility", [
    "The hard part is the policy layer, not the prompt.",
    "RLS + SECURITY DEFINER grading are expensive to retrofit.",
    "Local curriculum and Arabic support are the moat.",
], size=9.8)
card(s, rx, y + Inches(2.2), Inches(3.2), Inches(2.0), "Innovation", [
    "HMAC-signed provenance for approved AI context.",
    "Comparability guard refuses to call drift 'improvement'.",
    "Causal claims hard-coded false.",
], size=9.8)
footer(s, 9, TOTAL)
notes(s, """SLIDE 8 — 20 seconds.
Say: "Plenty of tools generate a quiz. The difference here is that the approval is a database fact, not a UI promise."
Be fair to competitors — the guide penalises negative portrayals. Frame it as 'the job to be done'.
If asked 'what if OpenAI ships this?': the models are a commodity; the accountability record inside a school is not.""")

# ================================================================ SLIDE 9
s = prs.slides.add_slide(BLANK)
y = header(s, "09 · Revenue model", "A school subscription priced against a teacher's hour.",
           "Per school, per year; the marginal cost of the agent is close to zero.")
# pricing table
px = Inches(0.62)
pw = Inches(6.1)
rect(s, px, y, pw, Inches(2.55), fill=WHITE, line=LINE, radius=0.03)
text(s, px + Inches(0.2), y + Inches(0.14), pw - Inches(0.4), Inches(0.3),
     [[("Pricing (AED, annual)", {"size": 11.5, "bold": True, "color": FOREST_900})]])
prows = [
    ("Starter", "up to 15 teachers", "6,000 / school", "A"),
    ("School", "unlimited teachers, one campus", "18,000 / school", "A"),
    ("Group", "5+ campuses, shared reporting", "from 60,000", "T"),
    ("Extra", "per-teacher add-on above tier", "250 / teacher", "A"),
]
ry = y + Inches(0.52)
for name, detail, price, tag in prows:
    text(s, px + Inches(0.2), ry, Inches(1.3), Inches(0.3), [[(name, {"size": 10, "bold": True, "color": INK})]])
    text(s, px + Inches(1.5), ry, Inches(2.6), Inches(0.3), [[(detail, {"size": 9, "color": GREY})]])
    text(s, px + Inches(4.2), ry, Inches(1.35), Inches(0.3), [[(price, {"size": 9.5, "bold": True, "color": PLANT_700})]])
    text(s, px + pw - Inches(0.45), ry, Inches(0.3), Inches(0.3), [[(tag, {"size": 8.5, "bold": True, "color": GOLD})]])
    ry += Inches(0.45)
# cost per task
cx = Inches(7.0)
cw = Inches(5.65)
card(s, cx, y, cw, Inches(2.55), "Cost of one completed task (est.)", [
    ("Model call: ", "~12k-char lesson → ~4k input + 1k output tokens ≈ USD 0.001–0.004."),
    ("Validation / retry: ", "one bounded repair — worst case doubles it."),
    ("Hosting: ", "amortised, <USD 0.001 per task."),
    ("Human review: ", "2 min of teacher time ≈ AED 2 — still the largest cost line."),
], size=9.8, tag="A")
text(s, Inches(0.62), Inches(5.15), Inches(12.0), Inches(0.35),
     [[("Margin at scale", {"size": 11.5, "bold": True, "color": FOREST_900})]])
card(s, Inches(0.62), Inches(5.5), Inches(5.9), Inches(1.15), "Illustrative year 1", [
    "10 schools × AED 18k = AED 180k ARR; agent cost at 100 lessons/school/month ≈ AED 1.1k / year.",
], size=9.8, fill=CREAM)
card(s, Inches(6.72), Inches(5.5), Inches(5.95), Inches(1.15), "Why the margin holds", [
    "Thin model spend per task; value is the review + evidence layer, which is software.",
], size=9.8, fill=CREAM)
footer(s, 10, TOTAL)
notes(s, """SLIDE 9 — 25 seconds.
Say: "A school pays less than one teacher's day of supply cover, and the agent's running cost per task is a fraction of a dirham."
Carry the cost-per-task from Slide 6 into this slide — the guide asks for that consistency.
Label every price as an assumption: none have been charged yet. If a judge asks 'has anyone paid?', the honest answer is no.""")

# ================================================================ SLIDE 10
s = prs.slides.add_slide(BLANK)
y = header(s, "10 · Go-to-market", "Land one department, then the group.",
           "UAE private schools buy through people and groups, not ads.")
card(s, Inches(0.62), y, Inches(3.9), Inches(2.7), "Channels", [
    ("Direct: ", "Heads of Curriculum and Heads of Digital Learning at 20 target schools."),
    ("Group pilots: ", "one pilot campus at GEMS, Aldar or Taaleem; group procurement follows."),
    ("Community: ", "teacher subject groups and GESS Dubai (Oct)."),
    ("Partners: ", "EdTech resellers already selling into KHDA schools."),
], size=9.9)
card(s, Inches(4.72), y, Inches(3.9), Inches(2.7), "First 90 days", [
    "Week 1–2: shortlist 20 schools in Dubai with published inspection priorities.",
    "Week 3–6: 5 teacher interviews + 2 prototype sessions.",
    "Week 7–10: one paid pilot (AED 6k) with 3 teachers.",
    "Week 11–12: publish a one-page evidence summary.",
], size=9.9, tag="T")
card(s, Inches(8.82), y, Inches(3.85), Inches(2.7), "12-month adoption", [
    "3 pilot schools by March 2027.",
    "1 group conversation by May 2027.",
    "Arabic runtime + MOE mapping unlock public schools later.",
    "Renewal measure: weekly active teachers, not seats sold.",
], size=9.9)
text(s, Inches(0.62), Inches(5.6), Inches(12.0), Inches(1.0),
     [[("Why this order", {"size": 11.5, "bold": True, "color": FOREST_900})],
      [("A single happy department is a reference; a signed group pilot is a distribution channel. The plan spends the first 90 days buying evidence, not reach — because the product's claim is trust, and trust is sold person by person.",
        {"size": 10.2, "color": GREY})]], line_spacing=1.05)
footer(s, 11, TOTAL)
notes(s, """SLIDE 10 — 20 seconds.
Say: "Schools buy through people and groups. So the first 90 days are interviews and one paid pilot, not marketing spend."
Name the channels concretely; avoid 'social media marketing' with no action — the guide calls that out as a weakness.""")

# ================================================================ SLIDE 11
s = prs.slides.add_slide(BLANK)
y = header(s, "11 · Roadmap & milestones", "From demo to a live pilot — four dated milestones.",
           "Each milestone has a number attached, so progress is checkable.")
ms = [
    ("Dec 2026", "Demo-ready", ["Live provider verified, demo DB current", "One class + one lesson seeded", "18s demo recorded"]),
    ("Jan 2027", "First pilot", ["3 teachers using it weekly", "Drafts accepted without edit ≥60%", "Time saved measured"]),
    ("Mar 2027", "3 schools", ["2 paid pilots signed", "Evidence report per class", "Arabic strings scoped"]),
    ("May 2027", "Finale-ready", ["Group pilot conversation", "Billing + onboarding built", "Audit log exposed to schools"]),
]
mx = Inches(0.62)
my = y + Inches(0.15)
mw = Inches(2.85)
for i, (when, what, items) in enumerate(ms):
    x = mx + i * (mw + Inches(0.22))
    dot = rect(s, x, my, Inches(0.22), Inches(0.22), fill=LIME_500 if i == 0 else PLANT_500, shape=MSO_SHAPE.OVAL)
    text(s, x + Inches(0.34), my - Inches(0.04), mw, Inches(0.3),
         [[(when, {"size": 10, "bold": True, "color": PLANT_700})]])
    text(s, x, my + Inches(0.36), mw, Inches(0.4),
         [[(what, {"size": 15, "bold": True, "color": FOREST_900})]])
    rect(s, x, my + Inches(0.9), mw, Inches(1.42), fill=CREAM, line=LINE, radius=0.05)
    bullets(s, x + Inches(0.16), my + Inches(1.02), mw - Inches(0.32), Inches(1.2), items, size=9.3, gap=9)
if True:
    pass
text(s, Inches(0.62), Inches(5.85), Inches(12.0), Inches(0.9),
     [[("What we need", {"size": 11.5, "bold": True, "color": FOREST_900})],
      [("Funding: a small pre-seed (est. USD 60–90k for 9 months) or founder-funded time; two pilot schools; one education advisor with KHDA inspection experience. Today the product is founder-built, unhosted, and runs on a local environment.",
        {"size": 9.8, "color": GREY})]], line_spacing=1.05)
footer(s, 12, TOTAL)
notes(s, """SLIDE 11 — 20 seconds.
Say: "Four milestones with numbers attached — the first one is two weeks of engineering, the second is five teachers."
Be honest about funding need; the guide asks how you will fund or sustain the solution.
Do not promise public launch or revenue you cannot support.""")

# ================================================================ SLIDE 12
s = prs.slides.add_slide(BLANK)
y = header(s, "12 · Founders & team", "Why this team, why now, and what is missing.",
           "Solo founder today, with the build already done to production shape.")
card(s, Inches(0.62), y, Inches(5.9), Inches(3.35), "Founder", [
    ("Role: ", "product, engineering and everything else — the prototype is founder-built."),
    ("Why me: ", "I built the approval-first workflow because I refused to demo AI I could not audit."),
    ("Relevant experience: ", "full-stack Next.js/Supabase, data modelling, RLS and server-side enforcement."),
    ("Vision: ", "every school can show the parent, the inspector and the student exactly what was approved, and why."),
], tag="FOUNDER")
card(s, Inches(6.72), y, Inches(5.95), Inches(3.35), "Gaps and how they close", [
    ("Pedagogy: ", "an advisor with KHDA/ADEK inspection experience — in discussion, not signed."),
    ("Sales: ", "no in-school sales experience; first 3 pilots sold founder-led."),
    ("Arabic: ", "native copy and QA needed before public schools; architecture is ready."),
    ("Legal: ", "student data policy and guardian consent to be drafted before any real class."),
], tag="GAPS", fill=CREAM)
text(s, Inches(0.62), Inches(5.85), Inches(12.0), Inches(1.0),
     [[("The one-line story to remember", {"size": 11.5, "bold": True, "color": FOREST_900})],
      [("\u201cWe are not selling another AI that writes a worksheet. We are selling the record that says a teacher approved it.\u201d",
        {"size": 13, "italic": True, "color": PLANT_700})]], line_spacing=1.05)
footer(s, 13, TOTAL)
notes(s, """SLIDE 12 — 20 seconds.
Say the story, not the CV: why you, and why you refuse to ship unapproved AI.
Name the gaps before the judge does. 'Solo founder' is acceptable if the plan to cover gaps is specific.""")

# ================================================================ CLOSING
s = prs.slides.add_slide(BLANK)
rect(s, 0, 0, W, H, fill=FOREST_900, shape=MSO_SHAPE.RECTANGLE)
arc = rect(s, Inches(9.2), Inches(3.2), Inches(5.6), Inches(5.6), fill=None, line=None, shape=MSO_SHAPE.OVAL)
arc.line.color.rgb = RGBColor(0x1E, 0x4A, 0x38)
arc.line.width = Pt(2)
text(s, Inches(0.9), Inches(1.3), Inches(11.0), Inches(0.4),
     [[("THANK YOU", {"size": 11, "bold": True, "color": LIME_500})]])
text(s, Inches(0.86), Inches(1.75), Inches(10.5), Inches(1.3),
     [[("Let the teacher decide.", {"size": 50, "bold": True, "color": WHITE})]], line_spacing=0.95)
text(s, Inches(0.9), Inches(3.15), Inches(9.4), Inches(0.9),
     [[("NABTA — AI lesson prep the school can approve.", {"size": 18, "color": RGBColor(0xD8, 0xE9, 0xDE)})]])
# CTA panel
panel = rect(s, Inches(0.9), Inches(4.25), Inches(7.4), Inches(1.85), fill=RGBColor(0x12, 0x33, 0x28), line=RGBColor(0x2A, 0x50, 0x3E), radius=0.05)
text(s, Inches(1.15), Inches(4.45), Inches(6.9), Inches(1.5),
     [[("TRY IT", {"size": 9, "bold": True, "color": LIME_500})],
      [("Demo link: [unlisted video + test account]", {"size": 11.5, "color": WHITE})],
      [("Test access stays live until the end of the Championship.", {"size": 10, "color": RGBColor(0xA8, 0xC2, 0xB4)})],
      [("Contact: [name] · [email] · [phone]", {"size": 10, "color": RGBColor(0xA8, 0xC2, 0xB4)})]],
     line_spacing=1.1)
qr = rect(s, Inches(9.1), Inches(4.25), Inches(1.55), Inches(1.55), fill=CREAM, line=None, radius=0.04)
text(s, Inches(9.1), Inches(4.9), Inches(1.55), Inches(0.4),
     [[("QR", {"size": 12, "bold": True, "color": PLANT_700})]], align=PP_ALIGN.CENTER)
text(s, Inches(10.9), Inches(4.3), Inches(1.7), Inches(1.4),
     [[("QR to the demo video or test access (replace with your link).", {"size": 8.5, "color": RGBColor(0x9D, 0xB6, 0xA8)})]],
     line_spacing=1.0)
text(s, Inches(0.9), Inches(6.30), Inches(11.6), Inches(0.4),
     [[("Plant (learn) · Grow (understand) · Bear fruit (excel)", {"size": 9, "color": RGBColor(0x7F, 0x95, 0x8A)})]])
footer(s, 14, TOTAL, dark=True)
notes(s, """CLOSING — 10 seconds.
Say: "The demo link is on the slide and stays live until the Championship ends. Ask me about the approval gate, the tests, or the numbers."
Have the QR code working before you record. Replace the placeholder contact details.""")

# ================================================================ APPENDIX
s = prs.slides.add_slide(BLANK)
y = header(s, "Appendix · Agent Card (summary)", "What it does, where a person steps in, what it cannot do.",
           "Full Agent Card is available as a separate document for the submission portal.")
card(s, Inches(0.62), y, Inches(3.9), Inches(1.92), "Task & trigger", [
    ("Task: ", "turn a saved lesson into approved objectives, then objective-linked questions."),
    ("Trigger: ", "teacher saves a lesson and presses 'Analyse'."),
    ("Shape: ", "one agent, four capabilities — analyse, generate, coach, interpret."),
], size=9.8)
card(s, Inches(4.72), y, Inches(3.9), Inches(1.92), "Tools & data", [
    ("Tools: ", "no external tools; the model returns structured JSON only."),
    ("Data: ", "lesson text ≤12k chars, class grade/subject/curriculum, approved objectives."),
    ("Secrets: ", "provider keys server-side only."),
], size=9.8)
card(s, Inches(8.82), y, Inches(3.85), Inches(1.92), "Human approval", [
    "Objectives approval (single / bulk).",
    "Challenge approve → publish.",
    "Intervention approve → assign.",
    "Competition results and marks approval.",
], size=9.8)
card(s, Inches(0.62), Inches(4.55), Inches(5.9), Inches(1.82), "Built today (demonstrated)", [
    "Lesson analysis → objectives → approval → questions → publish → student submit → server grading → XP → analytics.",
    "Competitions, leaderboards, lesson-context provenance.",
], size=9.5)
card(s, Inches(6.72), Inches(4.55), Inches(5.95), Inches(1.82), "Not built / limitations", [
    "Live-model quality unmeasured; mock is default.",
    "No per-student intervention targeting.",
    "No Arabic runtime strings yet.",
    "Not deployed; access is a controlled local demo today.",
], size=9.5, tag="HONEST")
footer(s, 15, TOTAL)
notes(s, """APPENDIX — use only if a judge asks for detail.
The portal asks the 12-section Business Canvas and the 13-prompt Agent Card; both are prepared as a separate document.
Keep the main pitch to 14 slides (cover + 12 + closing).""")

# ================================================================ save
OUT.parent.mkdir(parents=True, exist_ok=True)
prs.save(OUT)
print(f"saved: {OUT}")
print(f"slides: {len(prs.slides.__iter__.__self__._sldIdLst)}")

