#!/usr/bin/env python3
"""Builds the animated SVGs used in README.md.

    uv run --with fonttools scripts/build_assets.py

All text is converted to outlines, because GitHub serves SVGs as sandboxed
images that cannot load fonts. Animation is CSS only and is switched off for
visitors who prefer reduced motion. Every graphic is complete without it.
"""
import math
import random
import tempfile
import urllib.request
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

OUT = Path(__file__).resolve().parent.parent / "assets"
FONT_URL = "https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/Barlow-{}.ttf"


class Face:
    """Barlow (SIL Open Font License), downloaded once and cached."""

    def __init__(self, weight):
        cached = Path(tempfile.gettempdir()) / f"Barlow-{weight}.ttf"
        if not cached.exists():
            urllib.request.urlretrieve(FONT_URL.format(weight), cached)
        self.font = TTFont(cached)
        self.glyphs = self.font.getGlyphSet()
        self.cmap = self.font.getBestCmap()
        self.upm = self.font["head"].unitsPerEm

    def width(self, text, size):
        return sum(self.glyphs[self.cmap[ord(c)]].width for c in text) * size / self.upm

    def path(self, text, x, y, size, anchor="start"):
        x -= self.width(text, size) * {"start": 0, "middle": 0.5, "end": 1}[anchor]
        scale = size / self.upm
        pen = SVGPathPen(self.glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        for c in text:
            glyph = self.glyphs[self.cmap[ord(c)]]
            glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
            x += glyph.width * scale
        return pen.getCommands()


BOLD, SEMI = Face("Bold"), Face("SemiBold")


def svg(w, h, label, css, body):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        f'role="img" aria-label="{label}"><title>{label}</title><style>{css}'
        "@media (prefers-reduced-motion:reduce){*{animation:none!important}.train{display:none}}"
        f"</style>{body}</svg>\n"
    )


# ---------------------------------------------------------------- split-flap

BOARD, TILE, TILE_EDGE = "#121417", "#24282d", "#0b0c0e"
IVORY, AMBER = "#f5f1e6", "#ffc233"
FACTS = [
    ("BUSINESS", "INFORMATICS, HKA"),
    ("WORKING STUDENT", "DACHSER SE"),
    ("SIDE PROJECTS", "AFTER HOURS"),
]
SHUFFLE = "ABCDEFGHIKLMNOPRSTUVXYZ"
FLIPS = 3  # random letters shown between two facts


class Flaps:
    def __init__(self):
        self.rng = random.Random(7)
        self.defs, self.body, self.ids = [], [], {}

    def glyph(self, char, size, height):
        key = (char, size)
        if key not in self.ids:
            self.ids[key] = f"g{len(self.ids)}"
            d = BOLD.path(char, 0, height / 2 + size * 0.35, size, "middle")
            self.defs.append(f'<path id="{self.ids[key]}" d="{d}"/>')
        return self.ids[key]

    def row(self, states, x, y, w, h, gap, size, cls, delay):
        """One row of tiles. states: equally long strings the row steps through."""
        for i in range(len(states[0])):
            cx = x + i * (w + gap)
            clip = f"c{len(self.defs)}"
            self.defs.append(f'<clipPath id="{clip}"><rect width="{w}" height="{h}" rx="{w * .09:.1f}"/></clipPath>')
            strip = []
            for s in states:
                if strip:
                    # blank tiles that stay blank do not flutter
                    quiet = strip[-1] == " " and s[i] == " "
                    strip += [" " if quiet else self.rng.choice(SHUFFLE) for _ in range(FLIPS)]
                strip.append(s[i])
            uses = "".join(
                f'<use href="#{self.glyph(c, size, h)}" x="{w / 2}" y="{n * h}"/>'
                for n, c in enumerate(strip) if c != " "
            )
            self.body.append(
                f'<g transform="translate({cx:.1f} {y})" clip-path="url(#{clip})">'
                f'<rect width="{w}" height="{h}" fill="{TILE}"/>'
                f'<g class="{cls}" style="animation-delay:{delay + i * 0.05:.2f}s">{uses}</g>'
                f'<rect width="{w}" height="{h / 2}" fill="#fff" opacity=".045"/>'
                f'<rect y="{h / 2 - 1}" width="{w}" height="2" fill="{TILE_EDGE}"/></g>'
            )

    def name(self, text, *geometry, delay=0.0):
        noise = ["".join(" " if c == " " else self.rng.choice(SHUFFLE) for c in text) for _ in range(3)]
        self.row([*noise, text], *geometry, "name", delay)


def flap_css(name_h, fact_h):
    steps = 3 * (FLIPS + 1)
    css = f".name{{fill:{IVORY};transform:translateY(-{steps * name_h}px);animation:name 1.3s steps({steps}) both}}"
    css += f"@keyframes name{{from{{transform:translateY(0)}}to{{transform:translateY(-{steps * name_h}px)}}}}"
    css += f".fact{{fill:{AMBER};animation:fact 15s infinite both}}@keyframes fact{{"
    for n in range(3):
        here, there = n * (FLIPS + 1) * fact_h, (n + 1) * (FLIPS + 1) * fact_h
        start = n * 100 / 3
        css += f"{start:.2f}%{{transform:translateY(-{here}px)}}"
        css += f"{start + 30:.2f}%{{transform:translateY(-{here}px);animation-timing-function:steps({FLIPS + 1})}}"
        if n == 2:
            css += f"100%{{transform:translateY(-{there}px)}}"
    return css + "}"


def hero(mobile):
    f = Flaps()
    if mobile:
        w, h = 440, 314
        f.name("ALEXANDRU", 22, 26, 40, 68, 4.5, 50)
        f.name("TATAR    ", 22, 102, 40, 68, 4.5, 50, delay=0.3)
        fact_h = 38
        rows = [[a.ljust(16) for a, _ in FACTS], [b.ljust(16) for _, b in FACTS]]
        for n, states in enumerate(rows):
            f.row(states + states[:1], 22, 206 + n * 44, 22.2, fact_h, 2.7, 22, "fact", 1.2 + n * 0.3)
        css = flap_css(68, fact_h)
    else:
        w, h = 1000, 264
        f.name("ALEXANDRU TATAR", 36, 36, 57, 108, 5.2, 76)
        fact_h = 50
        states = [f"{a} {b}" if n == 0 else f"{a}, {b}" for n, (a, b) in enumerate(FACTS)]
        states = [s.ljust(27) for s in states]
        f.row(states + states[:1], 36, 178, 31, fact_h, 3.4, 30, "fact", 1.2)
        css = flap_css(108, fact_h)
    label = ("Alexandru Tatar. Business Informatics student at Hochschule Karlsruhe, "
             "working student at DACHSER SE, side projects after hours.")
    body = f'<rect width="{w}" height="{h}" rx="14" fill="{BOARD}"/>' + "".join(f.body)
    return svg(w, h, label, css, f"<defs>{''.join(f.defs)}</defs>{body}")


# ----------------------------------------------------------------- stack map

THEMES = {
    "light": dict(ink="#1b1f24", paper="#ffffff", train="#ffffff",
                  web="#2467e8", node="#16915a", api="#8a52cc", java="#e2492f", python="#0a93a8", id="#d6408f", ops="#d99100"),
    "dark": dict(ink="#e9edf2", paper="#0d1117", train="#0d1117",
                 web="#5b95ff", node="#3cc585", api="#b48af0", java="#ff7259", python="#35c3d6", id="#f473b5", ops="#f5b93d"),
}
LEGEND = [("web", "Frontend"), ("node", "Node backend"), ("api", "APIs and messaging"),
          ("java", "Java backend"), ("python", "Python backend"), ("id", "Identity"), ("ops", "Infrastructure")]

# routes: line -> list of polylines; stations: name -> (x, y, label position)
DESKTOP = dict(
    size=(1000, 800), font=17, legend=(66, 612),
    routes={
        "web": [[(80, 80), (915, 80)]],
        "node": [[(80, 80), (80, 150), (140, 210), (680, 210), (800, 330)]],
        "api": [[(330, 210), (330, 550)]],
        "java": [[(80, 450), (680, 450), (800, 330), (915, 330)], [(640, 450), (800, 450)]],
        "python": [[(80, 550), (870, 550), (930, 610), (930, 750)]],
        "id": [[(330, 550), (330, 600), (380, 650), (830, 650)]],
        "ops": [[(930, 750), (285, 750)]],
    },
    stations={
        "TypeScript": (80, 80, "up"), "React": (195, 80, "up"), "Angular": (290, 80, "up"),
        "Next.js": (388, 80, "up"), "Vite": (475, 80, "up"), "Tailwind": (565, 80, "up"),
        "Storybook": (675, 80, "up"), "Jest": (785, 80, "up"), "Playwright": (915, 80, "up"),
        "Node.js": (170, 210, "up"), "Bun": (245, 210, "up"), "NestJS": (330, 210, "up"),
        "Express": (430, 210, "up"), "Prisma": (525, 210, "up"), "Redis": (615, 210, "up"),
        "REST": (330, 252, "right"), "GraphQL": (330, 292, "right"), "gRPC": (330, 332, "right"),
        "RabbitMQ": (330, 372, "right"), "WebDAV": (330, 412, "right"),
        "Java": (80, 450, "up"), "Gradle": (165, 450, "up"), "Maven": (245, 450, "up"),
        "Spring Boot": (330, 450, "corner"), "Hibernate": (465, 450, "up"),
        "Flyway": (555, 450, "up"), "Liquibase": (640, 450, "up"),
        "JasperReports": (800, 450, "right"),
        "PostgreSQL": (800, 330, "left"), "MSSQL": (915, 330, "up"),
        "Python": (80, 550, "up"), "uv": (165, 550, "up"), "Ruff": (245, 550, "up"),
        "FastAPI": (330, 550, "corner"), "pytest": (465, 550, "up"),
        "Jinja2": (555, 550, "up"), "SQLite": (640, 550, "up"),
        "OIDC": (430, 650, "down"), "Keycloak": (525, 650, "down"),
        "Shibboleth": (640, 650, "down"), "SAML": (745, 650, "down"), "LDAP": (830, 650, "down"),
        "Docker": (930, 750, "down"), "nginx": (850, 750, "down"),
        "GitHub Actions": (740, 750, "down"), "GitLab CI": (625, 750, "down"),
        "Azure": (540, 750, "down"), "Prometheus": (445, 750, "down"),
        "Grafana": (355, 750, "down"), "n8n": (285, 750, "down"),
    },
)
MOBILE = dict(
    size=(465, 1290), font=16, legend=(60, 1116),
    routes={
        "web": [[(36, 56), (36, 394)]],
        "node": [[(36, 56), (190, 56), (230, 96), (230, 180), (352, 302), (352, 717)]],
        "api": [[(230, 180), (230, 450), (60, 620), (60, 690)]],
        "java": [[(36, 450), (230, 450), (230, 595), (352, 717), (352, 772)], [(230, 595), (230, 655)]],
        "python": [[(60, 690), (60, 1050)]],
        "id": [[(60, 690), (140, 690), (190, 740), (190, 975)]],
        "ops": [[(60, 1050), (270, 1050), (320, 1000), (320, 825)]],
    },
    stations={
        "TypeScript": (36, 56, "up-start"), "React": (36, 100, "right"), "Angular": (36, 142, "right"),
        "Next.js": (36, 184, "right"), "Vite": (36, 226, "right"), "Tailwind": (36, 268, "right"),
        "Storybook": (36, 310, "right"), "Jest": (36, 352, "right"), "Playwright": (36, 394, "right"),
        "Node.js": (150, 56, "down"), "Bun": (230, 122, "right"), "NestJS": (230, 180, "right"),
        "Express": (352, 330, "right"), "Prisma": (352, 380, "right"), "Redis": (352, 505, "right"),
        "REST": (230, 228, "left"), "GraphQL": (230, 270, "left"), "gRPC": (230, 312, "left"),
        "RabbitMQ": (230, 354, "left"), "WebDAV": (230, 396, "left"),
        "Java": (36, 450, "up"), "Gradle": (100, 450, "up"), "Maven": (165, 450, "up"),
        "Spring Boot": (230, 450, "right"), "Hibernate": (230, 505, "right"),
        "Flyway": (230, 550, "right"), "Liquibase": (230, 595, "right"),
        "JasperReports": (230, 655, "down"),
        "PostgreSQL": (352, 717, "right"), "MSSQL": (352, 772, "right"),
        "FastAPI": (60, 690, "corner"), "Python": (60, 765, "right"), "uv": (60, 810, "right"),
        "Ruff": (60, 855, "right"), "pytest": (60, 900, "right"), "Jinja2": (60, 945, "right"),
        "SQLite": (60, 990, "right"),
        "OIDC": (190, 775, "right"), "Keycloak": (190, 825, "right"),
        "Shibboleth": (190, 875, "right"), "SAML": (190, 925, "right"), "LDAP": (190, 975, "right"),
        "Docker": (60, 1050, "down"), "nginx": (150, 1050, "down"), "n8n": (230, 1050, "down"),
        "GitHub Actions": (320, 985, "right"), "GitLab CI": (320, 945, "right"),
        "Azure": (320, 905, "right"), "Prometheus": (320, 865, "right"), "Grafana": (320, 825, "right"),
    },
)
INTERCHANGES = {"TypeScript", "NestJS", "Spring Boot", "PostgreSQL", "FastAPI", "Docker"}


def rounded(points, radius=22):
    """Polyline with rounded corners -> (path data, approximate length)."""
    d = f"M{points[0][0]} {points[0][1]}"
    for a, b, c in zip(points, points[1:], points[2:]):
        def toward(p):
            k = min(radius / math.dist(b, p), 0.5)
            return f"{b[0] + (p[0] - b[0]) * k:.1f} {b[1] + (p[1] - b[1]) * k:.1f}"
        d += f"L{toward(a)}Q{b[0]} {b[1]} {toward(c)}"
    d += f"L{points[-1][0]} {points[-1][1]}"
    return d, round(sum(math.dist(p, q) for p, q in zip(points, points[1:])))


def stack_map(layout, theme):
    t, size = THEMES[theme], layout["font"]
    w, h = layout["size"]
    lines, trains, stops = [], [], []
    for n, (key, routes) in enumerate(layout["routes"].items()):
        for m, points in enumerate(routes):
            d, length = rounded(points)
            begin = 0.25 * n + m
            lines.append(
                f'<path class="line" pathLength="{length}" d="{d}" stroke="{t[key]}" '
                f'style="--l:{length};animation-delay:{begin:.2f}s"/>')
            if m == 0:
                trains.append(
                    f'<path class="train" pathLength="{length}" d="{d}" stroke-dasharray="20 {length + 40}" '
                    f'style="--e:{20 - length};animation-duration:{max(5, length / 75):.1f}s,.4s;'
                    f'animation-delay:{2.6 + n * 0.4:.1f}s,{2.6 + n * 0.4:.1f}s"/>')
    for n, (name, (x, y, pos)) in enumerate(layout["stations"].items()):
        big = name in INTERCHANGES
        r = 11 if big else 7
        off = r + 9
        lx, ly, anchor = {
            "up": (x, y - off, "middle"), "down": (x, y + off + size * 0.7, "middle"),
            "right": (x + off, y + size * 0.35, "start"), "left": (x - off, y + size * 0.35, "end"),
            "corner": (x + 14, y + off + size * 0.7, "start"), "up-start": (x - r, y - off, "start"),
        }[pos]
        face = BOLD if big else SEMI
        stops.append(
            f'<g class="stop" style="animation-delay:{0.5 + n * 0.05:.2f}s">'
            f'<circle cx="{x}" cy="{y}" r="{r}" fill="{t["paper"]}" stroke="{t["ink"]}" stroke-width="{4 if big else 3}"/>'
            f'<path fill="{t["ink"]}" d="{face.path(name, lx, ly, size + big, anchor)}"/></g>')
    gx, gy = layout["legend"]
    legend = "".join(
        f'<path d="M{gx} {gy + n * 25}h26" stroke="{t[key]}" stroke-width="8" stroke-linecap="round"/>'
        f'<path fill="{t["ink"]}" d="{SEMI.path(text, gx + 42, gy + n * 25 + 5, size - 2)}"/>'
        for n, (key, text) in enumerate(LEGEND))
    css = (
        ".line,.train{fill:none;stroke-linecap:round;stroke-linejoin:round}.line{stroke-width:10;"
        "stroke-dasharray:var(--l) calc(var(--l)*2);animation:draw 1.8s cubic-bezier(.6,0,.2,1) both}"
        "@keyframes draw{from{stroke-dashoffset:var(--l);opacity:0}5%{opacity:1}}"
        f".train{{stroke:{t['train']};stroke-width:4;"
        "animation:run 10s cubic-bezier(.45,0,.55,1) infinite alternate backwards,stop .4s backwards}"
        "@keyframes run{from{stroke-dashoffset:0}to{stroke-dashoffset:var(--e)}}"
        ".stop{animation:stop .5s ease-out both}@keyframes stop{from{opacity:0}}"
    )
    label = "Tech stack drawn as a transit map: " + ", ".join(layout["stations"])
    return svg(w, h, label, css, "".join(lines + trains + stops) + legend)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    files = {"hero.svg": hero(False), "hero-mobile.svg": hero(True)}
    for theme in THEMES:
        files[f"stack-{theme}.svg"] = stack_map(DESKTOP, theme)
        files[f"stack-{theme}-mobile.svg"] = stack_map(MOBILE, theme)
    for name, content in files.items():
        (OUT / name).write_text(content)
        print(f"{name:26}{len(content) / 1024:6.0f} KB")
